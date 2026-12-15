import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, verifyAuditChain, type AuditEntryInput } from '@/lib/db';
import { getClientIp, requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

// Allowlist estrita de ações que o navegador pode registrar diretamente (previne Audit Spoofing)
const CLIENT_ALLOWED_ACTIONS = new Set(['PDF_EXPORTED', 'DOCUMENT_VIEWED', 'QR_PRINTED']);
const CLIENT_ALLOWED_ENTITIES = new Set<AuditEntryInput['entityType']>([
  'OS',
  'QUOTE',
  'EQUIPMENT',
  'PROTOCOL',
  'RETURN_PROTOCOL',
  'EXECUTION_ORDER',
  'CERTIFICATE',
]);

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'audit:view');
  if (error) return error;

  const db = getDb();
  const entityType = req.nextUrl.searchParams.get('entityType') || '';
  const entityId = req.nextUrl.searchParams.get('entityId') || '';
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const verify = req.nextUrl.searchParams.get('verify') === '1';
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

  const chainVerification = verify ? verifyAuditChain(db) : undefined;

  return NextResponse.json({ logs, chainVerification });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'audit:log');
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  const rawAction = String(body.action || 'PDF_EXPORTED').toUpperCase();
  if (!CLIENT_ALLOWED_ACTIONS.has(rawAction)) {
    return NextResponse.json(
      { error: 'Ação de auditoria não permitida via cliente (registrada apenas pelo servidor).' },
      { status: 403 }
    );
  }

  const rawEntity = String(body.entityType || 'OS').toUpperCase() as AuditEntryInput['entityType'];
  const entityType: AuditEntryInput['entityType'] = CLIENT_ALLOWED_ENTITIES.has(rawEntity)
    ? rawEntity
    : 'OS';

  logAudit(db, {
    entityType,
    entityId: Number(body.entityId || 0),
    entityCode: String(body.entityCode || '').slice(0, 80),
    action: rawAction,
    actorName: auth.user.name,
    ipAddress: getClientIp(req),
    summary: String(body.summary || 'Documento exportado/visualizado.').slice(0, 400),
  });
  return NextResponse.json({ ok: true });
}
