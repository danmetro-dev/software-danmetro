import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

const UPLOADS_DIR = path.join(process.cwd(), 'data', 'uploads');

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'dashboard:view');
  if (error) return error;

  const { id } = await ctx.params;
  const db = getDb();
  const att = db
    .prepare('SELECT * FROM attachments WHERE id = ?')
    .get(Number(id)) as Record<string, unknown> | undefined;

  if (!att) {
    return NextResponse.json({ error: 'Anexo não encontrado.' }, { status: 404 });
  }

  const safeStored = path.basename(String(att.stored_name));
  const fullPath = path.join(UPLOADS_DIR, safeStored);
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: 'Arquivo físico não encontrado.' }, { status: 404 });
  }

  const buffer = fs.readFileSync(fullPath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': String(att.mime_type || 'application/octet-stream'),
      'Content-Disposition': `inline; filename="${String(att.file_name).replace(/"/g, '')}"`,
      'Cache-Control': 'private, max-age=3600',
    },
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, ['equipment:write', 'protocols:write', 'os:edit', 'standards:write']);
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
    summary: `Anexo "${att.file_name}" removido de ${att.entity_type} #${att.entity_id}.`,
  });

  return NextResponse.json({ ok: true });
}
