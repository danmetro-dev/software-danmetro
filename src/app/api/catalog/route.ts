import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'catalog:view');
  if (error) return error;

  const db = getDb();
  const catalog = db.prepare('SELECT * FROM service_catalog WHERE active = 1 ORDER BY code ASC').all();
  return NextResponse.json({ catalog });
}

export async function POST(req: NextRequest) {
  const { error } = await requireAuth(req, 'catalog:write');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  if (!body.code?.trim() || !body.name?.trim()) {
    return NextResponse.json({ error: 'Código e descrição são obrigatórios.' }, { status: 400 });
  }
  const info = db.prepare(`
    INSERT INTO service_catalog (code, name, sector, procedure_code, default_type, base_price, estimated_minutes, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    body.code.trim(),
    body.name.trim(),
    body.sector || 'Calibrações diversas',
    body.procedure_code || null,
    body.default_type || 'Calibração rastreável',
    Number(body.base_price || 0),
    Number(body.estimated_minutes || 60),
    body.description || null
  );
  const item = db.prepare('SELECT * FROM service_catalog WHERE id = ?').get(Number(info.lastInsertRowid));
  return NextResponse.json({ item }, { status: 201 });
}
