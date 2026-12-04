import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { computeAgreedValidUntil } from '@/lib/iso17025';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'equipment:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const equipment = db
    .prepare(
      `SELECT e.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.cnpj as customer_cnpj, c.city as customer_city, c.state as customer_state
       FROM equipment e
       JOIN customers c ON c.id = e.customer_id
       WHERE e.id = ?`
    )
    .get(numId) as Record<string, unknown> | undefined;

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

  const ranges = db
    .prepare('SELECT * FROM equipment_ranges WHERE equipment_id = ? ORDER BY id ASC')
    .all(numId);
  const accessories = db
    .prepare('SELECT * FROM equipment_accessories WHERE equipment_id = ? ORDER BY id ASC')
    .all(numId);
  const attachments = db
    .prepare("SELECT * FROM attachments WHERE entity_type = 'EQUIPMENT' AND entity_id = ? ORDER BY id DESC")
    .all(numId);

  const serviceOrders = db
    .prepare(
      `SELECT so.*, q.number as quote_number, p.number as protocol_number
       FROM service_orders so
       LEFT JOIN quotes q ON q.id = so.quote_id
       LEFT JOIN entry_protocols p ON p.id = so.protocol_id
       WHERE so.equipment_id = ?
       ORDER BY so.id DESC`
    )
    .all(numId);

  const auditLogs = db
    .prepare("SELECT * FROM audit_logs WHERE entity_type = 'EQUIPMENT' AND entity_id = ? ORDER BY id DESC LIMIT 30")
    .all(numId);

  return NextResponse.json({
    equipment,
    ranges,
    accessories,
    attachments,
    traceUrl,
    qrDataUrl,
    serviceOrders,
    auditLogs,
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, 'equipment:write');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db
    .prepare('SELECT * FROM equipment WHERE id = ?')
    .get(numId) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Equipamento não encontrado.' }, { status: 404 });
  }

  const eqCode = String(existing.tag || existing.qr_token);

  if (body.action === 'add_range') {
    if (!body.quantity?.trim()) {
      return NextResponse.json({ error: 'Informe a grandeza da faixa.' }, { status: 400 });
    }
    db.prepare(
      `INSERT INTO equipment_ranges (
        equipment_id, quantity, range_label, range_min, range_max, unit,
        resolution, decimal_places, division_d, verification_e, accuracy_class,
        calibration_points, acceptance_criteria, decision_rule
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      numId,
      body.quantity.trim(),
      body.range_label?.trim() || null,
      body.range_min?.trim() || null,
      body.range_max?.trim() || null,
      body.unit?.trim() || null,
      body.resolution?.trim() || null,
      body.decimal_places !== undefined && body.decimal_places !== '' ? Number(body.decimal_places) : null,
      body.division_d?.trim() || null,
      body.verification_e?.trim() || null,
      body.accuracy_class?.trim() || null,
      body.calibration_points?.trim() || null,
      body.acceptance_criteria?.trim() || null,
      body.decision_rule || existing.decision_rule || 'NAO_APLICAVEL'
    );
    logAudit(db, {
      entityType: 'EQUIPMENT',
      entityId: numId,
      entityCode: eqCode,
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Faixa metrológica adicionada (${body.quantity.trim()}: ${body.range_min || '—'} a ${body.range_max || '—'} ${body.unit || ''}).`,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'delete_range' && body.range_id) {
    db.prepare('DELETE FROM equipment_ranges WHERE id = ? AND equipment_id = ?').run(
      Number(body.range_id),
      numId
    );
    logAudit(db, {
      entityType: 'EQUIPMENT',
      entityId: numId,
      entityCode: eqCode,
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Faixa metrológica #${body.range_id} removida do equipamento ${eqCode}.`,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'add_accessory') {
    if (!body.name?.trim()) {
      return NextResponse.json({ error: 'Informe o nome do acessório.' }, { status: 400 });
    }
    db.prepare(
      `INSERT INTO equipment_accessories (equipment_id, name, serial_or_code, quantity, condition_notes)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      numId,
      body.name.trim(),
      body.serial_or_code?.trim() || null,
      Number(body.quantity || 1),
      body.condition_notes?.trim() || null
    );
    logAudit(db, {
      entityType: 'EQUIPMENT',
      entityId: numId,
      entityCode: eqCode,
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Acessório "${body.name.trim()}" vinculado ao equipamento ${eqCode}.`,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'delete_accessory' && body.accessory_id) {
    db.prepare('DELETE FROM equipment_accessories WHERE id = ? AND equipment_id = ?').run(
      Number(body.accessory_id),
      numId
    );
    logAudit(db, {
      entityType: 'EQUIPMENT',
      entityId: numId,
      entityCode: eqCode,
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Acessório #${body.accessory_id} removido do equipamento ${eqCode}.`,
    });
    return NextResponse.json({ ok: true });
  }

  // Atualização geral das configurações ISO 17025 e metrológicas
  const intervalAgreed =
    body.calibration_interval_agreed !== undefined
      ? body.calibration_interval_agreed
        ? 1
        : 0
      : Number(existing.calibration_interval_agreed || 0);
  const intervalMonths =
    body.calibration_interval_months !== undefined
      ? body.calibration_interval_months
        ? Number(body.calibration_interval_months)
        : null
      : existing.calibration_interval_months != null
      ? Number(existing.calibration_interval_months)
      : null;
  const publicQrEnabled =
    body.public_qr_enabled !== undefined
      ? body.public_qr_enabled
        ? 1
        : 0
      : Number(existing.public_qr_enabled || 0);
  const lastCal =
    body.last_calibration_date !== undefined ? body.last_calibration_date : existing.last_calibration_date;
  const periodicityDays =
    body.periodicity_days !== undefined ? Number(body.periodicity_days || 365) : Number(existing.periodicity_days || 365);

  const nextCal = intervalAgreed
    ? body.next_calibration_date !== undefined
      ? body.next_calibration_date
      : (existing.next_calibration_date as string | null) ||
        (lastCal ? computeAgreedValidUntil(String(lastCal), true, intervalMonths, periodicityDays) : null)
    : null;

  db.prepare(
    `UPDATE equipment SET
      interested_party = ?, reading_type = ?, software_firmware = ?, resolution = ?,
      decimal_places = ?, division_d = ?, verification_e = ?, accuracy_class = ?, q_min = ?,
      decision_rule = ?, calibration_interval_agreed = ?, calibration_interval_months = ?,
      public_qr_enabled = ?, periodicity_days = ?, last_calibration_date = ?, next_calibration_date = ?,
      notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    body.interested_party !== undefined ? body.interested_party : existing.interested_party,
    body.reading_type ?? existing.reading_type ?? 'Digital',
    body.software_firmware !== undefined ? body.software_firmware : existing.software_firmware,
    body.resolution !== undefined ? body.resolution : existing.resolution,
    body.decimal_places !== undefined
      ? body.decimal_places === '' || body.decimal_places === null
        ? null
        : Number(body.decimal_places)
      : existing.decimal_places,
    body.division_d !== undefined ? body.division_d : existing.division_d,
    body.verification_e !== undefined ? body.verification_e : existing.verification_e,
    body.accuracy_class !== undefined ? body.accuracy_class : existing.accuracy_class,
    body.q_min !== undefined ? body.q_min : existing.q_min,
    body.decision_rule ?? existing.decision_rule ?? 'NAO_APLICAVEL',
    intervalAgreed,
    intervalMonths,
    publicQrEnabled,
    periodicityDays,
    lastCal || null,
    nextCal,
    body.notes !== undefined ? body.notes : existing.notes,
    numId
  );

  logAudit(db, {
    entityType: 'EQUIPMENT',
    entityId: numId,
    entityCode: eqCode,
    action: 'UPDATED',
    actorName: auth.user.name,
    summary: `Configurações metrológicas/ISO 17025 atualizadas (QR público: ${
      publicQrEnabled ? 'Autorizado' : 'Restrito'
    } • Validade acordada: ${intervalAgreed ? 'Sim' : 'Não'}).`,
  });

  const updated = db.prepare('SELECT * FROM equipment WHERE id = ?').get(numId);
  return NextResponse.json({ ok: true, equipment: updated });
}
