import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'customers:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(numId);
  if (!customer) {
    return NextResponse.json({ error: 'Cliente não encontrado.' }, { status: 404 });
  }

  const contacts = db.prepare('SELECT * FROM customer_contacts WHERE customer_id = ? ORDER BY is_primary DESC, id ASC').all(numId);
  const equipment = db.prepare('SELECT * FROM equipment WHERE customer_id = ? ORDER BY id DESC').all(numId);
  const serviceOrders = db.prepare(`
    SELECT so.*, e.name as equipment_name, e.tag as equipment_tag
    FROM service_orders so
    LEFT JOIN equipment e ON e.id = so.equipment_id
    WHERE so.customer_id = ?
    ORDER BY so.id DESC
  `).all(numId);
  const quotes = db.prepare('SELECT * FROM quotes WHERE customer_id = ? ORDER BY id DESC').all(numId);
  const protocols = db.prepare('SELECT * FROM entry_protocols WHERE customer_id = ? ORDER BY id DESC').all(numId);
  const auditLogs = db.prepare("SELECT * FROM audit_logs WHERE entity_type = 'CUSTOMER' AND entity_id = ? ORDER BY id DESC LIMIT 30").all(numId);

  return NextResponse.json({ customer, contacts, equipment, serviceOrders, quotes, protocols, auditLogs });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, 'customers:write');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(numId) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Cliente não encontrado.' }, { status: 404 });
  }

  db.prepare(`
    UPDATE customers SET
      legal_name = ?, trade_name = ?, cnpj = ?, ie = ?, category = ?,
      phone = ?, email = ?, address = ?, city = ?, state = ?,
      seller_name = ?, status = ?, notes = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    body.legal_name ?? existing.legal_name,
    body.trade_name ?? existing.trade_name,
    body.cnpj ?? existing.cnpj,
    body.ie ?? existing.ie,
    body.category ?? existing.category,
    body.phone ?? existing.phone,
    body.email ?? existing.email,
    body.address ?? existing.address,
    body.city ?? existing.city,
    body.state ?? existing.state,
    body.seller_name ?? existing.seller_name,
    body.status ?? existing.status,
    body.notes ?? existing.notes,
    numId
  );

  logAudit(db, {
    entityType: 'CUSTOMER',
    entityId: numId,
    entityCode: `${existing.code} - ${body.trade_name || existing.trade_name || existing.legal_name}`,
    action: body.status && body.status !== existing.status ? 'STATUS_CHANGED' : 'UPDATED',
    actorName: auth.user.name,
    fieldChanged: body.status && body.status !== existing.status ? 'status' : null,
    oldValue: body.status && body.status !== existing.status ? String(existing.status) : null,
    newValue: body.status && body.status !== existing.status ? String(body.status) : null,
    summary: `Cadastro do cliente ${existing.code} atualizado.`,
  });

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(numId);
  return NextResponse.json({ customer });
}
