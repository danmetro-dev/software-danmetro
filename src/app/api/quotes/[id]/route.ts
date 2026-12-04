import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'quotes:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const quote = db.prepare(`
    SELECT qt.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
           c.cnpj as customer_cnpj, c.address as customer_address, c.city as customer_city, c.state as customer_state,
           c.phone as customer_phone, c.email as customer_email
    FROM quotes qt
    JOIN customers c ON c.id = qt.customer_id
    WHERE qt.id = ?
  `).get(numId);

  if (!quote) {
    return NextResponse.json({ error: 'Cotação não encontrada.' }, { status: 404 });
  }

  const items = db.prepare(`
    SELECT qi.*, e.tag as equipment_tag, e.name as equipment_name, sc.code as catalog_code, sc.procedure_code
    FROM quote_items qi
    LEFT JOIN equipment e ON e.id = qi.equipment_id
    LEFT JOIN service_catalog sc ON sc.id = qi.service_catalog_id
    WHERE qi.quote_id = ?
    ORDER BY qi.item_index ASC
  `).all(numId);

  const linkedOrders = db.prepare(`
    SELECT so.*, e.name as equipment_name, e.tag as equipment_tag
    FROM service_orders so
    LEFT JOIN equipment e ON e.id = so.equipment_id
    WHERE so.quote_id = ?
    ORDER BY so.id ASC
  `).all(numId);

  const auditLogs = db.prepare("SELECT * FROM audit_logs WHERE entity_type = 'QUOTE' AND entity_id = ? ORDER BY id DESC LIMIT 40").all(numId);

  return NextResponse.json({ quote, items, linkedOrders, auditLogs });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, 'quotes:write');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db.prepare('SELECT * FROM quotes WHERE id = ?').get(numId) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Cotação não encontrada.' }, { status: 404 });
  }

  // ISO/IEC 17025:2017 §7.1 — Análise Crítica de Pedidos, Propostas e Contratos
  if (body.action === 'save_critical_review') {
    const done = body.critical_review_done ? 1 : 0;
    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE quotes SET
        critical_review_done = ?,
        critical_review_by = ?,
        critical_review_at = ?,
        capability_confirmed = ?,
        method_defined = ?,
        decision_rule = ?,
        calibration_interval_agreed = ?,
        calibration_interval_months = ?,
        outsourcing_informed = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      done,
      done ? auth.user.name : existing.critical_review_by,
      done ? nowIso : existing.critical_review_at,
      body.capability_confirmed ? 1 : 0,
      body.method_defined ? 1 : 0,
      body.decision_rule || existing.decision_rule || 'NAO_APLICAVEL',
      body.calibration_interval_agreed ? 1 : 0,
      body.calibration_interval_agreed && body.calibration_interval_months
        ? Number(body.calibration_interval_months)
        : null,
      body.outsourcing_informed ? 1 : 0,
      numId
    );

    logAudit(db, {
      entityType: 'QUOTE',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Análise Crítica (§7.1) da ${existing.number} salva — Regra de decisão: ${body.decision_rule || 'NAO_APLICAVEL'}, Validade acordada: ${
        body.calibration_interval_agreed ? `Sim (${body.calibration_interval_months || 12} meses)` : 'Não'
      }.`,
    });
    const quote = db.prepare('SELECT * FROM quotes WHERE id = ?').get(numId);
    return NextResponse.json({ ok: true, quote });
  }

  // ISO/IEC 17025:2017 §7.1.8 — Registro de diálogos significativos com o cliente
  if (body.action === 'add_dialog') {
    const text = String(body.message || '').trim();
    if (!text) return NextResponse.json({ error: 'Informe o resumo do diálogo.' }, { status: 400 });
    let list: Array<Record<string, unknown>> = [];
    try {
      list = JSON.parse(String(existing.client_dialog_json || '[]'));
    } catch {
      list = [];
    }
    list.unshift({
      at: new Date().toISOString(),
      by: auth.user.name,
      channel: body.channel || 'E-mail / WhatsApp',
      client_contact: body.client_contact || existing.contact_name || 'Cliente',
      message: text,
    });
    db.prepare("UPDATE quotes SET client_dialog_json = ?, updated_at = datetime('now') WHERE id = ?").run(
      JSON.stringify(list),
      numId
    );
    logAudit(db, {
      entityType: 'QUOTE',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Diálogo com cliente (§7.1.8) registrado na ${existing.number}: ${text.slice(0, 120)}`,
    });
    const quote = db.prepare('SELECT * FROM quotes WHERE id = ?').get(numId);
    return NextResponse.json({ ok: true, quote });
  }

  // ISO/IEC 17025:2017 §7.1.6 — Emenda de contrato após início dos trabalhos
  if (body.action === 'add_amendment') {
    const desc = String(body.description || '').trim();
    if (!desc) return NextResponse.json({ error: 'Descreva a emenda contratual.' }, { status: 400 });
    let list: Array<Record<string, unknown>> = [];
    try {
      list = JSON.parse(String(existing.contract_amendments_json || '[]'));
    } catch {
      list = [];
    }
    const nextRev = Number(existing.revision || 0) + 1;
    list.unshift({
      revision: nextRev,
      at: new Date().toISOString(),
      by: auth.user.name,
      notified_team: Boolean(body.notified_team ?? true),
      description: desc,
    });
    db.prepare(
      "UPDATE quotes SET revision = ?, contract_amendments_json = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(nextRev, JSON.stringify(list), numId);
    logAudit(db, {
      entityType: 'QUOTE',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'AMENDED',
      actorName: auth.user.name,
      fieldChanged: 'revision',
      oldValue: `Rev. ${existing.revision || 0}`,
      newValue: `Rev. ${nextRev}`,
      summary: `Emenda contratual (§7.1.6) registrada na ${existing.number} (Rev. ${nextRev}): ${desc.slice(0, 140)}`,
    });
    const quote = db.prepare('SELECT * FROM quotes WHERE id = ?').get(numId);
    return NextResponse.json({ ok: true, quote });
  }

  const newStatus = body.status ?? existing.status;
  const approvedAt = newStatus === 'APROVADO' && !existing.approved_at ? new Date().toISOString().slice(0, 10) : (body.approved_at ?? existing.approved_at);
  const finalizedAt = newStatus === 'FINALIZADO' && !existing.finalized_at ? new Date().toISOString().slice(0, 10) : (body.finalized_at ?? existing.finalized_at);
  const newRevision = body.bumpRevision ? Number(existing.revision || 0) + 1 : Number(existing.revision || 0);

  let totalValue = Number(existing.total_value || 0);
  if (Array.isArray(body.items)) {
    db.prepare('DELETE FROM quote_items WHERE quote_id = ?').run(numId);
    const insertItem = db.prepare(`
      INSERT INTO quote_items (
        quote_id, item_index, service_catalog_id, equipment_id, description, sector,
        execution_location, calibration_kind, quantity, unit_price, total_price
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    totalValue = 0;
    body.items.forEach((it: Record<string, unknown>, idx: number) => {
      const qty = Number(it.quantity || 1);
      const price = Number(it.unit_price || 0);
      totalValue += qty * price;
      insertItem.run(
        numId,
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
  }

  db.prepare(`
    UPDATE quotes SET
      revision = ?, status = ?, next_contact_date = ?, approved_at = ?, finalized_at = ?,
      payment_condition = ?, delivery_term = ?, validity_term = ?, transport = ?,
      service_type = ?, seller_name = ?, notes = ?, total_value = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    newRevision,
    newStatus,
    body.next_contact_date !== undefined ? body.next_contact_date : existing.next_contact_date,
    approvedAt,
    finalizedAt,
    body.payment_condition ?? existing.payment_condition,
    body.delivery_term ?? existing.delivery_term,
    body.validity_term ?? existing.validity_term,
    body.transport ?? existing.transport,
    body.service_type ?? existing.service_type,
    body.seller_name ?? existing.seller_name,
    body.notes !== undefined ? body.notes : existing.notes,
    totalValue,
    numId
  );

  if (newStatus !== existing.status) {
    logAudit(db, {
      entityType: 'QUOTE',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'STATUS_CHANGED',
      actorName: auth.user.name,
      fieldChanged: 'status',
      oldValue: String(existing.status),
      newValue: String(newStatus),
      summary: `Cotação ${existing.number} movida de ${existing.status} para ${newStatus}.`,
    });
  } else {
    logAudit(db, {
      entityType: 'QUOTE',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Cotação ${existing.number} (Rev. ${newRevision}) atualizada.`,
    });
  }

  const quote = db.prepare('SELECT * FROM quotes WHERE id = ?').get(numId);
  return NextResponse.json({ quote });
}
