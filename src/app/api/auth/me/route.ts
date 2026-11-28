import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { clearSessionCookie, getSessionContext, mapSafeCompany } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { context, invalidCookie } = await getSessionContext(req);

  if (!context) {
    const res = NextResponse.json(
      { error: 'Sessão expirada ou não autenticada. Faça login novamente.' },
      { status: 401 }
    );
    if (invalidCookie) clearSessionCookie(res);
    return res;
  }

  const companies = (
    getDb()
      .prepare('SELECT * FROM companies WHERE active = 1 ORDER BY is_default DESC, trade_name ASC')
      .all() as Record<string, unknown>[]
  ).map(mapSafeCompany);

  return NextResponse.json(
    {
      user: context.user,
      company: context.company,
      companies,
      permissions: context.permissions,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
