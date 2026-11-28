import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/password';
import { requireAuth, setSessionCookie } from '@/lib/auth-server';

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
  if (newPassword.length < 6) {
    return NextResponse.json(
      { error: 'A nova senha deve ter pelo menos 6 caracteres.' },
      { status: 400 }
    );
  }
  if (newPassword === currentPassword) {
    return NextResponse.json(
      { error: 'A nova senha deve ser diferente da senha atual.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const row = db
    .prepare('SELECT password_hash, token_version FROM users WHERE id = ?')
    .get(auth.user.id) as { password_hash: string | null; token_version: number | null } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return NextResponse.json({ error: 'Senha atual incorreta.' }, { status: 400 });
  }

  const newVersion = Number(row.token_version || 1) + 1;
  db.prepare(
    "UPDATE users SET password_hash = ?, token_version = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(hashPassword(newPassword), newVersion, auth.user.id);

  logAudit(db, {
    entityType: 'AUTH',
    entityId: auth.user.id,
    entityCode: auth.user.email,
    action: 'PASSWORD_CHANGED',
    actorName: auth.user.name,
    summary: `${auth.user.name} alterou a própria senha. Outras sessões foram encerradas.`,
  });

  const res = NextResponse.json({ ok: true });
  await setSessionCookie(res, {
    id: auth.user.id,
    email: auth.user.email,
    name: auth.user.name,
    role: auth.user.role,
    company_id: auth.user.company_id,
    token_version: newVersion,
  });
  return res;
}
