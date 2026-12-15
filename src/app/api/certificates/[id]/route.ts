import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const certificate = db
    .prepare(
      `SELECT cc.*,
        so.number as os_number, so.opened_at as os_opened_at,
        qt.number as quote_number,
        c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
        c.cnpj as customer_cnpj, c.address as customer_address, c.city as customer_city, c.state as customer_state,
        e.name as equipment_name, e.tag as equipment_tag, e.serial_number as equipment_serial,
        e.patrimony as equipment_patrimony, e.manufacturer as equipment_manufacturer, e.model as equipment_model,
        e.range_min as equipment_range_min, e.range_max as equipment_range_max, e.unit as equipment_unit,
        e.resolution as equipment_resolution, e.reading_type as equipment_reading_type,
        e.division_d as equipment_division_d, e.verification_e as equipment_verification_e,
        e.accuracy_class as equipment_accuracy_class, e.q_min as equipment_q_min,
        e.qr_token as equipment_qr
       FROM calibration_certificates cc
       JOIN customers c ON c.id = cc.customer_id
       LEFT JOIN service_orders so ON so.id = cc.service_order_id
       LEFT JOIN quotes qt ON qt.id = so.quote_id
       LEFT JOIN equipment e ON e.id = cc.equipment_id
       WHERE cc.id = ?`
    )
    .get(numId) as Record<string, unknown> | undefined;

  if (!certificate) {
    return NextResponse.json({ error: 'Certificado não encontrado.' }, { status: 404 });
  }

  const revisions = db
    .prepare('SELECT * FROM certificate_revisions WHERE certificate_id = ? ORDER BY revision DESC, id DESC')
    .all(numId);

  const equipmentRanges = certificate.equipment_id
    ? db
        .prepare('SELECT * FROM equipment_ranges WHERE equipment_id = ? ORDER BY id ASC')
        .all(Number(certificate.equipment_id))
    : [];

  let qrDataUrl: string | null = null;
  let traceUrl: string | null = null;
  if (certificate.equipment_qr) {
    traceUrl = `${req.nextUrl.origin}/rastreio/${certificate.equipment_qr}`;
    qrDataUrl = await QRCode.toDataURL(traceUrl, { width: 160, margin: 1 });
  }

  // ISO/IEC 17025:2017 §6.2.6 / §7.8.1.1 — Lista de signatários autorizados ativos para este setor
  const todayIso = new Date().toISOString().slice(0, 10);
  const certSector = String(certificate.sector || '');
  const rawSignatories = db
    .prepare(
      `SELECT pa.id, pa.user_id, pa.sector, pa.procedure_code, pa.can_authorize_results,
              pa.can_opinions, pa.can_analyze_conformity, pa.registry_code, pa.valid_until,
              u.name, u.job_title, u.role
       FROM personnel_authorizations pa
       JOIN users u ON u.id = pa.user_id
       WHERE pa.status = 'ATIVA' AND pa.can_authorize_results = 1 AND u.active = 1
         AND (pa.valid_until IS NULL OR pa.valid_until >= ?)
         AND (UPPER(pa.sector) = 'TODOS' OR LOWER(pa.sector) = LOWER(?) OR LOWER(?) LIKE '%' || LOWER(pa.sector) || '%')
       ORDER BY CASE WHEN LOWER(pa.sector) = LOWER(?) THEN 0 WHEN UPPER(pa.sector) = 'TODOS' THEN 1 ELSE 2 END, u.name ASC`
    )
    .all(todayIso, certSector, certSector, certSector) as Array<Record<string, unknown>>;

  const seenUsers = new Set<number>();
  const authorizedSignatories = rawSignatories.filter((row) => {
    const uid = Number(row.user_id);
    if (seenUsers.has(uid)) return false;
    seenUsers.add(uid);
    return true;
  });

  return NextResponse.json({
    certificate,
    revisions,
    equipmentRanges,
    qrDataUrl,
    traceUrl,
    authorizedSignatories,
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:create']);
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db
    .prepare('SELECT * FROM calibration_certificates WHERE id = ?')
    .get(numId) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Certificado não encontrado.' }, { status: 404 });
  }

  if (existing.status === 'EMITIDO' || existing.status === 'ENVIADO') {
    return NextResponse.json(
      {
        error:
          'Bloqueio ISO 17025 (§7.5.2 / §7.8.8): Certificado já emitido é imutável. Abra uma Emenda / Nova Revisão para editar.',
      },
      { status: 422 }
    );
  }

  db.prepare(
    `UPDATE calibration_certificates SET
      interested_party = ?,
      procedure_text = ?,
      signatory_name = ?,
      signatory_role = ?,
      signatory_registry = ?,
      conformity_statement = ?,
      opinions_interpretations = ?,
      client_supplied_data_note = ?,
      outsourced_results_note = ?,
      certificate_disclaimer = ?,
      notes = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    body.interested_party !== undefined ? body.interested_party : existing.interested_party,
    body.procedure_text !== undefined ? body.procedure_text : existing.procedure_text,
    body.signatory_name !== undefined ? body.signatory_name : existing.signatory_name,
    body.signatory_role !== undefined ? body.signatory_role : existing.signatory_role,
    body.signatory_registry !== undefined ? body.signatory_registry : existing.signatory_registry,
    body.conformity_statement !== undefined ? body.conformity_statement : existing.conformity_statement,
    body.opinions_interpretations !== undefined
      ? body.opinions_interpretations
      : existing.opinions_interpretations,
    body.client_supplied_data_note !== undefined
      ? body.client_supplied_data_note
      : existing.client_supplied_data_note,
    body.outsourced_results_note !== undefined
      ? body.outsourced_results_note
      : existing.outsourced_results_note,
    body.certificate_disclaimer !== undefined ? body.certificate_disclaimer : existing.certificate_disclaimer,
    body.notes !== undefined ? body.notes : existing.notes,
    numId
  );

  logAudit(db, {
    entityType: 'CERTIFICATE',
    entityId: numId,
    entityCode: String(existing.number),
    action: 'UPDATED',
    actorName: auth.user.name,
    summary: `Complementos ISO 17025 (§7.8) do certificado ${existing.number} atualizados.`,
  });

  const updated = db.prepare('SELECT * FROM calibration_certificates WHERE id = ?').get(numId);
  return NextResponse.json({ ok: true, certificate: updated });
}
