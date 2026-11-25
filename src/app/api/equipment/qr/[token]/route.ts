import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const db = getDb();

  const equipment = db.prepare(`
    SELECT e.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.city as customer_city, c.state as customer_state
    FROM equipment e
    JOIN customers c ON c.id = e.customer_id
    WHERE e.qr_token = ?
  `).get(token) as Record<string, unknown> | undefined;

  if (!equipment) {
    return NextResponse.json({ error: 'Etiqueta QR não encontrada.' }, { status: 404 });
  }

  const serviceOrders = db.prepare(`
    SELECT so.id, so.number, so.status, so.service_type, so.sector, so.technician_name,
           so.opened_at, so.completed_at, so.finalized_at, so.certificate_number,
           so.service_performed, so.execution_location,
           q.number as quote_number, p.number as protocol_number
    FROM service_orders so
    LEFT JOIN quotes q ON q.id = so.quote_id
    LEFT JOIN entry_protocols p ON p.id = so.protocol_id
    WHERE so.equipment_id = ?
    ORDER BY so.id DESC
  `).all(Number(equipment.id)) as Array<Record<string, unknown>>;

  const standardsByOs: Record<number, unknown[]> = {};
  for (const so of serviceOrders) {
    standardsByOs[Number(so.id)] = db.prepare(`
      SELECT sr.tag, sr.name, sr.certificate_number, sr.valid_until, sr.sector
      FROM service_order_standards sos
      JOIN standard_resources sr ON sr.id = sos.standard_id
      WHERE sos.service_order_id = ?
    `).all(Number(so.id));
  }

  const auditLogs = db.prepare(`
    SELECT * FROM audit_logs
    WHERE (entity_type = 'EQUIPMENT' AND entity_id = ?)
       OR (entity_type = 'OS' AND entity_id IN (SELECT id FROM service_orders WHERE equipment_id = ?))
    ORDER BY id DESC LIMIT 40
  `).all(Number(equipment.id), Number(equipment.id));

  return NextResponse.json({ equipment, serviceOrders, standardsByOs, auditLogs });
}
