import { NextRequest, NextResponse } from 'next/server';
import { getDb, getSecuritySettings, logAudit } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { validatePasswordPolicy } from '@/lib/security-password';
import {
  SAFE_USER_COLUMNS,
  getClientIp,
  getDefaultCompany,
  getSafeUserById,
  mapSafeUser,
  requireAuth,
} from '@/lib/auth-server';
import { isValidRole } from '@/lib/rbac';
import { getRoleMeta } from '@/lib/rbac-labels';

export const runtime = 'nodejs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toFlag(value: unknown): number {
  return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
}

function optText(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'users:view');
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const q = (sp.get('q') || '').trim();
  const role = (sp.get('role') || '').trim();
  const active = (sp.get('active') || '').trim();
  const companyId = (sp.get('companyId') || '').trim();
  const type = (sp.get('type') || '').trim();

  const conds: string[] = [];
  const params: (string | number)[] = [];

  if (q) {
    const like = `%${q}%`;
    conds.push('(u.name LIKE ? OR u.email LIKE ? OR u.sector LIKE ? OR u.job_title LIKE ? OR u.phone LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (role && isValidRole(role)) {
    conds.push('u.role = ?');
    params.push(role);
  }
  if (active === '1' || active === '0') {
    conds.push('u.active = ?');
    params.push(Number(active));
  }
  if (companyId && Number(companyId) > 0) {
    conds.push('u.company_id = ?');
    params.push(Number(companyId));
  }
  if (type === 'technician') conds.push('u.is_technician = 1');
  if (type === 'seller') conds.push('u.is_seller = 1');

  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const rows = getDb()
    .prepare(
      `SELECT ${SAFE_USER_COLUMNS}
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       ${where}
       ORDER BY u.active DESC, u.name ASC`
    )
    .all(...params) as Record<string, unknown>[];

  return NextResponse.json({ users: rows.map(mapSafeUser) });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'users:manage');
  if (error) return error;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const name = optText(body.name);
  const email = (optText(body.email) || '').toLowerCase();
  const role = String(body.role || '').trim();
  const password = String(body.password || '');

  if (!name) return NextResponse.json({ error: 'Informe o nome do colaborador.' }, { status: 400 });
  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Informe um e-mail válido.' }, { status: 400 });
  }
  if (!isValidRole(role)) {
    return NextResponse.json({ error: 'Perfil de acesso inválido.' }, { status: 400 });
  }
  if (role === 'ADMIN' && auth.user.role !== 'ADMIN') {
    return NextResponse.json(
      { error: 'Somente Administradores podem criar contas com perfil Administrador.' },
      { status: 403 }
    );
  }
  const db = getDb();
  const settings = getSecuritySettings(db);
  if (Number(settings.require_strong_password) === 1) {
    const policy = validatePasswordPolicy(password, { email, name });
    if (!policy.valid) {
      return NextResponse.json(
        { error: `Política de senha forte: ${policy.errors[0]}`, policyErrors: policy.errors },
        { status: 400 }
      );
    }
  } else if (password.length < 8) {
    return NextResponse.json(
      { error: 'A senha inicial deve ter pelo menos 8 caracteres.' },
      { status: 400 }
    );
  }

  const dup = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (dup) {
    return NextResponse.json({ error: 'Já existe um usuário com este e-mail.' }, { status: 409 });
  }

  let companyId: number | null = body.company_id ? Number(body.company_id) : null;
  if (companyId) {
    const comp = db.prepare('SELECT id, active FROM companies WHERE id = ?').get(companyId) as
      | { id: number; active: number }
      | undefined;
    if (!comp || Number(comp.active) !== 1) {
      return NextResponse.json({ error: 'Empresa inválida ou inativa.' }, { status: 400 });
    }
  } else {
    companyId = getDefaultCompany(db)?.id ?? null;
  }

  const isTechnician = body.is_technician !== undefined ? toFlag(body.is_technician) : role === 'TECNICO' ? 1 : 0;
  const isSeller = body.is_seller !== undefined ? toFlag(body.is_seller) : role === 'COMERCIAL' ? 1 : 0;
  const active = body.active !== undefined ? toFlag(body.active) : 1;

  const info = db
    .prepare(
      `INSERT INTO users (
        name, email, role, sector, phone, active, password_hash, company_id,
        job_title, is_technician, is_seller, token_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))`
    )
    .run(
      name,
      email,
      role,
      optText(body.sector),
      optText(body.phone),
      active,
      hashPassword(password),
      companyId,
      optText(body.job_title),
      isTechnician,
      isSeller
    );

  const id = Number(info.lastInsertRowid);
  const user = getSafeUserById(db, id)!;

  logAudit(db, {
    entityType: 'USER',
    entityId: id,
    entityCode: user.email,
    action: 'CREATED',
    actorName: auth.user.name,
    ipAddress: getClientIp(req),
    summary: `Usuário ${user.name} (${getRoleMeta(user.role).label}) criado${user.company_name ? ` na empresa ${user.company_name}` : ''}.`,
  });

  return NextResponse.json({ user }, { status: 201 });
}
