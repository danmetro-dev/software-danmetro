import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req);
  if (error) return error;

  const db = getDb();
  const sequences = db.prepare('SELECT * FROM document_sequences ORDER BY doc_type ASC').all();
  return NextResponse.json({ sequences });
}
