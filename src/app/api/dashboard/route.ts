import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'dashboard:view');
  if (error) return error;

  const db = getDb();

  const osTotal = (db.prepare("SELECT COUNT(*) as c FROM service_orders WHERE status NOT IN ('CAN','EXC')").get() as { c: number }).c;
  const osOpen = (db.prepare("SELECT COUNT(*) as c FROM service_orders WHERE status NOT IN ('FIN','CAN','EXC')").get() as { c: number }).c;
  const osOverdue = (db.prepare("SELECT COUNT(*) as c FROM service_orders WHERE status NOT IN ('FIN','CAN','EXC') AND due_date IS NOT NULL AND due_date < date('now')").get() as { c: number }).c;
  const osDone = (db.prepare("SELECT COUNT(*) as c FROM service_orders WHERE status = 'FIN'").get() as { c: number }).c;

  const quotesPending = (db.prepare("SELECT COUNT(*) as c FROM quotes WHERE status IN ('ABERTO','AGUARDANDO_APROVACAO')").get() as { c: number }).c;
  const quotesApprovedValue = (db.prepare("SELECT COALESCE(SUM(total_value), 0) as v FROM quotes WHERE status IN ('APROVADO','OS_EMITIDA','FINALIZADO')").get() as { v: number }).v;
  const equipmentTotal = (db.prepare("SELECT COUNT(*) as c FROM equipment WHERE status = 'ATIVO'").get() as { c: number }).c;
  const customersTotal = (db.prepare("SELECT COUNT(*) as c FROM customers WHERE status = 'ATIVO'").get() as { c: number }).c;
  const ticketsOpen = (db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status NOT IN ('Encerrado','Convertido em O.S.')").get() as { c: number }).c;
  const protocolsOpen = (db.prepare("SELECT COUNT(*) as c FROM entry_protocols WHERE status = 'ABERTO'").get() as { c: number }).c;

  const bySector = db.prepare(`
    SELECT sector as name, COUNT(*) as count
    FROM service_orders
    WHERE status NOT IN ('CAN','EXC')
    GROUP BY sector
    ORDER BY count DESC
  `).all();

  const byTechnician = db.prepare(`
    SELECT COALESCE(technician_name, 'Não atribuído') as name, COUNT(*) as count
    FROM service_orders
    WHERE status NOT IN ('FIN','CAN','EXC')
    GROUP BY technician_name
    ORDER BY count DESC
  `).all();

  const byStatus = db.prepare(`
    SELECT status as code, COUNT(*) as count
    FROM service_orders
    WHERE status NOT IN ('CAN','EXC')
    GROUP BY status
    ORDER BY count DESC
  `).all();

  const quoteFunnel = db.prepare(`
    SELECT status, COUNT(*) as count, COALESCE(SUM(total_value), 0) as total_value
    FROM quotes
    GROUP BY status
  `).all();

  const upcomingOrders = db.prepare(`
    SELECT so.*, c.legal_name as customer_name, c.trade_name as customer_trade_name,
           e.name as equipment_name, e.tag as equipment_tag, q.number as quote_number
    FROM service_orders so
    JOIN customers c ON c.id = so.customer_id
    LEFT JOIN equipment e ON e.id = so.equipment_id
    LEFT JOIN quotes q ON q.id = so.quote_id
    WHERE so.status NOT IN ('FIN','CAN','EXC')
    ORDER BY CASE WHEN so.due_date IS NULL THEN 1 ELSE 0 END, so.due_date ASC
    LIMIT 8
  `).all();

  const expiringEquipment = db.prepare(`
    SELECT e.*, c.legal_name as customer_name, c.trade_name as customer_trade_name
    FROM equipment e
    JOIN customers c ON c.id = e.customer_id
    WHERE e.status = 'ATIVO' AND e.next_calibration_date IS NOT NULL
    ORDER BY e.next_calibration_date ASC
    LIMIT 6
  `).all();

  const recentAudit = db.prepare(`
    SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12
  `).all();

  return NextResponse.json({
    kpis: {
      osTotal,
      osOpen,
      osOverdue,
      osDone,
      quotesPending,
      quotesApprovedValue,
      equipmentTotal,
      customersTotal,
      ticketsOpen,
      protocolsOpen,
    },
    charts: {
      bySector,
      byTechnician,
      byStatus,
      quoteFunnel,
    },
    upcomingOrders,
    expiringEquipment,
    recentAudit,
  });
}
