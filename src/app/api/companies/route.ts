import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { mapSafeCompany, requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

function optText(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

function toFlag(value: unknown): number {
  return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
}

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'companies:view');
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const q = (sp.get('q') || '').trim();
  const active = (sp.get('active') || '').trim();

  const conds: string[] = [];
  const params: (string | number)[] = [];
  if (q) {
    const like = `%${q}%`;
    conds.push('(c.code LIKE ? OR c.trade_name LIKE ? OR c.legal_name LIKE ? OR c.cnpj LIKE ? OR c.city LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (active === '1' || active === '0') {
    conds.push('c.active = ?');
    params.push(Number(active));
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const rows = getDb()
    .prepare(
      `SELECT c.*,
         (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id) AS users_count,
         (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id AND u.active = 1) AS active_users_count
       FROM companies c
       ${where}
       ORDER BY c.is_default DESC, c.active DESC, c.trade_name ASC`
    )
    .all(...params) as Record<string, unknown>[];

  const companies = rows.map((r) => ({
    ...mapSafeCompany(r),
    users_count: Number(r.users_count || 0),
    active_users_count: Number(r.active_users_count || 0),
  }));

  return NextResponse.json({ companies });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'companies:manage');
  if (error) return error;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const code = (optText(body.code) || '').toUpperCase();
  const tradeName = optText(body.trade_name);
  const legalName = optText(body.legal_name);
  const cnpj = optText(body.cnpj);

  if (!code || !tradeName || !legalName || !cnpj) {
    return NextResponse.json(
      { error: 'Código, nome fantasia, razão social e CNPJ são obrigatórios.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const dup = db
    .prepare('SELECT code, cnpj FROM companies WHERE upper(code) = ? OR cnpj = ?')
    .get(code, cnpj) as { code: string; cnpj: string } | undefined;
  if (dup) {
    return NextResponse.json(
      { error: dup.cnpj === cnpj ? 'Já existe uma empresa com este CNPJ.' : 'Já existe uma empresa com este código.' },
      { status: 409 }
    );
  }

  const active = body.active !== undefined ? toFlag(body.active) : 1;
  const isDefault = active ? toFlag(body.is_default) : 0;

  db.exec('BEGIN');
  let id: number;
  try {
    if (isDefault) db.prepare('UPDATE companies SET is_default = 0 WHERE is_default = 1').run();
    const info = db
      .prepare(
        `INSERT INTO companies (
          code, trade_name, legal_name, cnpj, ie, tagline, address, city, state, phone, email,
          support_hours, is_default, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
      )
      .run(
        code,
        tradeName,
        legalName,
        cnpj,
        optText(body.ie),
        optText(body.tagline),
        optText(body.address),
        optText(body.city),
        (optText(body.state) || '').toUpperCase() || null,
        optText(body.phone),
        optText(body.email),
        optText(body.support_hours),
        isDefault,
        active
      );
    id = Number(info.lastInsertRowid);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  const company = mapSafeCompany(
    db.prepare('SELECT * FROM companies WHERE id = ?').get(id) as Record<string, unknown>
  );

  logAudit(db, {
    entityType: 'COMPANY',
    entityId: id,
    entityCode: company.code,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Empresa ${company.trade_name} (${company.code} • CNPJ ${company.cnpj}) cadastrada${company.is_default ? ' como padrão' : ''}.`,
  });

  return NextResponse.json({ company: { ...company, users_count: 0, active_users_count: 0 } }, { status: 201 });
}
