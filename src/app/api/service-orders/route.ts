import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextSequentialNumber } from '@/lib/db';
import { DEFAULT_CHECKLIST_QUESTIONS } from '@/lib/constants';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const status = req.nextUrl.searchParams.get('status') || '';
  const sector = req.nextUrl.searchParams.get('sector') || '';
  const technician = req.nextUrl.searchParams.get('technician') || '';
  const location = req.nextUrl.searchParams.get('location') || '';
  const serviceType = req.nextUrl.searchParams.get('serviceType') || '';

  const conds: string[] = [];
  const params: string[] = [];

  if (q) {
    conds.push('(so.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR e.name LIKE ? OR e.tag LIKE ? OR e.serial_number LIKE ? OR so.certificate_number LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like, like);
  }
  if (status) {
    conds.push('so.status = ?');
    params.push(status);
  }
  if (sector) {
    conds.push('so.sector = ?');
    params.push(sector);
  }
  if (technician) {
    conds.push('so.technician_name = ?');
    params.push(technician);
  }
  if (location) {
    conds.push('so.execution_location = ?');
    params.push(location);
  }
  if (serviceType) {
    conds.push('so.service_type = ?');
    params.push(serviceType);
  }

  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const orders = db.prepare(`
    SELECT so.*,
      c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.city as customer_city, c.state as customer_state,
      e.name as equipment_name, e.tag as equipment_tag, e.serial_number as equipment_serial, e.qr_token as equipment_qr,
      qt.number as quote_number,
      pr.number as protocol_number,
      (SELECT COUNT(*) FROM service_order_standards sos WHERE sos.service_order_id = so.id) as standards_count
    FROM service_orders so
    JOIN customers c ON c.id = so.customer_id
    LEFT JOIN equipment e ON e.id = so.equipment_id
    LEFT JOIN quotes qt ON qt.id = so.quote_id
    LEFT JOIN entry_protocols pr ON pr.id = so.protocol_id
    ${where}
    ORDER BY so.id DESC
  `).all(...params);

  return NextResponse.json({ orders });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'os:create');
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  if (!body.customer_id) {
    return NextResponse.json({ error: 'Selecione um cliente para abrir a O.S.' }, { status: 400 });
  }

  const number = nextSequentialNumber(db, 'service_orders', 'OS');
  const today = new Date().toISOString().slice(0, 10);

  const info = db.prepare(`
    INSERT INTO service_orders (
      number, customer_id, equipment_id, quote_id, quote_item_index, protocol_id, ticket_id,
      status, service_type, sector, execution_location, technician_name, seller_name,
      summary, problem_description, needs_billing, estimated_value, opened_at, due_date, scheduled_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    number,
    Number(body.customer_id),
    body.equipment_id ? Number(body.equipment_id) : null,
    body.quote_id ? Number(body.quote_id) : null,
    body.quote_item_index ? Number(body.quote_item_index) : null,
    body.protocol_id ? Number(body.protocol_id) : null,
    body.ticket_id ? Number(body.ticket_id) : null,
    body.status || 'ABT',
    body.service_type || 'Calibração rastreável',
    body.sector || 'Calibrações diversas',
    body.execution_location || 'Laboratório DANMETRO',
    body.technician_name || 'Não atribuído',
    body.seller_name || auth.user.name,
    body.summary || null,
    body.problem_description || null,
    body.needs_billing === false ? 0 : 1,
    Number(body.estimated_value || 0),
    today,
    body.due_date || null,
    body.scheduled_date || null
  );

  const osId = Number(info.lastInsertRowid);

  // Initialize default checklist rows
  const insertChk = db.prepare(
    'INSERT OR IGNORE INTO service_order_checklists (service_order_id, question_key, question_label, answer) VALUES (?, ?, ?, ?)'
  );
  for (const q of DEFAULT_CHECKLIST_QUESTIONS) {
    insertChk.run(osId, q.key, q.label, '');
  }

  logAudit(db, {
    entityType: 'OS',
    entityId: osId,
    entityCode: number,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Ordem de Serviço ${number} aberta (${body.service_type || 'Calibração rastreável'} — ${body.sector || 'Calibrações diversas'}).`,
  });

  const order = db.prepare('SELECT * FROM service_orders WHERE id = ?').get(osId);
  return NextResponse.json({ order }, { status: 201 });
}
