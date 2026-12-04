import { NextRequest, NextResponse } from 'next/server';
import { getDb, generateQrToken, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { computeAgreedValidUntil } from '@/lib/iso17025';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'equipment:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const customerId = req.nextUrl.searchParams.get('customerId') || '';
  const sector = req.nextUrl.searchParams.get('sector') || '';
  const status = req.nextUrl.searchParams.get('status') || '';

  const conds: string[] = [];
  const params: (string | number)[] = [];

  if (q) {
    conds.push(
      '(e.name LIKE ? OR e.tag LIKE ? OR e.serial_number LIKE ? OR e.patrimony LIKE ? OR e.qr_token LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ?)'
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like, like);
  }
  if (customerId) {
    conds.push('e.customer_id = ?');
    params.push(Number(customerId));
  }
  if (sector) {
    conds.push('e.sector = ?');
    params.push(sector);
  }
  if (status) {
    conds.push('e.status = ?');
    params.push(status);
  }

  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const equipment = db
    .prepare(
      `SELECT e.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
        (SELECT COUNT(*) FROM service_orders so WHERE so.equipment_id = e.id) as os_count,
        (SELECT so.number FROM service_orders so WHERE so.equipment_id = e.id ORDER BY so.id DESC LIMIT 1) as last_os_number,
        (SELECT COUNT(*) FROM equipment_ranges er WHERE er.equipment_id = e.id) as ranges_count,
        (SELECT COUNT(*) FROM equipment_accessories ea WHERE ea.equipment_id = e.id) as accessories_count
      FROM equipment e
      JOIN customers c ON c.id = e.customer_id
      ${where}
      ORDER BY e.id DESC`
    )
    .all(...params);

  return NextResponse.json({ equipment });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'equipment:write');
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  if (!body.customer_id || !body.name?.trim()) {
    return NextResponse.json(
      { error: 'Cliente e descrição do equipamento são obrigatórios.' },
      { status: 400 }
    );
  }

  const qrToken = generateQrToken('DM');
  const intervalAgreed = body.calibration_interval_agreed ? 1 : 0;
  const intervalMonths = body.calibration_interval_months
    ? Number(body.calibration_interval_months)
    : null;
  const periodicityDays = Number(body.periodicity_days || 365);

  // ISO/IEC 17025:2017 §7.8.4.3 — Só preenche próxima calibração se o intervalo foi acordado
  const nextCal = intervalAgreed
    ? body.next_calibration_date ||
      (body.last_calibration_date
        ? computeAgreedValidUntil(body.last_calibration_date, true, intervalMonths, periodicityDays)
        : null)
    : null;

  const info = db
    .prepare(
      `INSERT INTO equipment (
        customer_id, qr_token, name, tag, serial_number, patrimony, model, manufacturer,
        interested_party, reading_type, software_firmware, resolution, decimal_places,
        division_d, verification_e, accuracy_class, q_min, decision_rule,
        calibration_interval_agreed, calibration_interval_months, public_qr_enabled,
        location, sector, range_min, range_max, unit, calibration_points, acceptance_criteria,
        periodicity_days, last_calibration_date, next_calibration_date, contract_name, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(body.customer_id),
      qrToken,
      body.name.trim(),
      body.tag?.trim() || null,
      body.serial_number?.trim() || null,
      body.patrimony?.trim() || null,
      body.model?.trim() || null,
      body.manufacturer?.trim() || null,
      body.interested_party?.trim() || null,
      body.reading_type || 'Digital',
      body.software_firmware?.trim() || null,
      body.resolution?.trim() || null,
      body.decimal_places !== undefined && body.decimal_places !== '' ? Number(body.decimal_places) : null,
      body.division_d?.trim() || null,
      body.verification_e?.trim() || null,
      body.accuracy_class?.trim() || null,
      body.q_min?.trim() || null,
      body.decision_rule || 'NAO_APLICAVEL',
      intervalAgreed,
      intervalMonths,
      body.public_qr_enabled ? 1 : 0,
      body.location?.trim() || null,
      body.sector || 'Calibrações diversas',
      body.range_min?.trim() || null,
      body.range_max?.trim() || null,
      body.unit?.trim() || null,
      body.calibration_points?.trim() || null,
      body.acceptance_criteria?.trim() || null,
      periodicityDays,
      body.last_calibration_date || null,
      nextCal,
      body.contract_name?.trim() || null,
      body.status || 'ATIVO',
      body.notes?.trim() || null
    );

  const id = Number(info.lastInsertRowid);

  // Opcionalmente cadastra faixas adicionais já na criação
  if (Array.isArray(body.ranges) && body.ranges.length > 0) {
    const insRange = db.prepare(
      `INSERT INTO equipment_ranges (
        equipment_id, quantity, range_label, range_min, range_max, unit,
        resolution, decimal_places, division_d, verification_e, accuracy_class,
        calibration_points, acceptance_criteria, decision_rule
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of body.ranges) {
      if (!r?.quantity?.trim()) continue;
      insRange.run(
        id,
        r.quantity.trim(),
        r.range_label?.trim() || null,
        r.range_min?.trim() || null,
        r.range_max?.trim() || null,
        r.unit?.trim() || null,
        r.resolution?.trim() || null,
        r.decimal_places !== undefined && r.decimal_places !== '' ? Number(r.decimal_places) : null,
        r.division_d?.trim() || null,
        r.verification_e?.trim() || null,
        r.accuracy_class?.trim() || null,
        r.calibration_points?.trim() || null,
        r.acceptance_criteria?.trim() || null,
        r.decision_rule || body.decision_rule || 'NAO_APLICAVEL'
      );
    }
  }

  // Opcionalmente cadastra acessórios na criação
  if (Array.isArray(body.accessories) && body.accessories.length > 0) {
    const insAcc = db.prepare(
      `INSERT INTO equipment_accessories (equipment_id, name, serial_or_code, quantity, condition_notes)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const a of body.accessories) {
      if (!a?.name?.trim()) continue;
      insAcc.run(
        id,
        a.name.trim(),
        a.serial_or_code?.trim() || null,
        Number(a.quantity || 1),
        a.condition_notes?.trim() || null
      );
    }
  }

  logAudit(db, {
    entityType: 'EQUIPMENT',
    entityId: id,
    entityCode: body.tag?.trim() || qrToken,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Equipamento "${body.name.trim()}" cadastrado com etiqueta QR ${qrToken} (${body.reading_type || 'Digital'}).`,
  });

  const item = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
  return NextResponse.json({ equipment: item }, { status: 201 });
}
