import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextDocumentNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const status = req.nextUrl.searchParams.get('status') || '';

  const conds: string[] = [];
  const params: string[] = [];
  if (q) {
    conds.push('(oe.number LIKE ? OR qt.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR oe.invoice_number LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (status) {
    conds.push('oe.status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const executionOrders = db.prepare(`
    SELECT oe.*,
      qt.number as quote_number,
      c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.cnpj as customer_cnpj
    FROM execution_orders oe
    JOIN customers c ON c.id = oe.customer_id
    LEFT JOIN quotes qt ON qt.id = oe.quote_id
    ${where}
    ORDER BY oe.id DESC
  `).all(...params);

  return NextResponse.json({ executionOrders });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['os:create', 'os:edit', 'quotes:convert']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  if (!body.quote_id && !body.customer_id) {
    return NextResponse.json({ error: 'Selecione uma Cotação ou Cliente para gerar a Ordem de Execução.' }, { status: 400 });
  }

  let customerId = body.customer_id ? Number(body.customer_id) : 0;
  let contactName = body.contact_name || '';
  let contactPhone = body.contact_phone || '';
  let serviceAddress = body.service_address || '';
  let deliveryTerm = body.delivery_term || '7 dias úteis';
  let planningSummary = body.planning_summary || '';
  let totalValue = Number(body.total_value || 0);
  let items: Array<Record<string, unknown>> = Array.isArray(body.items) ? body.items : [];

  // Pull everything automatically from Cotação + its linked O.S. (N48_CotOSExt behavior!)
  if (body.quote_id) {
    const q = db.prepare(`
      SELECT qt.*, c.address, c.city, c.state, c.phone as cphone
      FROM quotes qt JOIN customers c ON c.id = qt.customer_id
      WHERE qt.id = ?
    `).get(Number(body.quote_id)) as Record<string, string | number | null> | undefined;

    if (!q) {
      return NextResponse.json({ error: 'Cotação não encontrada.' }, { status: 404 });
    }

    customerId = Number(q.customer_id);
    contactName = contactName || String(q.contact_name || '');
    contactPhone = contactPhone || String(q.contact_phone || q.cphone || '');
    serviceAddress = serviceAddress || [q.address, q.city, q.state].filter(Boolean).join(' - ');
    deliveryTerm = String(q.delivery_term || deliveryTerm);
    planningSummary = planningSummary || String(q.planning_summary || q.notes || '');
    totalValue = Number(q.total_value || 0);

    const qItems = db.prepare('SELECT * FROM quote_items WHERE quote_id = ? ORDER BY item_index ASC').all(Number(q.id)) as Array<Record<string, string | number | null>>;
    const linkedOs = db.prepare('SELECT * FROM service_orders WHERE quote_id = ? ORDER BY quote_item_index ASC, id ASC').all(Number(q.id)) as Array<Record<string, string | number | null>>;

    if (items.length === 0) {
      if (linkedOs.length > 0) {
        items = linkedOs.map((os, idx) => {
          const matchingQi = qItems.find((qi) => Number(qi.item_index) === Number(os.quote_item_index)) || qItems[idx];
          return {
            item_index: idx + 1,
            os_id: Number(os.id),
            os_number: String(os.number),
            description: String(os.summary || matchingQi?.description || os.sector || ''),
            sector: String(os.sector || ''),
            execution_location: String(os.execution_location || 'Laboratório DANMETRO'),
            service_type: String(os.service_type || q.service_type || 'Calibração rastreável'),
            executed: ['DIG', 'DEV', 'AFT', 'FAT', 'APG', 'FIN'].includes(String(os.status)) ? 'SIM' : null,
            observation: '',
          };
        });
      } else {
        items = qItems.map((qi, idx) => ({
          item_index: Number(qi.item_index || idx + 1),
          os_id: null,
          os_number: 'A gerar',
          description: String(qi.description || ''),
          sector: String(qi.sector || ''),
          execution_location: String(qi.execution_location || 'Laboratório DANMETRO'),
          service_type: String(q.service_type || 'Calibração rastreável'),
          executed: null,
          observation: '',
        }));
      }
    }
  }

  const number = nextDocumentNumber(db, 'OE');
  const info = db.prepare(`
    INSERT INTO execution_orders (
      number, quote_id, customer_id, contact_name, contact_phone, service_address,
      delivery_term, planning_summary, items_json, technical_notes, execution_date,
      total_value, status, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ABERTA', ?)
  `).run(
    number,
    body.quote_id ? Number(body.quote_id) : null,
    customerId,
    contactName || null,
    contactPhone || null,
    serviceAddress || null,
    deliveryTerm || null,
    planningSummary || null,
    JSON.stringify(items),
    body.technical_notes || null,
    body.execution_date || new Date().toISOString().slice(0, 10),
    totalValue,
    auth.user.name
  );

  const id = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'EXECUTION_ORDER',
    entityId: id,
    entityCode: number,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Ordem de Execução ${number} gerada (${items.length} item(ns) combinando Cotação + O.S.).`,
  });

  const oe = db.prepare('SELECT * FROM execution_orders WHERE id = ?').get(id);
  return NextResponse.json({ executionOrder: oe }, { status: 201 });
}
