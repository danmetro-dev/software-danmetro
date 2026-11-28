import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getDb } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'equipment:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const equipment = db.prepare(`
    SELECT e.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.cnpj as customer_cnpj, c.city as customer_city, c.state as customer_state
    FROM equipment e
    JOIN customers c ON c.id = e.customer_id
    WHERE e.id = ?
  `).get(numId) as Record<string, unknown> | undefined;

  if (!equipment) {
    return NextResponse.json({ error: 'Equipamento não encontrado.' }, { status: 404 });
  }

  const origin = req.nextUrl.origin;
  const traceUrl = `${origin}/rastreio/${equipment.qr_token}`;
  const qrDataUrl = await QRCode.toDataURL(traceUrl, {
    width: 240,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' },
  });

  const serviceOrders = db.prepare(`
    SELECT so.*, q.number as quote_number, p.number as protocol_number
    FROM service_orders so
    LEFT JOIN quotes q ON q.id = so.quote_id
    LEFT JOIN entry_protocols p ON p.id = so.protocol_id
    WHERE so.equipment_id = ?
    ORDER BY so.id DESC
  `).all(numId);

  const auditLogs = db.prepare("SELECT * FROM audit_logs WHERE entity_type = 'EQUIPMENT' AND entity_id = ? ORDER BY id DESC LIMIT 30").all(numId);

  return NextResponse.json({ equipment, traceUrl, qrDataUrl, serviceOrders, auditLogs });
}
