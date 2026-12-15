import { NextRequest, NextResponse } from 'next/server';
import {
  getDb,
  getSecuritySettings,
  logAudit,
  logSecurityEvent,
} from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/password';
import { validatePasswordPolicy } from '@/lib/security-password';
import {
  getClientIp,
  requireAuth,
  revokeAllUserSessions,
  setSessionCookie,
} from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  let body: { currentPassword?: unknown; newPassword?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');

  if (!currentPassword || !newPassword) {
    return NextResponse.json({ error: 'Informe a senha atual e a nova senha.' }, { status: 400 });
  }
  if (newPassword === currentPassword) {
    return NextResponse.json(
      { error: 'A nova senha deve ser diferente da senha atual.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const settings = getSecuritySettings(db);

  if (Number(settings.require_strong_password) === 1) {
    const policy = validatePasswordPolicy(newPassword, {
      email: auth.user.email,
      name: auth.user.name,
    });
    if (!policy.valid) {
      return NextResponse.json(
        { error: `Política de senha forte: ${policy.errors[0]}`, policyErrors: policy.errors },
        { status: 400 }
      );
    }
  } else if (newPassword.length < 8) {
    return NextResponse.json(
      { error: 'A nova senha deve ter pelo menos 8 caracteres.' },
      { status: 400 }
    );
  }

  const row = db
    .prepare('SELECT password_hash, token_version FROM users WHERE id = ?')
    .get(auth.user.id) as { password_hash: string | null; token_version: number | null } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return NextResponse.json({ error: 'Senha atual incorreta.' }, { status: 400 });
  }

  const ip = getClientIp(req);
  const nowIso = new Date().toISOString();
  const newVersion = Number(row.token_version || 1) + 1;

  db.prepare(
    `UPDATE users SET
       password_hash = ?,
       token_version = ?,
       password_changed_at = ?,
       must_change_password = 0,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(hashPassword(newPassword), newVersion, nowIso, auth.user.id);

  revokeAllUserSessions(db, auth.user.id, `${auth.user.name} (troca de senha)`);

  logAudit(db, {
    entityType: 'AUTH',
    entityId: auth.user.id,
    entityCode: auth.user.email,
    action: 'PASSWORD_CHANGED',
    actorName: auth.user.name,
    ipAddress: ip,
    summary: `${auth.user.name} alterou a própria senha (política forte validada). Outras sessões foram encerradas.`,
  });

  logSecurityEvent(db, {
    eventType: 'PASSWORD_CHANGED',
    severity: 'INFO',
    actorName: auth.user.name,
    targetEmail: auth.user.email,
    ipAddress: ip,
    summary: `${auth.user.name} redefiniu a própria senha e revogou sessões anteriores.`,
  });

  const res = NextResponse.json({ ok: true });
  await setSessionCookie(
    res,
    {
      id: auth.user.id,
      email: auth.user.email,
      name: auth.user.name,
      role: auth.user.role,
      company_id: auth.user.company_id,
      token_version: newVersion,
    },
    req
  );
  return res;
}
