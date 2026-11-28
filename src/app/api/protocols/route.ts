import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextDocumentNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'protocols:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const status = req.nextUrl.searchParams.get('status') || '';

  const conds: string[] = [];
  const params: string[] = [];
  if (q) {
    conds.push('(p.number LIKE ? OR p.nfe_entry_number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status) {
    conds.push('p.status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const protocols = db.prepare(`
    SELECT p.*,
      c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.cnpj as customer_cnpj,
      qt.number as quote_number,
      (SELECT COUNT(*) FROM service_orders so WHERE so.protocol_id = p.id) as linked_os_count,
      (SELECT COUNT(*) FROM return_protocols rp WHERE rp.entry_protocol_id = p.id) as return_protocols_count
    FROM entry_protocols p
    JOIN customers c ON c.id = p.customer_id
    LEFT JOIN quotes qt ON qt.id = p.quote_id
    ${where}
    ORDER BY p.id DESC
  `).all(...params);

  return NextResponse.json({ protocols });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'protocols:write');
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  if (!body.customer_id) {
    return NextResponse.json({ error: 'Cliente é obrigatório.' }, { status: 400 });
  }

  const number = nextDocumentNumber(db, 'PR');
  const today = new Date().toISOString().slice(0, 10);

  const info = db.prepare(`
    INSERT INTO entry_protocols (
      number, customer_id, quote_id, receipt_method, receipt_doc_type, nfe_entry_number,
      packaging_description, status, entry_date, due_date, received_by, delivered_by, items_summary, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ABERTO', ?, ?, ?, ?, ?, ?)
  `).run(
    number,
    Number(body.customer_id),
    body.quote_id ? Number(body.quote_id) : null,
    body.receipt_method || 'Cliente (Presencial)',
    body.receipt_doc_type || 'NF-e',
    body.nfe_entry_number || null,
    body.packaging_description || null,
    body.entry_date || today,
    body.due_date || null,
    body.received_by || auth.user.name,
    body.delivered_by || null,
    body.items_summary || null,
    body.notes || null
  );

  const id = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'PROTOCOL',
    entityId: id,
    entityCode: number,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Protocolo de Recebimento ${number} registrado (${body.receipt_method || 'Presencial'}${body.nfe_entry_number ? ` • Doc: ${body.nfe_entry_number}` : ''}).`,
  });

  const protocol = db.prepare('SELECT * FROM entry_protocols WHERE id = ?').get(id);
  return NextResponse.json({ protocol }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'protocols:write');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const id = Number(body.id);
  const existing = db.prepare('SELECT * FROM entry_protocols WHERE id = ?').get(id) as Record<string, string | number | null> | undefined;
  if (!existing) return NextResponse.json({ error: 'Protocolo não encontrado.' }, { status: 404 });

  const newStatus = body.status || existing.status;
  const finalizedAt = newStatus === 'FINALIZADO' ? new Date().toISOString().slice(0, 10) : null;

  db.prepare('UPDATE entry_protocols SET status = ?, finalized_at = ? WHERE id = ?').run(newStatus, finalizedAt, id);

  logAudit(db, {
    entityType: 'PROTOCOL',
    entityId: id,
    entityCode: String(existing.number),
    action: 'STATUS_CHANGED',
    actorName: auth.user.name,
    fieldChanged: 'status',
    oldValue: String(existing.status),
    newValue: String(newStatus),
    summary: `Protocolo de Recebimento ${existing.number} alterado para ${newStatus}.`,
  });

  return NextResponse.json({ ok: true });
}
