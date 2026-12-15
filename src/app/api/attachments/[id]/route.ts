import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { getClientIp, requireAuth } from '@/lib/auth-server';
import { hasAnyPermission, type Permission } from '@/lib/rbac';
import { sanitizeDownloadFilename } from '@/lib/file-security';

export const runtime = 'nodejs';

const UPLOADS_DIR = path.join(process.cwd(), 'data', 'uploads');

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

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  const { id } = await ctx.params;
  const db = getDb();
  const att = db
    .prepare('SELECT * FROM attachments WHERE id = ?')
    .get(Number(id)) as Record<string, unknown> | undefined;

  if (!att) {
    return NextResponse.json({ error: 'Anexo não encontrado.' }, { status: 404 });
  }

  // Proteção anti-IDOR: valida se o usuário possui permissão para a entidade dona do anexo
  const viewPerms = ENTITY_VIEW_PERMS[String(att.entity_type || '').toUpperCase()];
  if (!viewPerms || !hasAnyPermission(auth.user.role, viewPerms)) {
    return NextResponse.json(
      { error: 'Acesso negado: seu perfil não possui permissão para este anexo.' },
      { status: 403 }
    );
  }

  const safeStored = path.basename(String(att.stored_name));
  const fullPath = path.join(UPLOADS_DIR, safeStored);
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: 'Arquivo físico não encontrado.' }, { status: 404 });
  }

  const buffer = fs.readFileSync(fullPath);
  const safeFilename = sanitizeDownloadFilename(String(att.file_name || 'anexo'));
  const mime = String(att.mime_type || 'application/octet-stream');
  const isImage = mime.startsWith('image/');

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `${isImage ? 'inline' : 'attachment'}; filename="${safeFilename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    },
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const att = db
    .prepare('SELECT * FROM attachments WHERE id = ?')
    .get(numId) as Record<string, unknown> | undefined;

  if (!att) {
    return NextResponse.json({ error: 'Anexo não encontrado.' }, { status: 404 });
  }

  const writePerms = ENTITY_WRITE_PERMS[String(att.entity_type || '').toUpperCase()];
  if (!writePerms || !hasAnyPermission(auth.user.role, writePerms)) {
    return NextResponse.json(
      { error: 'Você não tem permissão para remover anexos desta entidade.' },
      { status: 403 }
    );
  }

  const safeStored = path.basename(String(att.stored_name));
  const fullPath = path.join(UPLOADS_DIR, safeStored);
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // ignore fs error
    }
  }

  db.prepare('DELETE FROM attachments WHERE id = ?').run(numId);
  logAudit(db, {
    entityType: 'ATTACHMENT',
    entityId: numId,
    entityCode: `${att.entity_type}#${att.entity_id}`,
    action: 'DELETED',
    actorName: auth.user.name,
    ipAddress: getClientIp(req),
    summary: `Anexo "${att.file_name}" removido de ${att.entity_type} #${att.entity_id}.`,
  });

  return NextResponse.json({ ok: true });
}
