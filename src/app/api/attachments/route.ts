import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

const UPLOADS_DIR = path.join(process.cwd(), 'data', 'uploads');
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);
const ALLOWED_ENTITIES = new Set(['EQUIPMENT', 'PROTOCOL', 'OS', 'STANDARD', 'FNC']);

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'dashboard:view');
  if (error) return error;

  const entityType = (req.nextUrl.searchParams.get('entityType') || '').toUpperCase();
  const entityId = Number(req.nextUrl.searchParams.get('entityId') || 0);
  if (!ALLOWED_ENTITIES.has(entityType) || !entityId) {
    return NextResponse.json({ error: 'Parâmetros entityType e entityId inválidos.' }, { status: 400 });
  }

  const db = getDb();
  const attachments = db
    .prepare('SELECT * FROM attachments WHERE entity_type = ? AND entity_id = ? ORDER BY id DESC')
    .all(entityType, entityId);

  return NextResponse.json({ attachments });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['equipment:write', 'protocols:write', 'os:edit', 'standards:write']);
  if (error) return error;

  const formData = await req.formData();
  const file = formData.get('file');
  const entityType = String(formData.get('entityType') || '').toUpperCase();
  const entityId = Number(formData.get('entityId') || 0);
  const caption = String(formData.get('caption') || '').trim();

  if (!ALLOWED_ENTITIES.has(entityType) || !entityId) {
    return NextResponse.json({ error: 'Entidade inválida para anexo.' }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Arquivo não enviado.' }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'Arquivo deve ter entre 1 byte e 8 MB.' }, { status: 400 });
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return NextResponse.json(
      { error: 'Tipo de arquivo não permitido. Envie imagens (JPG, PNG, WEBP) ou PDF.' },
      { status: 400 }
    );
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const ext = path.extname(file.name).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10) || '.bin';
  const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, storedName);

  const bytes = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(fullPath, bytes);

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO attachments (entity_type, entity_id, file_name, stored_name, mime_type, size_bytes, caption, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      entityType,
      entityId,
      file.name.slice(0, 200),
      storedName,
      file.type,
      bytes.length,
      caption || null,
      auth.user.name
    );

  const attId = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'ATTACHMENT',
    entityId: attId,
    entityCode: `${entityType}#${entityId}`,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Anexo "${file.name}" adicionado em ${entityType} #${entityId}${caption ? ` (${caption})` : ''}.`,
  });

  const attachment = db.prepare('SELECT * FROM attachments WHERE id = ?').get(attId);
  return NextResponse.json({ attachment }, { status: 201 });
}
