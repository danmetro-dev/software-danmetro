import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { calculateGumPoint, parsePtNumber, type DecisionRuleCode } from '@/lib/gum';
import { findActiveProcedureForContext, validatePersonnelAuthorization } from '@/lib/iso17025';

export const runtime = 'nodejs';

function suggestTemplateForSector(sector: string): string {
  const s = sector.toLowerCase();
  if (s.includes('massa')) return 'CCD92';
  if (s.includes('força') || s.includes('forca')) return 'DM-FORCA';
  if (s.includes('temperatura') || s.includes('umidade')) return 'FCA.023';
  if (s.includes('dimensional')) return 'CCD04';
  if (s.includes('volume')) return 'CCD08';
  if (s.includes('físico') || s.includes('fisico')) return 'CCD27';
  return 'DM-GERAL';
}

function parseCalibrationPointsText(text: string | null | undefined): number[] {
  if (!text) return [];
  const matches = text.match(/-?\d+(?:[.,]\d+)?/g);
  if (!matches) return [];
  return matches
    .map((m) => parsePtNumber(m))
    .filter((n): n is number => n !== null)
    .slice(0, 15);
}

function parseFirstPositiveNumber(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = text.match(/\d+(?:[.,]\d+)?/);
  if (!match) return null;
  return parsePtNumber(match[0]);
}

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const db = getDb();
  const serviceOrderId = Number(req.nextUrl.searchParams.get('serviceOrderId') || 0);
  if (!serviceOrderId) {
    return NextResponse.json({ error: 'Informe serviceOrderId.' }, { status: 400 });
  }

  const order = db
    .prepare(
      `SELECT so.*,
        c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
        c.address as customer_address, c.city as customer_city, c.state as customer_state,
        e.name as equipment_name, e.tag as equipment_tag, e.serial_number as equipment_serial,
        e.manufacturer as equipment_manufacturer, e.model as equipment_model,
        e.range_min as equipment_range_min, e.range_max as equipment_range_max, e.unit as equipment_unit,
        e.calibration_points as equipment_points, e.acceptance_criteria as equipment_criteria,
        e.resolution as equipment_resolution, e.decimal_places as equipment_decimal_places,
        e.reading_type as equipment_reading_type, e.division_d as equipment_division_d,
        e.verification_e as equipment_verification_e, e.accuracy_class as equipment_accuracy_class,
        e.q_min as equipment_q_min, e.decision_rule as equipment_decision_rule,
        e.interested_party as equipment_interested_party,
        qt.number as quote_number
       FROM service_orders so
       JOIN customers c ON c.id = so.customer_id
       LEFT JOIN equipment e ON e.id = so.equipment_id
       LEFT JOIN quotes qt ON qt.id = so.quote_id
       WHERE so.id = ?`
    )
    .get(serviceOrderId) as Record<string, unknown> | undefined;

  if (!order) {
    return NextResponse.json({ error: 'O.S. não encontrada.' }, { status: 404 });
  }

  const worksheet = db
    .prepare('SELECT * FROM calibration_worksheets WHERE service_order_id = ? ORDER BY id DESC LIMIT 1')
    .get(serviceOrderId) as Record<string, unknown> | undefined;

  const revisions = worksheet
    ? db
        .prepare('SELECT * FROM worksheet_revisions WHERE worksheet_id = ? ORDER BY version DESC, id DESC')
        .all(Number(worksheet.id))
    : [];

  const standardsUsed = db
    .prepare(
      `SELECT sr.*
       FROM service_order_standards sos
       JOIN standard_resources sr ON sr.id = sos.standard_id
       WHERE sos.service_order_id = ?
       ORDER BY sr.tag ASC`
    )
    .all(serviceOrderId);

  const rooms = db.prepare('SELECT * FROM lab_rooms WHERE active = 1 ORDER BY id ASC').all();
  const latestEnvLogs = db
    .prepare(
      `SELECT el.*, r.code as room_code, r.name as room_name
       FROM environmental_logs el
       LEFT JOIN lab_rooms r ON r.id = el.room_id
       ORDER BY el.recorded_at DESC, el.id DESC LIMIT 15`
    )
    .all();

  const equipmentRanges = order.equipment_id
    ? db
        .prepare('SELECT * FROM equipment_ranges WHERE equipment_id = ? ORDER BY id ASC')
        .all(Number(order.equipment_id))
    : [];

  // ISO/IEC 17025:2017 §8.3.2 d — Procedimento controlado no ponto de uso
  const activeProcedure = findActiveProcedureForContext(db, {
    procedureCode: worksheet ? String(worksheet.procedure_code || '') : null,
    sector: String(order.sector || ''),
    summary: String(order.summary || ''),
  });

  // ISO/IEC 17025:2017 §6.2.6 — Autorização ativa do executor na bancada
  const executorName = String(
    (worksheet && worksheet.executor_name) || order.technician_name || ''
  ).trim();
  const executorAuthorization =
    executorName && executorName !== 'Não atribuído'
      ? validatePersonnelAuthorization(db, {
          userName: executorName,
          sector: String(order.sector || ''),
          capability: 'execute',
        })
      : null;

  return NextResponse.json({
    order,
    worksheet: worksheet || null,
    revisions,
    standardsUsed,
    rooms,
    latestEnvLogs,
    equipmentRanges,
    activeProcedure,
    executorAuthorization,
  });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:create']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const serviceOrderId = Number(body.service_order_id || 0);
  if (!serviceOrderId) {
    return NextResponse.json({ error: 'service_order_id é obrigatório.' }, { status: 400 });
  }

  const order = db
    .prepare(
      `SELECT so.*,
        e.unit as equipment_unit, e.calibration_points as equipment_points,
        e.acceptance_criteria as equipment_criteria, e.resolution as equipment_resolution,
        e.decimal_places as equipment_decimal_places, e.reading_type as equipment_reading_type,
        e.decision_rule as equipment_decision_rule
       FROM service_orders so
       LEFT JOIN equipment e ON e.id = so.equipment_id
       WHERE so.id = ?`
    )
    .get(serviceOrderId) as Record<string, unknown> | undefined;

  if (!order) {
    return NextResponse.json({ error: 'Ordem de Serviço não encontrada.' }, { status: 404 });
  }

  // If worksheet already exists, return it instead of duplicating
  const existing = db
    .prepare('SELECT * FROM calibration_worksheets WHERE service_order_id = ? ORDER BY id DESC LIMIT 1')
    .get(serviceOrderId);
  if (existing && !body.forceNew) {
    return NextResponse.json({ worksheet: existing }, { status: 200 });
  }

  const standardsUsed = db
    .prepare(
      `SELECT sr.id, sr.tag, sr.name, sr.calibrating_lab, sr.certificate_number,
              sr.valid_until, sr.expanded_uncertainty, sr.coverage_factor_k, sr.uncertainty_unit
       FROM service_order_standards sos
       JOIN standard_resources sr ON sr.id = sos.standard_id
       WHERE sos.service_order_id = ?
       ORDER BY sr.tag ASC`
    )
    .all(serviceOrderId) as Array<Record<string, unknown>>;

  const primaryStd = standardsUsed[0];
  const stdU = parseFirstPositiveNumber(primaryStd?.expanded_uncertainty as string | null) ?? 0;
  const stdK = parsePtNumber(primaryStd?.coverage_factor_k) ?? 2.0;

  // Match latest environmental reading for the sector/location (§6.3)
  const isField = String(order.execution_location || '').toLowerCase().includes('cliente');
  const room = (isField
    ? db.prepare("SELECT * FROM lab_rooms WHERE code = 'CAMPO' LIMIT 1").get()
    : db
        .prepare('SELECT * FROM lab_rooms WHERE LOWER(sector) = LOWER(?) LIMIT 1')
        .get(String(order.sector || '')) || db.prepare('SELECT * FROM lab_rooms ORDER BY id ASC LIMIT 1').get()) as
    | Record<string, unknown>
    | undefined;

  const latestEnv = room
    ? (db
        .prepare('SELECT * FROM environmental_logs WHERE room_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1')
        .get(Number(room.id)) as Record<string, unknown> | undefined)
    : undefined;

  const ambientTemp = latestEnv?.temp_c != null
    ? `${String(latestEnv.temp_c).replace('.', ',')} ± ${latestEnv.temp_uncertainty || '0,2'} ; k= 2,00`
    : null;
  const ambientHumidity = latestEnv?.humidity_pct != null
    ? `${String(latestEnv.humidity_pct).replace('.', ',')} ± ${latestEnv.humidity_uncertainty || '3'} ; k= 2,00`
    : null;
  const ambientPressure = latestEnv?.pressure_hpa != null ? `${latestEnv.pressure_hpa} hPa` : null;

  const templateCode = body.template_code || suggestTemplateForSector(String(order.sector || ''));
  const resolution = parseFirstPositiveNumber(order.equipment_resolution as string | null) ?? 0.01;
  const decimalPlaces =
    order.equipment_decimal_places != null ? Number(order.equipment_decimal_places) : 2;
  const readingType = (String(order.equipment_reading_type || 'Digital') === 'Analógico'
    ? 'Analógico'
    : 'Digital') as 'Digital' | 'Analógico';
  const decisionRule = String(
    order.decision_rule || order.equipment_decision_rule || 'NAO_APLICAVEL'
  ) as DecisionRuleCode;
  const ema = parseFirstPositiveNumber(order.equipment_criteria as string | null);
  const unit = String(order.equipment_unit || '');

  // Pre-build initial calibration points from equipment specs
  const parsedNominals = parseCalibrationPointsText(order.equipment_points as string | null);
  const defaultNominals = parsedNominals.length > 0 ? parsedNominals : [0, 25, 50, 75, 100];
  const initialPoints = defaultNominals.map((nom, idx) =>
    calculateGumPoint(
      {
        id: `P${idx + 1}`,
        label: `P${idx + 1}`,
        unit,
        nominal: nom,
        readings_before: [],
        readings_after: [],
        resolution,
        reading_type: readingType,
        std_uncertainty_U: stdU,
        std_k: stdK,
        ema,
        decision_rule: decisionRule,
        decimal_places: decimalPlaces,
      },
      idx
    )
  );

  // Resolve active controlled procedure from Lista Mestra (§8.3.2 d) or extract from OS summary
  const matchedProc = findActiveProcedureForContext(db, {
    sector: String(order.sector || ''),
    summary: String(order.summary || ''),
  });
  const procMatch = String(order.summary || '').match(/PT[D]?-[A-Z0-9-]+/i);
  const procedureCode =
    matchedProc && matchedProc.status === 'VIGENTE'
      ? String(matchedProc.code)
      : procMatch
      ? procMatch[0].toUpperCase()
      : 'PTD-001';
  const procedureDescription =
    matchedProc && matchedProc.status === 'VIGENTE'
      ? `Calibração realizada conforme ${matchedProc.code} Rev.${String(matchedProc.revision).padStart(2, '0')} — ${matchedProc.title}.`
      : `Calibração realizada conforme procedimento interno ${procedureCode}.`;

  const today = new Date().toISOString().slice(0, 10);
  const nowTime = new Date().toTimeString().slice(0, 5);

  const existingCert = db
    .prepare('SELECT id FROM calibration_certificates WHERE service_order_id = ? ORDER BY id DESC LIMIT 1')
    .get(serviceOrderId) as { id: number } | undefined;

  const info = db
    .prepare(
      `INSERT INTO calibration_worksheets (
        service_order_id, certificate_id, equipment_id, template_code,
        procedure_code, procedure_description, room_id, environmental_log_id,
        execution_location, calibration_date, start_time,
        ambient_temp, ambient_humidity, ambient_pressure,
        reading_type, resolution, decimal_places, decision_rule,
        preliminary_checks_json, standards_snapshot_json, points_json, extra_tests_json,
        executor_name, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      serviceOrderId,
      existingCert ? existingCert.id : null,
      order.equipment_id ? Number(order.equipment_id) : null,
      templateCode,
      procedureCode,
      procedureDescription,
      room ? Number(room.id) : null,
      latestEnv ? Number(latestEnv.id) : null,
      String(order.execution_location || 'Laboratório DANMETRO'),
      today,
      nowTime,
      ambientTemp,
      ambientHumidity,
      ambientPressure,
      readingType,
      resolution,
      decimalPlaces,
      decisionRule,
      JSON.stringify({
        visual_ok: true,
        stabilization_done: true,
        leveling_needed: false,
        adjustment_performed: false,
      }),
      JSON.stringify(standardsUsed),
      JSON.stringify(initialPoints),
      JSON.stringify({}),
      String(order.technician_name && order.technician_name !== 'Não atribuído' ? order.technician_name : auth.user.name),
      auth.user.name
    );

  const wsId = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'WORKSHEET',
    entityId: wsId,
    entityCode: String(order.number),
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Folha de Coleta Digital (§7.5 / §7.6) aberta para ${order.number} (Modelo ${templateCode}, ${initialPoints.length} pontos).`,
  });

  const worksheet = db.prepare('SELECT * FROM calibration_worksheets WHERE id = ?').get(wsId);
  return NextResponse.json({ worksheet }, { status: 201 });
}
