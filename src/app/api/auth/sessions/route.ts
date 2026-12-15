import { NextRequest, NextResponse } from 'next/server';
import { getDb, logSecurityEvent } from '@/lib/db';
import {
  getClientIp,
  requireAuth,
  revokeAllUserSessions,
  revokeSessionByJti,
} from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  const db = getDb();
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT id, jti, ip_address, user_agent, created_at, last_seen_at, expires_at
       FROM user_sessions
       WHERE user_id = ? AND revoked = 0 AND expires_at > ?
       ORDER BY last_seen_at DESC`
    )
    .all(auth.user.id, nowIso) as Array<Record<string, unknown>>;

  const sessions = rows.map((r) => ({
    ...r,
    isCurrent: Boolean(auth.payload.jti && r.jti === auth.payload.jti),
  }));

  return NextResponse.json({ sessions });
}

export async function DELETE(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  const db = getDb();
  const jti = req.nextUrl.searchParams.get('jti');
  const others = req.nextUrl.searchParams.get('others') === '1';
  const ip = getClientIp(req);

  if (others) {
    const count = revokeAllUserSessions(db, auth.user.id, auth.user.name, auth.payload.jti);
    logSecurityEvent(db, {
      eventType: 'SESSION_REVOKED',
      severity: 'INFO',
      actorName: auth.user.name,
      targetEmail: auth.user.email,
      ipAddress: ip,
      summary: `${auth.user.name} encerrou ${count} outra(s) sessão(ões) ativa(s).`,
    });
    return NextResponse.json({ ok: true, revokedCount: count });
  }

  if (!jti) {
    return NextResponse.json({ error: 'Informe jti ou others=1.' }, { status: 400 });
  }

  const owned = db
    .prepare('SELECT id FROM user_sessions WHERE jti = ? AND user_id = ?')
    .get(jti, auth.user.id);
  if (!owned) {
    return NextResponse.json({ error: 'Sessão não encontrada.' }, { status: 404 });
  }

  revokeSessionByJti(db, jti, auth.user.name);
  logSecurityEvent(db, {
    eventType: 'SESSION_REVOKED',
    severity: 'INFO',
    actorName: auth.user.name,
    targetEmail: auth.user.email,
    ipAddress: ip,
    summary: `${auth.user.name} encerrou manualmente uma sessão ativa.`,
  });

  return NextResponse.json({ ok: true });
}
