import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, logSecurityEvent } from '@/lib/db';
import { getClientIp, requireAuth } from '@/lib/auth-server';
import { hasAnyPermission, type Permission } from '@/lib/rbac';
import { inspectFileMagicBytes, sanitizeDownloadFilename } from '@/lib/file-security';

export const runtime = 'nodejs';

const UPLOADS_DIR = path.join(process.cwd(), 'data', 'uploads');
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB

const ENTITY_VIEW_PERMS: Record<string, readonly Permission[]> = {
  EQUIPMENT: ['equipment:view'],
  PROTOCOL: ['protocols:view'],
  OS: ['os:view'],
  STANDARD: ['standards:view'],
  FNC: ['standards:view', 'validity:view', 'audit:view'],
};

const ENTITY_WRITE_PERMS: Record<string, readonly Permission[]> = {
  EQUIPMENT: ['equipment:write'],
  PROTOCOL: ['protocols:write'],
  OS: ['os:edit', 'os:create'],
  STANDARD: ['standards:write'],
  FNC: ['standards:write', 'validity:manage'],
};

export async function GET(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  const entityType = (req.nextUrl.searchParams.get('entityType') || '').toUpperCase();
  const entityId = Number(req.nextUrl.searchParams.get('entityId') || 0);
  const reqPerms = ENTITY_VIEW_PERMS[entityType];
  if (!reqPerms || !entityId) {
    return NextResponse.json({ error: 'Parâmetros entityType e entityId inválidos.' }, { status: 400 });
  }
  if (!hasAnyPermission(auth.user.role, reqPerms)) {
    return NextResponse.json(
      { error: 'Você não tem permissão para visualizar anexos desta entidade.' },
      { status: 403 }
    );
  }

  const db = getDb();
  const attachments = db
    .prepare('SELECT * FROM attachments WHERE entity_type = ? AND entity_id = ? ORDER BY id DESC')
    .all(entityType, entityId);

  return NextResponse.json({ attachments });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  const formData = await req.formData();
  const file = formData.get('file');
  const entityType = String(formData.get('entityType') || '').toUpperCase();
  const entityId = Number(formData.get('entityId') || 0);
  const caption = String(formData.get('caption') || '').trim();

  const writePerms = ENTITY_WRITE_PERMS[entityType];
  if (!writePerms || !entityId) {
    return NextResponse.json({ error: 'Entidade inválida para anexo.' }, { status: 400 });
  }
  if (!hasAnyPermission(auth.user.role, writePerms)) {
    return NextResponse.json(
      { error: 'Você não tem permissão para anexar arquivos nesta entidade.' },
      { status: 403 }
    );
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Arquivo não enviado.' }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'Arquivo deve ter entre 1 byte e 8 MB.' }, { status: 400 });
  }

  const db = getDb();
  const ip = getClientIp(req);
  const bytes = Buffer.from(await file.arrayBuffer());

  // Inspeção rigorosa de Magic Bytes (impede arquivos HTML/SVG/executáveis disfarçados)
  const inspected = inspectFileMagicBytes(bytes, file.type);
  if (!inspected.valid || !inspected.detectedMime || !inspected.canonicalExt || !inspected.sha256) {
    logSecurityEvent(db, {
      eventType: 'UPLOAD_BLOCKED',
      severity: 'HIGH',
      actorName: auth.user.name,
      targetEmail: auth.user.email,
      ipAddress: ip,
      summary: `Upload suspeito bloqueado em ${entityType}#${entityId} ("${file.name.slice(0, 80)}"): ${inspected.reason}`,
    });
    return NextResponse.json(
      { error: inspected.reason || 'Arquivo rejeitado pela inspeção de segurança.' },
      { status: 400 }
    );
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const storedName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${inspected.canonicalExt}`;
  const fullPath = path.join(UPLOADS_DIR, storedName);
  fs.writeFileSync(fullPath, bytes, { mode: 0o600 });

  const safeDisplayName = sanitizeDownloadFilename(file.name);

  const info = db
    .prepare(
      `INSERT INTO attachments (
        entity_type, entity_id, file_name, stored_name, mime_type, size_bytes, caption, sha256_hash, uploaded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      entityType,
      entityId,
      safeDisplayName,
      storedName,
      inspected.detectedMime,
      bytes.length,
      caption || null,
      inspected.sha256,
      auth.user.name
    );

  const attId = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'ATTACHMENT',
    entityId: attId,
    entityCode: `${entityType}#${entityId}`,
    action: 'CREATED',
    actorName: auth.user.name,
    ipAddress: ip,
    summary: `Anexo "${safeDisplayName}" (${inspected.detectedMime}, SHA-256 ${inspected.sha256.slice(0, 12)}...) validado e salvo em ${entityType} #${entityId}.`,
  });

  const attachment = db.prepare('SELECT * FROM attachments WHERE id = ?').get(attId);
  return NextResponse.json({ attachment }, { status: 201 });
}
