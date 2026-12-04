import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextSequentialNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'quotes:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const status = req.nextUrl.searchParams.get('status') || '';

  const conds: string[] = [];
  const params: string[] = [];
  if (q) {
    conds.push('(qt.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR qt.seller_name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status) {
    conds.push('qt.status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const quotes = db.prepare(`
    SELECT qt.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.cnpj as customer_cnpj,
      (SELECT COUNT(*) FROM quote_items qi WHERE qi.quote_id = qt.id) as items_count,
      (SELECT COUNT(*) FROM service_orders so WHERE so.quote_id = qt.id) as linked_os_count
    FROM quotes qt
    JOIN customers c ON c.id = qt.customer_id
    ${where}
    ORDER BY qt.id DESC
  `).all(...params);

  return NextResponse.json({ quotes });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'quotes:write');
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  if (!body.customer_id) {
    return NextResponse.json({ error: 'Selecione um cliente.' }, { status: 400 });
  }

  const number = nextSequentialNumber(db, 'quotes', 'COT');
  const items: Array<Record<string, unknown>> = Array.isArray(body.items) ? body.items : [];
  const totalValue = items.reduce((acc, it) => acc + Number(it.quantity || 1) * Number(it.unit_price || 0), 0);

  const info = db.prepare(`
    INSERT INTO quotes (
      number, revision, customer_id, contact_name, contact_phone, contact_email, contact_department,
      seller_name, commercial_sector, service_type, transport, payment_condition, delivery_term, validity_term,
      status, next_contact_date, total_value, notes,
      decision_rule, calibration_interval_agreed, calibration_interval_months,
      capability_confirmed, method_defined, outsourcing_informed
    ) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    number,
    Number(body.customer_id),
    body.contact_name || null,
    body.contact_phone || null,
    body.contact_email || null,
    body.contact_department || null,
    body.seller_name || auth.user.name,
    body.commercial_sector || 'Comercial',
    body.service_type || 'Calibração rastreável',
    body.transport || 'Por conta do cliente',
    body.payment_condition || 'Boleto 30 dias',
    body.delivery_term || '7 dias úteis',
    body.validity_term || '15 dias',
    body.status || 'ABERTO',
    body.next_contact_date || null,
    totalValue,
    body.notes || null,
    body.decision_rule || 'NAO_APLICAVEL',
    body.calibration_interval_agreed ? 1 : 0,
    body.calibration_interval_months ? Number(body.calibration_interval_months) : null,
    body.capability_confirmed ? 1 : 0,
    body.method_defined ? 1 : 0,
    body.outsourcing_informed ? 1 : 0
  );

  const quoteId = Number(info.lastInsertRowid);
  const insertItem = db.prepare(`
    INSERT INTO quote_items (
      quote_id, item_index, service_catalog_id, equipment_id, description, sector,
      execution_location, calibration_kind, quantity, unit_price, total_price
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  items.forEach((it, idx) => {
    const qty = Number(it.quantity || 1);
    const price = Number(it.unit_price || 0);
    insertItem.run(
      quoteId,
      idx + 1,
      it.service_catalog_id ? Number(it.service_catalog_id) : null,
      it.equipment_id ? Number(it.equipment_id) : null,
      String(it.description || 'Serviço metrológico'),
      String(it.sector || 'Calibrações diversas'),
      String(it.execution_location || 'Laboratório DANMETRO'),
      String(it.calibration_kind || 'Rastreável'),
      qty,
      price,
      qty * price
    );
  });

  logAudit(db, {
    entityType: 'QUOTE',
    entityId: quoteId,
    entityCode: number,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Cotação ${number} criada com ${items.length} item(ns) — Total R$ ${totalValue.toFixed(2)}.`,
  });

  const quote = db.prepare('SELECT * FROM quotes WHERE id = ?').get(quoteId);
  return NextResponse.json({ quote }, { status: 201 });
}
