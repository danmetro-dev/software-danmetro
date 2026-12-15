import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { getSafeUserById, requireAuth, setSessionCookie } from '@/lib/auth-server';

export const runtime = 'nodejs';

const EDITABLE_FIELDS = ['name', 'phone', 'sector', 'job_title'] as const;
type EditableField = (typeof EDITABLE_FIELDS)[number];

export async function GET(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;
  return NextResponse.json({ user: auth.user, company: auth.company, permissions: auth.permissions });
}

export async function PATCH(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const current: Record<EditableField, string | null> = {
    name: auth.user.name,
    phone: auth.user.phone,
    sector: auth.user.sector,
    job_title: auth.user.job_title,
  };
  const next = { ...current };
  const changed: string[] = [];

  for (const field of EDITABLE_FIELDS) {
    if (body[field] === undefined) continue;
    const raw = body[field] == null ? '' : String(body[field]).trim();
    const value = raw === '' ? null : raw;
    if (field === 'name' && !value) {
      return NextResponse.json({ error: 'O nome não pode ficar em branco.' }, { status: 400 });
    }
    if (value !== current[field]) {
      next[field] = value;
      changed.push(field);
    }
  }

  if (changed.length === 0) {
    return NextResponse.json({ user: auth.user });
  }

  const db = getDb();
  db.prepare(
    "UPDATE users SET name = ?, phone = ?, sector = ?, job_title = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(next.name, next.phone, next.sector, next.job_title, auth.user.id);

  const user = getSafeUserById(db, auth.user.id)!;

  logAudit(db, {
    entityType: 'USER',
    entityId: user.id,
    entityCode: user.email,
    action: 'UPDATED',
    actorName: user.name,
    fieldChanged: changed.join(', '),
    summary: `${user.name} atualizou os próprios dados (${changed.join(', ')}).`,
  });

  const res = NextResponse.json({ user });
  if (changed.includes('name')) {
    const tv = db.prepare('SELECT token_version FROM users WHERE id = ?').get(user.id) as
      | { token_version: number | null }
      | undefined;
    await setSessionCookie(
      res,
      {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        company_id: user.company_id,
        token_version: Number(tv?.token_version || 1),
      },
      req
    );
  }
  return res;
}
