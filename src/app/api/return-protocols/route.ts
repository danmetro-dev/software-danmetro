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
    conds.push('(rp.number LIKE ? OR ep.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR rp.receiver_name LIKE ? OR rp.tracking_code LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  if (status) {
    conds.push('rp.status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const returnProtocols = db.prepare(`
    SELECT rp.*,
      ep.number as entry_protocol_number,
      ep.entry_date as entry_date,
      ep.nfe_entry_number as entry_nfe,
      c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.cnpj as customer_cnpj
    FROM return_protocols rp
    JOIN customers c ON c.id = rp.customer_id
    LEFT JOIN entry_protocols ep ON ep.id = rp.entry_protocol_id
    ${where}
    ORDER BY rp.id DESC
  `).all(...params);

  return NextResponse.json({ returnProtocols });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'protocols:write');
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  let customerId = body.customer_id ? Number(body.customer_id) : 0;
  let itemsSummary = body.items_summary || '';
  let osIds: number[] = Array.isArray(body.service_order_ids) ? body.service_order_ids.map(Number) : [];

  if (body.entry_protocol_id) {
    const ep = db.prepare('SELECT * FROM entry_protocols WHERE id = ?').get(Number(body.entry_protocol_id)) as Record<string, string | number | null> | undefined;
    if (ep) {
      if (!customerId) customerId = Number(ep.customer_id);
      if (!itemsSummary) itemsSummary = String(ep.items_summary || '');
      if (osIds.length === 0) {
        const linked = db.prepare('SELECT id FROM service_orders WHERE protocol_id = ?').all(Number(ep.id)) as Array<{ id: number }>;
        osIds = linked.map((r) => r.id);
      }
    }
  }

  if (!customerId) {
    return NextResponse.json({ error: 'Selecione um cliente ou protocolo de recebimento.' }, { status: 400 });
  }

  const number = nextDocumentNumber(db, 'PD');
  const today = new Date().toISOString().slice(0, 10);

  const info = db.prepare(`
    INSERT INTO return_protocols (
      number, entry_protocol_id, customer_id, delivery_method, delivery_doc_type,
      delivery_doc_number, carrier_name, tracking_code, packaging_description,
      service_order_ids_json, items_summary, notes, return_date, issued_by, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDENTE_ASSINATURA')
  `).run(
    number,
    body.entry_protocol_id ? Number(body.entry_protocol_id) : null,
    customerId,
    body.delivery_method || 'Entrega Empresa',
    body.delivery_doc_type || 'Recibo de Devolução',
    body.delivery_doc_number || null,
    body.carrier_name || null,
    body.tracking_code || null,
    body.packaging_description || null,
    JSON.stringify(osIds),
    itemsSummary || null,
    body.notes || null,
    body.return_date || today,
    auth.user.name
  );

  const id = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'RETURN_PROTOCOL',
    entityId: id,
    entityCode: number,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Protocolo de Devolução ${number} emitido${body.entry_protocol_id ? ` (vinculado ao Protocolo de Entrada #${body.entry_protocol_id})` : ''}.`,
  });

  const item = db.prepare('SELECT * FROM return_protocols WHERE id = ?').get(id);
  return NextResponse.json({ returnProtocol: item }, { status: 201 });
}
