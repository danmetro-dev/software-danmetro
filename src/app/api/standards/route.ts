import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { hasPermission } from '@/lib/rbac';
import { validateStandardForUse } from '@/lib/iso17025';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'standards:view');
  if (error) return error;

  const db = getDb();
  const month = req.nextUrl.searchParams.get('month') || new Date().toISOString().slice(0, 7);

  const standards = db
    .prepare(
      `SELECT sr.*,
        (SELECT COUNT(*) FROM standard_intermediate_checks sic WHERE sic.standard_id = sr.id) as checks_count,
        (SELECT COUNT(*) FROM service_order_standards sos WHERE sos.standard_id = sr.id) as usage_count,
        (SELECT COUNT(*) FROM non_conformities fnc WHERE fnc.standard_id = sr.id AND fnc.status != 'ENCERRADA') as open_fnc_count
       FROM standard_resources sr
       ORDER BY sr.sector ASC, sr.tag ASC`
    )
    .all();

  const reservations = db
    .prepare(
      `SELECT sr.*, so.number as os_number, c.trade_name as customer_trade_name, c.legal_name as customer_name
       FROM standard_reservations sr
       LEFT JOIN service_orders so ON so.id = sr.service_order_id
       LEFT JOIN customers c ON c.id = so.customer_id
       WHERE sr.reservation_date LIKE ?
       ORDER BY sr.reservation_date ASC`
    )
    .all(`${month}%`);

  const scheduledOrders = db
    .prepare(
      `SELECT so.*, c.legal_name as customer_name, c.trade_name as customer_trade_name,
              e.name as equipment_name, e.tag as equipment_tag,
              e.range_min, e.range_max, e.unit, e.calibration_points, e.acceptance_criteria
       FROM service_orders so
       JOIN customers c ON c.id = so.customer_id
       LEFT JOIN equipment e ON e.id = so.equipment_id
       WHERE so.status NOT IN ('FIN','CAN','EXC')
       ORDER BY CASE WHEN so.scheduled_date IS NULL THEN 1 ELSE 0 END, so.scheduled_date ASC, so.due_date ASC`
    )
    .all();

  const nonConformities = db
    .prepare(
      `SELECT fnc.*, sr.tag as standard_tag, sr.name as standard_name
       FROM non_conformities fnc
       LEFT JOIN standard_resources sr ON sr.id = fnc.standard_id
       ORDER BY fnc.id DESC LIMIT 30`
    )
    .all();

  return NextResponse.json({ month, standards, reservations, scheduledOrders, nonConformities });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['standards:reserve', 'standards:write']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  if (body.action === 'create_standard') {
    if (!hasPermission(auth.user.role, 'standards:write')) {
      return NextResponse.json(
        { error: 'Você não tem permissão para realizar esta ação.' },
        { status: 403 }
      );
    }
    if (!body.tag?.trim() || !body.name?.trim()) {
      return NextResponse.json({ error: 'TAG e Nome do padrão são obrigatórios.' }, { status: 400 });
    }
    const tag = body.tag.trim().toUpperCase();
    const info = db
      .prepare(
        `INSERT INTO standard_resources (
          tag, name, sector, range_text, certificate_number, valid_until, status,
          manufacturer, model, serial_number, firmware_version,
          calibrating_lab, rbc_accreditation_code, traceability_statement,
          expanded_uncertainty, coverage_factor_k, uncertainty_unit,
          correction_notes, acceptance_criteria, maintenance_plan, next_check_date
        ) VALUES (?, ?, ?, ?, ?, ?, 'DISPONIVEL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        tag,
        body.name.trim(),
        body.sector || 'Dimensional',
        body.range_text || null,
        body.certificate_number || null,
        body.valid_until || null,
        body.manufacturer || null,
        body.model || null,
        body.serial_number || null,
        body.firmware_version || null,
        body.calibrating_lab || null,
        body.rbc_accreditation_code || null,
        body.traceability_statement || null,
        body.expanded_uncertainty || null,
        body.coverage_factor_k || null,
        body.uncertainty_unit || null,
        body.correction_notes || null,
        body.acceptance_criteria || null,
        body.maintenance_plan || null,
        body.next_check_date || null
      );
    logAudit(db, {
      entityType: 'STANDARD',
      entityId: Number(info.lastInsertRowid),
      entityCode: tag,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `Padrão ${tag} (${body.name.trim()}) cadastrado no laboratório (§6.4 / §6.5).`,
    });
    return NextResponse.json({ ok: true, id: Number(info.lastInsertRowid) }, { status: 201 });
  }

  if (!hasPermission(auth.user.role, 'standards:reserve')) {
    return NextResponse.json(
      { error: 'Você não tem permissão para realizar esta ação.' },
      { status: 403 }
    );
  }

  const standardId = Number(body.standard_id);
  const date = String(body.reservation_date || '');
  if (!standardId || !date) {
    return NextResponse.json({ error: 'Padrão e data são obrigatórios.' }, { status: 400 });
  }

  const existing = db
    .prepare('SELECT * FROM standard_reservations WHERE standard_id = ? AND reservation_date = ?')
    .get(standardId, date) as { id: number } | undefined;

  const std = db
    .prepare('SELECT * FROM standard_resources WHERE id = ?')
    .get(standardId) as Record<string, unknown> | undefined;

  if (existing && body.remove) {
    db.prepare('DELETE FROM standard_reservations WHERE id = ?').run(existing.id);
    logAudit(db, {
      entityType: 'STANDARD',
      entityId: standardId,
      entityCode: String(std?.tag || standardId),
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Reserva do padrão ${std?.tag || standardId} em ${date} liberada.`,
    });
    return NextResponse.json({ reserved: false });
  }

  // ISO/IEC 17025:2017 §6.4.6 & §6.4.9 — Trava automática na reserva de padrão vencido/bloqueado
  const usability = validateStandardForUse(db, standardId, date);
  if (!usability.usable) {
    return NextResponse.json({ error: usability.reason, code: usability.code }, { status: 422 });
  }

  const technicianName = body.technician_name || auth.user.name;

  if (existing) {
    db.prepare(
      'UPDATE standard_reservations SET service_order_id = ?, technician_name = ?, notes = ? WHERE id = ?'
    ).run(
      body.service_order_id ? Number(body.service_order_id) : null,
      technicianName,
      body.notes || null,
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO standard_reservations (standard_id, reservation_date, service_order_id, technician_name, notes)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      standardId,
      date,
      body.service_order_id ? Number(body.service_order_id) : null,
      technicianName,
      body.notes || null
    );
  }

  if (body.service_order_id) {
    db.prepare(
      'INSERT OR IGNORE INTO service_order_standards (service_order_id, standard_id) VALUES (?, ?)'
    ).run(Number(body.service_order_id), standardId);
  }

  logAudit(db, {
    entityType: 'STANDARD',
    entityId: standardId,
    entityCode: String(std?.tag || standardId),
    action: 'STANDARD_USED',
    actorName: auth.user.name,
    summary: `Padrão ${std?.tag || standardId} reservado para ${date} (${technicianName}).`,
  });

  return NextResponse.json({ reserved: true });
}
