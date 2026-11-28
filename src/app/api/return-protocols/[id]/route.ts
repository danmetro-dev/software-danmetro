import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'protocols:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const protocol = db.prepare(`
    SELECT rp.*,
      c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
      c.cnpj as customer_cnpj, c.address as customer_address, c.city as customer_city, c.state as customer_state, c.phone as customer_phone,
      ep.number as entry_protocol_number, ep.entry_date as entry_date, ep.due_date as entry_due_date,
      ep.finalized_at as entry_finalized_at, ep.receipt_method as entry_receipt_method,
      ep.receipt_doc_type as entry_receipt_doc_type, ep.nfe_entry_number as entry_nfe,
      ep.packaging_description as entry_packaging, ep.notes as entry_notes
    FROM return_protocols rp
    JOIN customers c ON c.id = rp.customer_id
    LEFT JOIN entry_protocols ep ON ep.id = rp.entry_protocol_id
    WHERE rp.id = ?
  `).get(numId) as Record<string, string | number | null> | undefined;

  if (!protocol) {
    return NextResponse.json({ error: 'Protocolo de devolução não encontrado.' }, { status: 404 });
  }

  let osIds: number[] = [];
  try {
    osIds = JSON.parse(String(protocol.service_order_ids_json || '[]'));
  } catch {
    osIds = [];
  }

  let linkedOrders: Array<Record<string, unknown>> = [];
  if (osIds.length > 0) {
    const placeholders = osIds.map(() => '?').join(',');
    linkedOrders = db.prepare(`
      SELECT so.id, so.number, so.status, so.opened_at, so.certificate_number,
             e.name as equipment_name, e.tag as equipment_tag, e.serial_number as equipment_serial
      FROM service_orders so
      LEFT JOIN equipment e ON e.id = so.equipment_id
      WHERE so.id IN (${placeholders})
    `).all(...osIds) as Array<Record<string, unknown>>;
  } else if (protocol.entry_protocol_id) {
    linkedOrders = db.prepare(`
      SELECT so.id, so.number, so.status, so.opened_at, so.certificate_number,
             e.name as equipment_name, e.tag as equipment_tag, e.serial_number as equipment_serial
      FROM service_orders so
      LEFT JOIN equipment e ON e.id = so.equipment_id
      WHERE so.protocol_id = ?
    `).all(Number(protocol.entry_protocol_id)) as Array<Record<string, unknown>>;
  }

  const auditLogs = db.prepare("SELECT * FROM audit_logs WHERE entity_type = 'RETURN_PROTOCOL' AND entity_id = ? ORDER BY id DESC LIMIT 30").all(numId);

  return NextResponse.json({ protocol, linkedOrders, auditLogs });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, 'protocols:write');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db.prepare('SELECT * FROM return_protocols WHERE id = ?').get(numId) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Protocolo de devolução não encontrado.' }, { status: 404 });
  }

  if (body.action === 'save_signature') {
    const today = new Date().toISOString().slice(0, 10);
    db.prepare(`
      UPDATE return_protocols SET
        receiver_signature_data = ?, receiver_name = ?, receiver_cpf = ?,
        received_at_client_date = COALESCE(?, ?), status = 'DEVOLVIDO', updated_at = datetime('now')
      WHERE id = ?
    `).run(
      body.signature_data || null,
      body.receiver_name || existing.receiver_name || 'Responsável',
      body.receiver_cpf || existing.receiver_cpf || null,
      body.received_at_client_date || null,
      today,
      numId
    );

    if (existing.entry_protocol_id) {
      db.prepare("UPDATE entry_protocols SET status = 'FINALIZADO', finalized_at = COALESCE(finalized_at, ?) WHERE id = ?")
        .run(today, Number(existing.entry_protocol_id));
    }

    logAudit(db, {
      entityType: 'RETURN_PROTOCOL',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'SIGNED',
      actorName: auth.user.name,
      summary: `Devolução ${existing.number} assinada por ${body.receiver_name || 'Cliente'} (CPF: ${body.receiver_cpf || 'N/I'}).`,
    });
    return NextResponse.json({ ok: true });
  }

  db.prepare(`
    UPDATE return_protocols SET
      delivery_method = ?, delivery_doc_type = ?, delivery_doc_number = ?,
      carrier_name = ?, tracking_code = ?, packaging_description = ?,
      items_summary = ?, notes = ?, return_date = ?, received_at_client_date = ?,
      receiver_name = ?, receiver_cpf = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    body.delivery_method ?? existing.delivery_method,
    body.delivery_doc_type ?? existing.delivery_doc_type,
    body.delivery_doc_number !== undefined ? body.delivery_doc_number : existing.delivery_doc_number,
    body.carrier_name !== undefined ? body.carrier_name : existing.carrier_name,
    body.tracking_code !== undefined ? body.tracking_code : existing.tracking_code,
    body.packaging_description !== undefined ? body.packaging_description : existing.packaging_description,
    body.items_summary !== undefined ? body.items_summary : existing.items_summary,
    body.notes !== undefined ? body.notes : existing.notes,
    body.return_date ?? existing.return_date,
    body.received_at_client_date !== undefined ? body.received_at_client_date : existing.received_at_client_date,
    body.receiver_name !== undefined ? body.receiver_name : existing.receiver_name,
    body.receiver_cpf !== undefined ? body.receiver_cpf : existing.receiver_cpf,
    body.status ?? existing.status,
    numId
  );

  logAudit(db, {
    entityType: 'RETURN_PROTOCOL',
    entityId: numId,
    entityCode: String(existing.number),
    action: 'UPDATED',
    actorName: auth.user.name,
    summary: `Protocolo de Devolução ${existing.number} atualizado.`,
  });

  return NextResponse.json({ ok: true });
}
