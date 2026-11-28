import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const executionOrder = db.prepare(`
    SELECT oe.*,
      qt.number as quote_number, qt.revision as quote_revision, qt.payment_condition as quote_payment_condition,
      c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
      c.cnpj as customer_cnpj, c.ie as customer_ie, c.address as customer_address, c.city as customer_city, c.state as customer_state, c.phone as customer_phone
    FROM execution_orders oe
    JOIN customers c ON c.id = oe.customer_id
    LEFT JOIN quotes qt ON qt.id = oe.quote_id
    WHERE oe.id = ?
  `).get(numId);

  if (!executionOrder) {
    return NextResponse.json({ error: 'Ordem de Execução não encontrada.' }, { status: 404 });
  }

  const auditLogs = db.prepare("SELECT * FROM audit_logs WHERE entity_type = 'EXECUTION_ORDER' AND entity_id = ? ORDER BY id DESC LIMIT 40").all(numId);
  return NextResponse.json({ executionOrder, auditLogs });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:create', 'os:billing']);
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db.prepare('SELECT * FROM execution_orders WHERE id = ?').get(numId) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Ordem de Execução não encontrada.' }, { status: 404 });
  }

  if (body.action === 'save_signature') {
    const now = new Date().toISOString();
    if (body.role === 'tech') {
      db.prepare("UPDATE execution_orders SET tech_signature_data = ?, tech_signed_by = ?, tech_signed_at = ?, updated_at = datetime('now') WHERE id = ?")
        .run(body.signature_data || null, body.signed_by || auth.user.name, now, numId);
    } else {
      db.prepare("UPDATE execution_orders SET client_signature_data = ?, client_signed_by = ?, client_signed_at = ?, updated_at = datetime('now') WHERE id = ?")
        .run(body.signature_data || null, body.signed_by || 'Cliente', now, numId);
    }
    logAudit(db, {
      entityType: 'EXECUTION_ORDER',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'SIGNED',
      actorName: auth.user.name,
      summary: `Assinatura (${body.role === 'tech' ? 'Técnico' : 'Cliente'}) registrada na Ordem de Execução ${existing.number}.`,
    });
    return NextResponse.json({ ok: true });
  }

  db.prepare(`
    UPDATE execution_orders SET
      contact_name = ?, contact_phone = ?, service_address = ?, delivery_term = ?,
      planning_summary = ?, items_json = ?, technical_notes = ?, execution_date = ?,
      billing_date = ?, billing_responsible = ?, boleto_date = ?, boleto_responsible = ?,
      satisfaction_date = ?, satisfaction_responsible = ?, invoice_number = ?,
      mobilization_fee = ?, daily_rate_fee = ?, discount_value = ?, total_value = ?,
      payment_date = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    body.contact_name !== undefined ? body.contact_name : existing.contact_name,
    body.contact_phone !== undefined ? body.contact_phone : existing.contact_phone,
    body.service_address !== undefined ? body.service_address : existing.service_address,
    body.delivery_term !== undefined ? body.delivery_term : existing.delivery_term,
    body.planning_summary !== undefined ? body.planning_summary : existing.planning_summary,
    body.items !== undefined ? JSON.stringify(body.items) : existing.items_json,
    body.technical_notes !== undefined ? body.technical_notes : existing.technical_notes,
    body.execution_date !== undefined ? body.execution_date : existing.execution_date,
    body.billing_date !== undefined ? body.billing_date : existing.billing_date,
    body.billing_responsible !== undefined ? body.billing_responsible : existing.billing_responsible,
    body.boleto_date !== undefined ? body.boleto_date : existing.boleto_date,
    body.boleto_responsible !== undefined ? body.boleto_responsible : existing.boleto_responsible,
    body.satisfaction_date !== undefined ? body.satisfaction_date : existing.satisfaction_date,
    body.satisfaction_responsible !== undefined ? body.satisfaction_responsible : existing.satisfaction_responsible,
    body.invoice_number !== undefined ? body.invoice_number : existing.invoice_number,
    body.mobilization_fee !== undefined ? Number(body.mobilization_fee) : existing.mobilization_fee,
    body.daily_rate_fee !== undefined ? Number(body.daily_rate_fee) : existing.daily_rate_fee,
    body.discount_value !== undefined ? Number(body.discount_value) : existing.discount_value,
    body.total_value !== undefined ? Number(body.total_value) : existing.total_value,
    body.payment_date !== undefined ? body.payment_date : existing.payment_date,
    body.status ?? existing.status,
    numId
  );

  logAudit(db, {
    entityType: 'EXECUTION_ORDER',
    entityId: numId,
    entityCode: String(existing.number),
    action: body.status && body.status !== existing.status ? 'STATUS_CHANGED' : 'UPDATED',
    actorName: auth.user.name,
    fieldChanged: body.status && body.status !== existing.status ? 'status' : null,
    oldValue: body.status && body.status !== existing.status ? String(existing.status) : null,
    newValue: body.status && body.status !== existing.status ? String(body.status) : null,
    summary: `Ordem de Execução ${existing.number} atualizada.`,
  });

  return NextResponse.json({ ok: true });
}
