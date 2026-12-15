import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, logSecurityEvent } from '@/lib/db';
import { getClientIp, requireAuth } from '@/lib/auth-server';
import { BACKUPS_DIR } from '@/lib/backup';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, 'security:manage');
  if (error) return error;

  const { id } = await ctx.params;
  const backupId = Number(id);
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM security_backups WHERE id = ?')
    .get(backupId) as { id: number; filename: string; sha256_encrypted: string } | undefined;

  if (!row) {
    return NextResponse.json({ error: 'Backup não encontrado.' }, { status: 404 });
  }

  const safeName = path.basename(row.filename);
  const fullPath = path.join(BACKUPS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: 'Arquivo físico de backup não encontrado.' }, { status: 404 });
  }

  const ip = getClientIp(req);
  logAudit(db, {
    entityType: 'SECURITY',
    entityId: backupId,
    entityCode: safeName,
    action: 'BACKUP_DOWNLOADED',
    actorName: auth.user.name,
    ipAddress: ip,
    summary: `Backup criptografado ${safeName} exportado para armazenamento externo por ${auth.user.name}.`,
  });
  logSecurityEvent(db, {
    eventType: 'BACKUP_VERIFIED',
    severity: 'MEDIUM',
    actorName: auth.user.name,
    ipAddress: ip,
    summary: `Download de backup criptografado ${safeName} realizado por ${auth.user.name}.`,
  });

  const buffer = fs.readFileSync(fullPath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
