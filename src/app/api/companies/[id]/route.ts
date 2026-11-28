import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { getCompanyById, mapSafeCompany, requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

function optText(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

function toFlag(value: unknown): number {
  return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
}

function usersCount(companyId: number) {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS ativos
       FROM users WHERE company_id = ?`
    )
    .get(companyId) as { total: number; ativos: number };
  return { users_count: Number(row.total || 0), active_users_count: Number(row.ativos || 0) };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const { error } = await requireAuth(req, 'companies:view');
  if (error) return error;

  const { id } = await ctx.params;
  const company = getCompanyById(getDb(), Number(id));
  if (!company) {
    return NextResponse.json({ error: 'Empresa não encontrada.' }, { status: 404 });
  }
  return NextResponse.json({ company: { ...company, ...usersCount(company.id) } });
}

const TEXT_FIELDS = [
  'trade_name',
  'legal_name',
  'cnpj',
  'ie',
  'tagline',
  'address',
  'city',
  'state',
  'phone',
  'email',
  'support_hours',
] as const;
const REQUIRED_FIELDS = new Set(['trade_name', 'legal_name', 'cnpj']);

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { auth, error } = await requireAuth(req, 'companies:manage');
  if (error) return error;

  const { id } = await ctx.params;
  const db = getDb();
  const existing = getCompanyById(db, Number(id));
  if (!existing) {
    return NextResponse.json({ error: 'Empresa não encontrada.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const next: Record<string, string | null> = {};
  const changes: string[] = [];

  for (const field of TEXT_FIELDS) {
    const current = existing[field];
    if (body[field] === undefined) {
      next[field] = current;
      continue;
    }
    let value = optText(body[field]);
    if (field === 'state' && value) value = value.toUpperCase();
    if (REQUIRED_FIELDS.has(field) && !value) {
      return NextResponse.json(
        { error: 'Nome fantasia, razão social e CNPJ são obrigatórios.' },
        { status: 400 }
      );
    }
    next[field] = value;
    if (value !== current) changes.push(field);
  }

  let code = existing.code;
  if (body.code !== undefined) {
    const c = (optText(body.code) || '').toUpperCase();
    if (!c) return NextResponse.json({ error: 'O código da empresa é obrigatório.' }, { status: 400 });
    if (c !== existing.code) changes.push('code');
    code = c;
  }

  if (code !== existing.code || next.cnpj !== existing.cnpj) {
    const dup = db
      .prepare('SELECT code, cnpj FROM companies WHERE (upper(code) = ? OR cnpj = ?) AND id <> ?')
      .get(code, next.cnpj, existing.id) as { code: string; cnpj: string } | undefined;
    if (dup) {
      return NextResponse.json(
        { error: dup.cnpj === next.cnpj ? 'Já existe uma empresa com este CNPJ.' : 'Já existe uma empresa com este código.' },
        { status: 409 }
      );
    }
  }

  const newActive = body.active !== undefined ? toFlag(body.active) : existing.active ? 1 : 0;
  let newDefault = body.is_default !== undefined ? toFlag(body.is_default) : existing.is_default ? 1 : 0;

  if (existing.active && newActive === 0) {
    const others = db
      .prepare('SELECT COUNT(*) AS c FROM companies WHERE active = 1 AND id <> ?')
      .get(existing.id) as { c: number };
    if (Number(others.c) === 0) {
      return NextResponse.json(
        { error: 'Não é possível desativar a última empresa ativa.' },
        { status: 400 }
      );
    }
    if (existing.is_default && body.is_default === undefined) newDefault = 0;
  }
  if (newActive === 0 && newDefault === 1) {
    return NextResponse.json(
      { error: 'Uma empresa inativa não pode ser a empresa padrão.' },
      { status: 400 }
    );
  }
  if (existing.is_default && newDefault === 0 && body.is_default !== undefined && newActive === 1) {
    return NextResponse.json(
      { error: 'Para trocar a empresa padrão, marque outra empresa como padrão.' },
      { status: 400 }
    );
  }

  if (newActive !== (existing.active ? 1 : 0)) changes.push(newActive ? 'reativada' : 'desativada');
  if (newDefault !== (existing.is_default ? 1 : 0)) changes.push(newDefault ? 'definida como padrão' : 'deixou de ser padrão');

  if (changes.length === 0) {
    return NextResponse.json({ company: { ...existing, ...usersCount(existing.id) } });
  }

  db.exec('BEGIN');
  try {
    if (newDefault === 1 && !existing.is_default) {
      db.prepare('UPDATE companies SET is_default = 0 WHERE id <> ?').run(existing.id);
    }
    db.prepare(
      `UPDATE companies SET
         code = ?, trade_name = ?, legal_name = ?, cnpj = ?, ie = ?, tagline = ?, address = ?,
         city = ?, state = ?, phone = ?, email = ?, support_hours = ?, is_default = ?, active = ?,
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      code,
      next.trade_name,
      next.legal_name,
      next.cnpj,
      next.ie,
      next.tagline,
      next.address,
      next.city,
      next.state,
      next.phone,
      next.email,
      next.support_hours,
      newDefault,
      newActive,
      existing.id
    );
    // Se a padrão foi desativada, promove outra empresa ativa a padrão
    if (existing.is_default && newDefault === 0) {
      const replacement = db
        .prepare('SELECT id FROM companies WHERE active = 1 AND id <> ? ORDER BY id ASC LIMIT 1')
        .get(existing.id) as { id: number } | undefined;
      if (replacement) db.prepare('UPDATE companies SET is_default = 1 WHERE id = ?').run(replacement.id);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  const company = mapSafeCompany(
    db.prepare('SELECT * FROM companies WHERE id = ?').get(existing.id) as Record<string, unknown>
  );

  logAudit(db, {
    entityType: 'COMPANY',
    entityId: company.id,
    entityCode: company.code,
    action: newActive !== (existing.active ? 1 : 0) ? (newActive ? 'ACTIVATED' : 'DEACTIVATED') : 'UPDATED',
    actorName: auth.user.name,
    summary: `Empresa ${company.trade_name} (${company.code}) atualizada: ${changes.join(', ')}.`,
  });

  return NextResponse.json({ company: { ...company, ...usersCount(company.id) } });
}
