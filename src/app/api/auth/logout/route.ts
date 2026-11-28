import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { clearSessionCookie, getSessionContext } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const { context } = await getSessionContext(req);

  if (context) {
    logAudit(getDb(), {
      entityType: 'AUTH',
      entityId: context.user.id,
      entityCode: context.user.email,
      action: 'LOGOUT',
      actorName: context.user.name,
      summary: `${context.user.name} saiu do sistema.`,
    });
  }

  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
