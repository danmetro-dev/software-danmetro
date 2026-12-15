import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getDb, logAudit } from '@/lib/db';
import { getOsStatusConfig } from '@/lib/constants';
import { requireAuth } from '@/lib/auth-server';
import { BILLING_OS_STATUSES, hasPermission } from '@/lib/rbac';
import {
  validateStandardForUse,
  computeAgreedValidUntil,
  buildDeviationDisclaimer,
  validatePersonnelAuthorization,
  findActiveProcedureForContext,
} from '@/lib/iso17025';

export const runtime = 'nodejs';

const BILLING_ALLOWED_KEYS = new Set([
  'needs_billing',
  'estimated_value',
  'observations',
  'status',
  'actorName',
]);

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const order = db.prepare(`
    SELECT so.*,
      c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
      c.cnpj as customer_cnpj, c.phone as customer_phone, c.email as customer_email,
      c.address as customer_address, c.city as customer_city, c.state as customer_state,
      e.name as equipment_name, e.tag as equipment_tag, e.serial_number as equipment_serial,
      e.patrimony as equipment_patrimony, e.model as equipment_model, e.manufacturer as equipment_manufacturer,
      e.location as equipment_location, e.range_min as equipment_range_min, e.range_max as equipment_range_max,
      e.unit as equipment_unit, e.calibration_points as equipment_points, e.acceptance_criteria as equipment_criteria,
      e.periodicity_days as equipment_periodicity, e.last_calibration_date as equipment_last_cal,
      e.next_calibration_date as equipment_next_cal, e.qr_token as equipment_qr,
      e.reading_type as equipment_reading_type, e.resolution as equipment_resolution,
      e.division_d as equipment_division_d, e.verification_e as equipment_verification_e,
      e.accuracy_class as equipment_accuracy_class, e.decision_rule as equipment_decision_rule,
      e.calibration_interval_agreed as equipment_interval_agreed,
      e.calibration_interval_months as equipment_interval_months,
      qt.number as quote_number, qt.status as quote_status, qt.total_value as quote_total,
      pr.number as protocol_number, pr.nfe_entry_number as protocol_nfe, pr.entry_date as protocol_entry_date,
      pr.receipt_condition as protocol_receipt_condition, pr.receipt_deviations as protocol_receipt_deviations,
      pr.certificate_disclaimer as protocol_disclaimer,
      tk.number as ticket_number, tk.title as ticket_title
    FROM service_orders so
    JOIN customers c ON c.id = so.customer_id
    LEFT JOIN equipment e ON e.id = so.equipment_id
    LEFT JOIN quotes qt ON qt.id = so.quote_id
    LEFT JOIN entry_protocols pr ON pr.id = so.protocol_id
    LEFT JOIN tickets tk ON tk.id = so.ticket_id
    WHERE so.id = ?
  `).get(numId) as Record<string, unknown> | undefined;

  if (!order) {
    return NextResponse.json({ error: 'Ordem de Serviço não encontrada.' }, { status: 404 });
  }

  const parts = db.prepare('SELECT * FROM service_order_parts WHERE service_order_id = ? ORDER BY id ASC').all(numId);
  const checklists = db.prepare('SELECT * FROM service_order_checklists WHERE service_order_id = ? ORDER BY id ASC').all(numId);
  const standardsUsed = db.prepare(`
    SELECT sr.*, sos.used_at
    FROM service_order_standards sos
    JOIN standard_resources sr ON sr.id = sos.standard_id
    WHERE sos.service_order_id = ?
    ORDER BY sr.tag ASC
  `).all(numId);

  const auditLogs = db.prepare(`
    SELECT * FROM audit_logs
    WHERE entity_type = 'OS' AND entity_id = ?
    ORDER BY id DESC LIMIT 60
  `).all(numId);

  const equipmentRanges = order.equipment_id
    ? db
        .prepare('SELECT * FROM equipment_ranges WHERE equipment_id = ? ORDER BY id ASC')
        .all(Number(order.equipment_id))
    : [];
  const equipmentAccessories = order.equipment_id
    ? db
        .prepare('SELECT * FROM equipment_accessories WHERE equipment_id = ? ORDER BY id ASC')
        .all(Number(order.equipment_id))
    : [];
  const attachments = db
    .prepare("SELECT * FROM attachments WHERE entity_type = 'OS' AND entity_id = ? ORDER BY id DESC")
    .all(numId);

  let qrDataUrl: string | null = null;
  let traceUrl: string | null = null;
  if (order.equipment_qr) {
    traceUrl = `${req.nextUrl.origin}/rastreio/${order.equipment_qr}`;
    qrDataUrl = await QRCode.toDataURL(traceUrl, { width: 180, margin: 1 });
  }

  // ISO/IEC 17025:2017 §6.2.6 — Verifica competência/autorização ativa do técnico atribuído
  const techName = String(order.technician_name || '').trim();
  const technicianAuthorization =
    techName && techName !== 'Não atribuído'
      ? validatePersonnelAuthorization(db, {
          userName: techName,
          sector: String(order.sector || ''),
          capability: 'execute',
        })
      : null;

  // ISO/IEC 17025:2017 §8.3.2 d — Procedimento controlado vigente no ponto de uso
  const activeProcedure = findActiveProcedureForContext(db, {
    sector: String(order.sector || ''),
    summary: String(order.summary || ''),
  });

  return NextResponse.json({
    order,
    parts,
    checklists,
    standardsUsed,
    equipmentRanges,
    equipmentAccessories,
    attachments,
    auditLogs,
    qrDataUrl,
    traceUrl,
    technicianAuthorization,
    activeProcedure,
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:billing']);
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db.prepare('SELECT * FROM service_orders WHERE id = ?').get(numId) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Ordem de Serviço não encontrada.' }, { status: 404 });
  }

  const canEdit = hasPermission(auth.user.role, 'os:edit');
  if (!canEdit) {
    if (body.action) {
      return NextResponse.json(
        { error: 'Perfil Financeiro só pode alterar dados de faturamento da O.S.' },
        { status: 403 }
      );
    }
    const keys = Object.keys(body || {});
    const hasDisallowedKey = keys.some((k) => !BILLING_ALLOWED_KEYS.has(k));
    if (hasDisallowedKey) {
      return NextResponse.json(
        { error: 'Perfil Financeiro só pode alterar dados de faturamento da O.S.' },
        { status: 403 }
      );
    }
    if (
      body.status !== undefined &&
      body.status !== existing.status &&
      !(BILLING_OS_STATUSES as readonly string[]).includes(String(body.status))
    ) {
      return NextResponse.json(
        { error: 'Perfil Financeiro só pode alterar o status da O.S. para etapas de faturamento (AFT, FAT, APG ou FIN).' },
        { status: 403 }
      );
    }
  }

  const actor = auth.user.name;

  // Special actions: add/remove part, add/remove standard, save checklist, save signature
  if (body.action === 'add_part') {
    const qty = Number(body.quantity || 1);
    const price = Number(body.unit_price || 0);
    db.prepare(`
      INSERT INTO service_order_parts (service_order_id, code, description, quantity, unit_price, total_price)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(numId, body.code || null, String(body.description || 'Peça'), qty, price, qty * price);

    logAudit(db, {
      entityType: 'OS',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: actor,
      summary: `Peça adicionada à ${existing.number}: ${body.description} (${qty}x).`,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'delete_part' && body.part_id) {
    db.prepare('DELETE FROM service_order_parts WHERE id = ? AND service_order_id = ?').run(Number(body.part_id), numId);
    logAudit(db, {
      entityType: 'OS',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: actor,
      summary: `Peça removida da ${existing.number}.`,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'link_standard' && body.standard_id) {
    // ISO/IEC 17025:2017 §6.4.6 & §6.4.9 — Trava automática para padrões vencidos ou fora de serviço
    const check = validateStandardForUse(db, Number(body.standard_id));
    if (!check.usable || !check.standard) {
      return NextResponse.json({ error: check.reason, code: check.code }, { status: 422 });
    }
    const std = check.standard;
    db.prepare('INSERT OR IGNORE INTO service_order_standards (service_order_id, standard_id) VALUES (?, ?)').run(
      numId,
      Number(body.standard_id)
    );
    logAudit(db, {
      entityType: 'OS',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'STANDARD_USED',
      actorName: actor,
      summary: `Padrão ${std.tag} (${std.name}, Cert. ${std.certificate_number || 'N/A'}) vinculado para rastreabilidade metrológica.`,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'unlink_standard' && body.standard_id) {
    db.prepare('DELETE FROM service_order_standards WHERE service_order_id = ? AND standard_id = ?').run(numId, Number(body.standard_id));
    logAudit(db, {
      entityType: 'OS',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: actor,
      summary: `Vínculo de padrão removido da ${existing.number}.`,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'save_checklists' && Array.isArray(body.checklists)) {
    const upsert = db.prepare(`
      INSERT INTO service_order_checklists (service_order_id, question_key, question_label, answer, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(service_order_id, question_key) DO UPDATE SET answer = excluded.answer, updated_at = datetime('now')
    `);
    for (const c of body.checklists) {
      upsert.run(numId, String(c.question_key), String(c.question_label), String(c.answer || ''));
    }
    logAudit(db, {
      entityType: 'OS',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: actor,
      summary: `Checklist / Meus Campos da ${existing.number} atualizado.`,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'save_signature') {
    const now = new Date().toISOString();
    if (body.role === 'tech') {
      db.prepare('UPDATE service_orders SET tech_signature_data = ?, tech_signed_by = ?, tech_signed_at = ?, updated_at = datetime(\'now\') WHERE id = ?')
        .run(body.signature_data || null, body.signed_by || actor, now, numId);
      logAudit(db, {
        entityType: 'OS',
        entityId: numId,
        entityCode: String(existing.number),
        action: 'SIGNED',
        actorName: actor,
        summary: `Assinatura digital do Técnico registrada na ${existing.number} por ${body.signed_by || actor}.`,
      });
    } else if (body.role === 'client') {
      db.prepare('UPDATE service_orders SET client_signature_data = ?, client_signed_by = ?, client_signed_at = ?, updated_at = datetime(\'now\') WHERE id = ?')
        .run(body.signature_data || null, body.signed_by || 'Responsável do Cliente', now, numId);
      logAudit(db, {
        entityType: 'OS',
        entityId: numId,
        entityCode: String(existing.number),
        action: 'SIGNED',
        actorName: actor,
        summary: `Assinatura digital do Cliente registrada na ${existing.number} por ${body.signed_by || 'Responsável do Cliente'}.`,
      });
    }
    return NextResponse.json({ ok: true });
  }

  // Standard field update
  const newStatus = body.status ?? existing.status;
  const today = new Date().toISOString().slice(0, 10);
  let completedAt = body.completed_at !== undefined ? body.completed_at : existing.completed_at;
  let finalizedAt = body.finalized_at !== undefined ? body.finalized_at : existing.finalized_at;

  if (['DIG', 'DEV', 'AFT', 'FAT', 'FIN'].includes(newStatus) && !completedAt) {
    completedAt = today;
  }
  if (newStatus === 'FIN' && !finalizedAt) {
    finalizedAt = today;
    // ISO/IEC 17025:2017 §7.8.4.3 — Atualiza last_calibration_date sempre, mas só grava
    // next_calibration_date se houver acordo formal de intervalo com o cliente!
    if (existing.equipment_id) {
      const eq = db
        .prepare(
          'SELECT periodicity_days, calibration_interval_agreed, calibration_interval_months FROM equipment WHERE id = ?'
        )
        .get(Number(existing.equipment_id)) as
        | { periodicity_days?: number; calibration_interval_agreed?: number; calibration_interval_months?: number | null }
        | undefined;

      const osAgreed =
        body.calibration_interval_agreed !== undefined
          ? Number(body.calibration_interval_agreed ? 1 : 0)
          : Number(existing.calibration_interval_agreed || 0);
      const agreed = osAgreed === 1 || Number(eq?.calibration_interval_agreed || 0) === 1;
      const months =
        body.calibration_interval_months !== undefined
          ? Number(body.calibration_interval_months || 0) || null
          : existing.calibration_interval_months
          ? Number(existing.calibration_interval_months)
          : eq?.calibration_interval_months || null;

      const nextDate = agreed
        ? computeAgreedValidUntil(today, true, months, eq?.periodicity_days || 365)
        : null;

      db.prepare(
        "UPDATE equipment SET last_calibration_date = ?, next_calibration_date = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(today, nextDate, Number(existing.equipment_id));
    }
  }

  const receiptCondition = String(body.receipt_condition ?? existing.receipt_condition ?? 'CONFORME');
  const receiptDeviations =
    body.receipt_deviations !== undefined ? body.receipt_deviations : existing.receipt_deviations;
  const clientDecision =
    body.client_decision !== undefined ? body.client_decision : existing.client_decision;
  const computedDisclaimer = buildDeviationDisclaimer(
    receiptCondition,
    receiptDeviations as string | null,
    clientDecision as string | null,
    body.certificate_disclaimer !== undefined
      ? body.certificate_disclaimer
      : (existing.certificate_disclaimer as string | null)
  );

  db.prepare(`
    UPDATE service_orders SET
      status = ?, service_type = ?, sector = ?, execution_location = ?,
      technician_name = ?, seller_name = ?, return_responsible = ?,
      summary = ?, problem_description = ?, service_performed = ?, root_cause = ?, observations = ?,
      needs_billing = ?, estimated_value = ?, due_date = ?, scheduled_date = ?,
      completed_at = ?, finalized_at = ?, check_in_time = ?, check_out_time = ?,
      travel_time = ?, km_driven = ?, certificate_number = ?, protocol_id = ?,
      decision_rule = ?, calibration_interval_agreed = ?, calibration_interval_months = ?,
      receipt_condition = ?, receipt_deviations = ?, client_consulted_at = ?,
      client_decision = ?, certificate_disclaimer = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    newStatus,
    body.service_type ?? existing.service_type,
    body.sector ?? existing.sector,
    body.execution_location ?? existing.execution_location,
    body.technician_name ?? existing.technician_name,
    body.seller_name ?? existing.seller_name,
    body.return_responsible !== undefined ? body.return_responsible : existing.return_responsible,
    body.summary !== undefined ? body.summary : existing.summary,
    body.problem_description !== undefined ? body.problem_description : existing.problem_description,
    body.service_performed !== undefined ? body.service_performed : existing.service_performed,
    body.root_cause !== undefined ? body.root_cause : existing.root_cause,
    body.observations !== undefined ? body.observations : existing.observations,
    body.needs_billing !== undefined ? (body.needs_billing ? 1 : 0) : existing.needs_billing,
    body.estimated_value !== undefined ? Number(body.estimated_value) : existing.estimated_value,
    body.due_date !== undefined ? body.due_date : existing.due_date,
    body.scheduled_date !== undefined ? body.scheduled_date : existing.scheduled_date,
    completedAt,
    finalizedAt,
    body.check_in_time !== undefined ? body.check_in_time : existing.check_in_time,
    body.check_out_time !== undefined ? body.check_out_time : existing.check_out_time,
    body.travel_time !== undefined ? body.travel_time : existing.travel_time,
    body.km_driven !== undefined ? Number(body.km_driven) : existing.km_driven,
    body.certificate_number !== undefined ? body.certificate_number : existing.certificate_number,
    body.protocol_id !== undefined ? (body.protocol_id ? Number(body.protocol_id) : null) : existing.protocol_id,
    body.decision_rule ?? existing.decision_rule ?? 'NAO_APLICAVEL',
    body.calibration_interval_agreed !== undefined
      ? body.calibration_interval_agreed
        ? 1
        : 0
      : Number(existing.calibration_interval_agreed || 0),
    body.calibration_interval_months !== undefined
      ? body.calibration_interval_months
        ? Number(body.calibration_interval_months)
        : null
      : existing.calibration_interval_months,
    receiptCondition,
    receiptDeviations ?? null,
    body.client_consulted_at !== undefined ? body.client_consulted_at : existing.client_consulted_at,
    clientDecision ?? null,
    computedDisclaimer,
    numId
  );

  if (newStatus !== existing.status) {
    const oldCfg = getOsStatusConfig(String(existing.status));
    const newCfg = getOsStatusConfig(String(newStatus));
    logAudit(db, {
      entityType: 'OS',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'STATUS_CHANGED',
      actorName: actor,
      fieldChanged: 'status',
      oldValue: `${oldCfg.code} - ${oldCfg.label}`,
      newValue: `${newCfg.code} - ${newCfg.label}`,
      summary: `O.S. ${existing.number} alterada de ${oldCfg.label} (${oldCfg.code}) para ${newCfg.label} (${newCfg.code}).`,
    });
  } else {
    logAudit(db, {
      entityType: 'OS',
      entityId: numId,
      entityCode: String(existing.number),
      action: 'UPDATED',
      actorName: actor,
      summary: `Dados da O.S. ${existing.number} atualizados.`,
    });
  }

  const order = db.prepare('SELECT * FROM service_orders WHERE id = ?').get(numId);
  return NextResponse.json({ order });
}
