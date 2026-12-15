import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import {
  clearSessionCookie,
  getClientIp,
  getSessionContext,
  revokeSessionByJti,
} from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const { context } = await getSessionContext(req);

  if (context) {
    const db = getDb();
    if (context.payload.jti) {
      revokeSessionByJti(db, context.payload.jti, context.user.name);
    }
    logAudit(db, {
      entityType: 'AUTH',
      entityId: context.user.id,
      entityCode: context.user.email,
      action: 'LOGOUT',
      actorName: context.user.name,
      ipAddress: getClientIp(req),
      summary: `${context.user.name} encerrou a sessão com segurança.`,
    });
  }

  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
