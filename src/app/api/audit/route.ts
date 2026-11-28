import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'audit:view');
  if (error) return error;

  const db = getDb();
  const entityType = req.nextUrl.searchParams.get('entityType') || '';
  const entityId = req.nextUrl.searchParams.get('entityId') || '';
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const limit = Math.min(Number(req.nextUrl.searchParams.get('limit') || 100), 300);

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (entityType) {
    conditions.push('entity_type = ?');
    params.push(entityType);
  }
  if (entityId) {
    conditions.push('entity_id = ?');
    params.push(Number(entityId));
  }
  if (q) {
    conditions.push('(entity_code LIKE ? OR summary LIKE ? OR actor_name LIKE ? OR action LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const logs = db
    .prepare(`SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT ?`)
    .all(...params, limit);

  return NextResponse.json({ logs });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'audit:log');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  logAudit(db, {
    entityType: body.entityType || 'OS',
    entityId: Number(body.entityId || 0),
    entityCode: String(body.entityCode || ''),
    action: String(body.action || 'PDF_EXPORTED'),
    actorName: auth.user.name,
    summary: String(body.summary || 'Ação registrada na trilha de auditoria.'),
    metadata: body.metadata,
  });
  return NextResponse.json({ ok: true });
}
