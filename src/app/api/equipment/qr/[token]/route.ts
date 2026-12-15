import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getDb, logSecurityEvent } from '@/lib/db';
import { getClientIp, getSessionContext } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const db = getDb();
  const { context } = await getSessionContext(req);
  const isAuthenticated = Boolean(context);

  // Rate limit no endpoint público de QR (previne enumeração/raspagem em massa)
  if (!isAuthenticated) {
    const ip = getClientIp(req);
    const rl = checkRateLimit(db, `qr:ip:${ip}`, 60, 5 * 60 * 1000, 10 * 60 * 1000);
    if (!rl.allowed) {
      logSecurityEvent(db, {
        eventType: 'RATE_LIMIT_BLOCKED',
        severity: 'MEDIUM',
        ipAddress: ip,
        summary: `Rate limit atingido na consulta pública de etiquetas QR pelo IP ${ip}.`,
      });
      return NextResponse.json(
        { error: 'Limite de consultas públicas atingido. Tente novamente em alguns minutos.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }
  }

  const equipment = db
    .prepare(
      `SELECT e.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name, c.city as customer_city, c.state as customer_state
       FROM equipment e
       JOIN customers c ON c.id = e.customer_id
       WHERE e.qr_token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!equipment) {
    return NextResponse.json({ error: 'Etiqueta QR não encontrada.' }, { status: 404 });
  }

  const publicQrEnabled = Number(equipment.public_qr_enabled || 0) === 1;
  const intervalAgreed = Number(equipment.calibration_interval_agreed || 0) === 1;

  // ISO/IEC 17025:2017 §4.2.1 — Confidencialidade:
  // Visitantes sem autenticação NÃO podem acessar dados do cliente nem logs internos
  // sem autorização expressa (public_qr_enabled = 1).
  if (!isAuthenticated && !publicQrEnabled) {
    return NextResponse.json({
      viewMode: 'RESTRICTED',
      restricted: true,
      qr_token: equipment.qr_token,
      equipment: {
        qr_token: equipment.qr_token,
        status: equipment.status,
      },
      message:
        'Etiqueta autêntica registrada na Danmetro. Em conformidade com a ABNT NBR ISO/IEC 17025:2017 (§4.2.1 — Confidencialidade), os dados detalhados deste instrumento são restritos e exigem autorização do cliente ou acesso autenticado.',
      serviceOrders: [],
      certificates: [],
      standardsByOs: {},
      auditLogs: [],
    });
  }

  const certificates = db
    .prepare(
      `SELECT id, number, revision, sector, calibration_type, calibration_date,
              CASE WHEN calibration_interval_agreed = 1 THEN valid_until ELSE NULL END as valid_until,
              calibration_interval_agreed, calibration_interval_months,
              decision_rule, certificate_disclaimer, status, emitted_at, integrity_hash,
              standards_json
       FROM calibration_certificates
       WHERE equipment_id = ?
         ${isAuthenticated ? '' : "AND status IN ('EMITIDO', 'ENVIADO')"}
       ORDER BY id DESC`
    )
    .all(Number(equipment.id)) as Array<Record<string, unknown>>;

  const ranges = db
    .prepare('SELECT * FROM equipment_ranges WHERE equipment_id = ? ORDER BY id ASC')
    .all(Number(equipment.id));

  // Modo público autorizado pelo cliente (§4.2.1): expõe apenas dados estritamente públicos
  // (NUNCA expõe audit_logs internos, cotações, protocolos internos ou anotações técnicas internas).
  if (!isAuthenticated) {
    return NextResponse.json({
      viewMode: 'PUBLIC',
      restricted: false,
      equipment: {
        qr_token: equipment.qr_token,
        name: equipment.name,
        tag: equipment.tag,
        serial_number: equipment.serial_number,
        patrimony: equipment.patrimony,
        model: equipment.model,
        manufacturer: equipment.manufacturer,
        sector: equipment.sector,
        reading_type: equipment.reading_type,
        range_min: equipment.range_min,
        range_max: equipment.range_max,
        unit: equipment.unit,
        resolution: equipment.resolution,
        last_calibration_date: equipment.last_calibration_date,
        calibration_interval_agreed: intervalAgreed ? 1 : 0,
        calibration_interval_months: intervalAgreed ? equipment.calibration_interval_months : null,
        next_calibration_date: intervalAgreed ? equipment.next_calibration_date : null,
        status: equipment.status,
      },
      ranges,
      certificates,
      serviceOrders: [],
      standardsByOs: {},
      auditLogs: [],
    });
  }

  // Modo interno autenticado (equipe Danmetro): visão completa de rastreabilidade
  const serviceOrders = db
    .prepare(
      `SELECT so.id, so.number, so.status, so.service_type, so.sector, so.technician_name,
              so.opened_at, so.completed_at, so.finalized_at, so.certificate_number,
              so.service_performed, so.execution_location,
              q.number as quote_number, p.number as protocol_number
       FROM service_orders so
       LEFT JOIN quotes q ON q.id = so.quote_id
       LEFT JOIN entry_protocols p ON p.id = so.protocol_id
       WHERE so.equipment_id = ?
       ORDER BY so.id DESC`
    )
    .all(Number(equipment.id)) as Array<Record<string, unknown>>;

  const standardsByOs: Record<number, unknown[]> = {};
  for (const so of serviceOrders) {
    standardsByOs[Number(so.id)] = db
      .prepare(
        `SELECT sr.tag, sr.name, sr.calibrating_lab, sr.certificate_number, sr.valid_until, sr.sector
         FROM service_order_standards sos
         JOIN standard_resources sr ON sr.id = sos.standard_id
         WHERE sos.service_order_id = ?`
      )
      .all(Number(so.id));
  }

  const auditLogs = db
    .prepare(
      `SELECT * FROM audit_logs
       WHERE (entity_type = 'EQUIPMENT' AND entity_id = ?)
          OR (entity_type = 'OS' AND entity_id IN (SELECT id FROM service_orders WHERE equipment_id = ?))
       ORDER BY id DESC LIMIT 40`
    )
    .all(Number(equipment.id), Number(equipment.id));

  return NextResponse.json({
    viewMode: 'INTERNAL',
    restricted: false,
    equipment,
    ranges,
    certificates,
    serviceOrders,
    standardsByOs,
    auditLogs,
  });
}
