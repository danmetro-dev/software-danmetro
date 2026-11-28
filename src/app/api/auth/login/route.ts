import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import {
  getCompanyById,
  getDefaultCompany,
  getSafeUserById,
  setSessionCookie,
} from '@/lib/auth-server';
import { getRolePermissions, isValidRole } from '@/lib/rbac';

export const runtime = 'nodejs';

const INVALID_MSG = 'E-mail ou senha inválidos.';

export async function POST(req: NextRequest) {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!email || !password) {
    return NextResponse.json({ error: 'Informe e-mail e senha.' }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare(
      'SELECT id, email, name, role, active, password_hash, token_version, company_id FROM users WHERE lower(email) = ?'
    )
    .get(email) as
    | {
        id: number;
        email: string;
        name: string;
        role: string;
        active: number;
        password_hash: string | null;
        token_version: number | null;
        company_id: number | null;
      }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    return NextResponse.json({ error: INVALID_MSG }, { status: 401 });
  }

  if (Number(row.active) !== 1) {
    return NextResponse.json(
      { error: 'Usuário inativo. Procure o administrador do sistema.' },
      { status: 403 }
    );
  }

  if (!isValidRole(row.role)) {
    return NextResponse.json(
      { error: 'Perfil de acesso inválido. Procure o administrador do sistema.' },
      { status: 403 }
    );
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, row.id);

  const user = getSafeUserById(db, row.id)!;
  const company =
    (user.company_id ? getCompanyById(db, user.company_id) : null) || getDefaultCompany(db);
  const permissions = getRolePermissions(user.role);

  logAudit(db, {
    entityType: 'AUTH',
    entityId: user.id,
    entityCode: user.email,
    action: 'LOGIN',
    actorName: user.name,
    summary: `${user.name} acessou o sistema${company ? ` (${company.trade_name})` : ''}.`,
    metadata: {
      ip: req.headers.get('x-forwarded-for') || null,
      userAgent: req.headers.get('user-agent') || null,
    },
  });

  const res = NextResponse.json({ user, company, permissions });
  await setSessionCookie(res, {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    company_id: user.company_id,
    token_version: Number(row.token_version || 1),
  });
  return res;
}
