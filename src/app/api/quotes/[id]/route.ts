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

  const newStatus = String(body.status ?? existing.status);
  const approvedAt =
    newStatus === 'APROVADO' && !existing.approved_at
      ? new Date().toISOString().slice(0, 10)
      : body.approved_at !== undefined
      ? body.approved_at
        ? String(body.approved_at)
        : null
      : existing.approved_at;
  const finalizedAt =
    newStatus === 'FINALIZADO' && !existing.finalized_at
      ? new Date().toISOString().slice(0, 10)
      : body.finalized_at !== undefined
      ? body.finalized_at
        ? String(body.finalized_at)
        : null
      : existing.finalized_at;
  const oldRevision = Number(existing.revision || 0);
  const newRevision = body.bumpRevision ? oldRevision + 1 : oldRevision;

  // Validar troca de cliente, se informada
  let customerId = Number(existing.customer_id);
  if (body.customer_id !== undefined && body.customer_id !== null && body.customer_id !== '') {
    const candidateId = Number(body.customer_id);
    if (!Number.isInteger(candidateId) || candidateId <= 0) {
      return NextResponse.json({ error: 'Cliente selecionado é inválido.' }, { status: 400 });
    }
    const custExists = db.prepare('SELECT id FROM customers WHERE id = ?').get(candidateId);
    if (!custExists) {
      return NextResponse.json({ error: 'Cliente selecionado não encontrado.' }, { status: 404 });
    }
    customerId = candidateId;
  }

  // Validar itens, se enviados na edição
  interface SanitizedItem {
    service_catalog_id: number | null;
    equipment_id: number | null;
    description: string;
    sector: string;
    execution_location: string;
    calibration_kind: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }

  let sanitizedItems: SanitizedItem[] | null = null;
  let totalValue = Number(existing.total_value || 0);
  const oldTotalValue = totalValue;

  if (Array.isArray(body.items)) {
    const rawItems = body.items as Array<Record<string, unknown>>;
    sanitizedItems = [];
    let computedTotal = 0;

    for (const it of rawItems) {
      const desc = String(it.description || '').trim();
      if (!desc) continue;
      const qtyRaw = Number(it.quantity ?? 1);
      const priceRaw = Number(it.unit_price ?? 0);
      if (!Number.isFinite(qtyRaw) || qtyRaw < 1) {
        return NextResponse.json(
          { error: `Quantidade inválida no item "${desc}". Informe pelo menos 1.` },
          { status: 400 }
        );
      }
      if (!Number.isFinite(priceRaw) || priceRaw < 0) {
        return NextResponse.json(
          { error: `Valor unitário inválido no item "${desc}".` },
          { status: 400 }
        );
      }
      const qty = Math.round(qtyRaw);
      const price = Math.round(priceRaw * 100) / 100;
      const lineTotal = Math.round(qty * price * 100) / 100;
      computedTotal = Math.round((computedTotal + lineTotal) * 100) / 100;

      sanitizedItems.push({
        service_catalog_id: it.service_catalog_id ? Number(it.service_catalog_id) : null,
        equipment_id: it.equipment_id ? Number(it.equipment_id) : null,
        description: desc,
        sector: String(it.sector || 'Calibrações diversas'),
        execution_location: String(it.execution_location || 'Laboratório DANMETRO'),
        calibration_kind: String(it.calibration_kind || 'Rastreável'),
        quantity: qty,
        unit_price: price,
        total_price: lineTotal,
      });
    }

    if (sanitizedItems.length === 0) {
      return NextResponse.json(
        { error: 'A cotação precisa ter pelo menos 1 item com descrição preenchida.' },
        { status: 400 }
      );
    }
    totalValue = computedTotal;
  }

  const nextContactDate =
    body.next_contact_date !== undefined
      ? body.next_contact_date
        ? String(body.next_contact_date)
        : null
      : existing.next_contact_date;
  const contactName =
    body.contact_name !== undefined
      ? String(body.contact_name || '').trim() || null
      : existing.contact_name;
  const contactPhone =
    body.contact_phone !== undefined
      ? String(body.contact_phone || '').trim() || null
      : existing.contact_phone;
  const contactEmail =
    body.contact_email !== undefined
      ? String(body.contact_email || '').trim() || null
      : existing.contact_email;
  const contactDepartment =
    body.contact_department !== undefined
      ? String(body.contact_department || '').trim() || null
      : existing.contact_department;
  const commercialSector =
    body.commercial_sector !== undefined
      ? String(body.commercial_sector || 'Comercial')
      : existing.commercial_sector;
  const sellerName =
    body.seller_name !== undefined
      ? String(body.seller_name || '').trim() || String(existing.seller_name)
      : existing.seller_name;
  const notesValue =
    body.notes !== undefined ? String(body.notes || '').trim() || null : existing.notes;
  const planningSummary =
    body.planning_summary !== undefined
      ? String(body.planning_summary || '').trim() || null
      : existing.planning_summary;

  db.exec('BEGIN');
  try {
    if (sanitizedItems) {
      db.prepare('DELETE FROM quote_items WHERE quote_id = ?').run(numId);
      const insertItem = db.prepare(`
        INSERT INTO quote_items (
          quote_id, item_index, service_catalog_id, equipment_id, description, sector,
          execution_location, calibration_kind, quantity, unit_price, total_price
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      sanitizedItems.forEach((it, idx) => {
        insertItem.run(
          numId,
          idx + 1,
          it.service_catalog_id,
          it.equipment_id,
          it.description,
          it.sector,
          it.execution_location,
          it.calibration_kind,
          it.quantity,
          it.unit_price,
          it.total_price
        );
      });
    }

    db.prepare(`
      UPDATE quotes SET
        customer_id = ?,
        contact_name = ?, contact_phone = ?, contact_email = ?, contact_department = ?,
        commercial_sector = ?,
        revision = ?, status = ?, next_contact_date = ?, approved_at = ?, finalized_at = ?,
        payment_condition = ?, delivery_term = ?, validity_term = ?, transport = ?,
        service_type = ?, seller_name = ?, notes = ?, planning_summary = ?,
        total_value = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      customerId,
      contactName,
      contactPhone,
      contactEmail,
      contactDepartment,
      commercialSector,
      newRevision,
      newStatus,
      nextContactDate,
      approvedAt,
      finalizedAt,
      String(body.payment_condition ?? existing.payment_condition ?? 'Boleto 30 dias'),
      String(body.delivery_term ?? existing.delivery_term ?? '7 dias úteis'),
      String(body.validity_term ?? existing.validity_term ?? '15 dias'),
      String(body.transport ?? existing.transport ?? 'Por conta do cliente'),
      String(body.service_type ?? existing.service_type ?? 'Calibração rastreável'),
      sellerName,
      notesValue,
      planningSummary,
      totalValue,
      numId
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (newStatus !== existing.status && !sanitizedItems && body.contact_name === undefined && body.notes === undefined) {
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
    const changes: string[] = [];
    if (newRevision > oldRevision) changes.push(`Rev. ${oldRevision} → Rev. ${newRevision}`);
    if (sanitizedItems) changes.push(`${sanitizedItems.length} item(ns)`);
    if (Math.abs(totalValue - oldTotalValue) > 0.001) {
      changes.push(`Total R$ ${oldTotalValue.toFixed(2)} → R$ ${totalValue.toFixed(2)}`);
    }
    if (newStatus !== existing.status) changes.push(`Status ${existing.status} → ${newStatus}`);

    logAudit(db, {
      entityType: 'QUOTE',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: auth.user.name,
      fieldChanged: Math.abs(totalValue - oldTotalValue) > 0.001 ? 'total_value' : null,
      oldValue: Math.abs(totalValue - oldTotalValue) > 0.001 ? `R$ ${oldTotalValue.toFixed(2)}` : null,
      newValue: Math.abs(totalValue - oldTotalValue) > 0.001 ? `R$ ${totalValue.toFixed(2)}` : null,
      summary: `Cotação ${existing.number} editada e salva${changes.length ? ` (${changes.join(' • ')})` : ''}.`,
    });
  }

  const quote = db.prepare(`
    SELECT qt.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
           c.cnpj as customer_cnpj, c.address as customer_address, c.city as customer_city, c.state as customer_state,
           c.phone as customer_phone, c.email as customer_email
    FROM quotes qt
    JOIN customers c ON c.id = qt.customer_id
    WHERE qt.id = ?
  `).get(numId);
  const updatedItems = db.prepare(`
    SELECT qi.*, e.tag as equipment_tag, e.name as equipment_name, sc.code as catalog_code, sc.procedure_code
    FROM quote_items qi
    LEFT JOIN equipment e ON e.id = qi.equipment_id
    LEFT JOIN service_catalog sc ON sc.id = qi.service_catalog_id
    WHERE qi.quote_id = ?
    ORDER BY qi.item_index ASC
  `).all(numId);

  return NextResponse.json({ ok: true, quote, items: updatedItems });
}
