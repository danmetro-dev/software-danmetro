import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextSequentialNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, 'quotes:convert');
  if (error) return error;

  const { id } = await ctx.params;
  const quoteId = Number(id);
  const db = getDb();
  const body = await req.json().catch(() => ({}));

  const quote = db.prepare('SELECT * FROM quotes WHERE id = ?').get(quoteId) as Record<string, unknown> | undefined;
  if (!quote) {
    return NextResponse.json({ error: 'Cotação não encontrada.' }, { status: 404 });
  }

  const items = db.prepare('SELECT * FROM quote_items WHERE quote_id = ? ORDER BY item_index ASC').all(quoteId) as Array<Record<string, unknown>>;
  if (items.length === 0) {
    return NextResponse.json({ error: 'Cotação não possui itens para converter em O.S.' }, { status: 400 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const dueDateObj = new Date();
  dueDateObj.setDate(dueDateObj.getDate() + 7);
  const defaultDueDate = body.due_date || dueDateObj.toISOString().slice(0, 10);

  const createdOrders: Array<{ id: number; number: string }> = [];
  const insertOS = db.prepare(`
    INSERT INTO service_orders (
      number, customer_id, equipment_id, quote_id, quote_item_index,
      status, service_type, sector, execution_location, technician_name, seller_name,
      summary, problem_description, needs_billing, estimated_value, opened_at, due_date
    ) VALUES (?, ?, ?, ?, ?, 'ABT', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);

  for (const item of items) {
    const osNumber = nextSequentialNumber(db, 'service_orders', 'OS');
    const info = insertOS.run(
      osNumber,
      Number(quote.customer_id),
      item.equipment_id ? Number(item.equipment_id) : null,
      quoteId,
      Number(item.item_index),
      String(quote.service_type || 'Calibração rastreável'),
      String(item.sector || 'Calibrações diversas'),
      String(item.execution_location || 'Laboratório DANMETRO'),
      String(body.technician_name || 'Não atribuído'),
      String(quote.seller_name || auth.user.name),
      `${item.description} (Qtd: ${item.quantity})`,
      `Aberta automaticamente via Cotação ${quote.number} — Item ${item.item_index}.`,
      Number(item.total_price || 0),
      today,
      defaultDueDate
    );
    const osId = Number(info.lastInsertRowid);
    createdOrders.push({ id: osId, number: osNumber });

    logAudit(db, {
      entityType: 'OS',
      entityId: osId,
      entityCode: osNumber,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `O.S. ${osNumber} gerada automaticamente a partir da Cotação ${quote.number} (Item ${item.item_index}).`,
      metadata: { quoteId, quoteNumber: quote.number, itemIndex: item.item_index },
    });
  }

  db.prepare(`
    UPDATE quotes SET status = 'OS_EMITIDA', approved_at = COALESCE(approved_at, ?), updated_at = datetime('now')
    WHERE id = ?
  `).run(today, quoteId);

  logAudit(db, {
    entityType: 'QUOTE',
    entityId: quoteId,
    entityCode: String(quote.number),
    action: 'CONVERTED',
    actorName: auth.user.name,
    fieldChanged: 'status',
    oldValue: String(quote.status),
    newValue: 'OS_EMITIDA',
    summary: `Cotação ${quote.number} convertida em ${createdOrders.length} O.S.: ${createdOrders.map((o) => o.number).join(', ')}.`,
  });

  return NextResponse.json({ createdOrders }, { status: 201 });
}
