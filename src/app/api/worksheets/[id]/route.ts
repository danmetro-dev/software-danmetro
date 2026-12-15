import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextDocumentNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import {
  calculateGumPoint,
  calculateBalanceExtraTests,
  calculatePressureExtraTests,
  type CalibrationPointInput,
  type DecisionRuleCode,
} from '@/lib/gum';
import { computeAgreedValidUntil } from '@/lib/iso17025';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const worksheet = db
    .prepare('SELECT * FROM calibration_worksheets WHERE id = ?')
    .get(numId);
  if (!worksheet) {
    return NextResponse.json({ error: 'Folha de Coleta não encontrada.' }, { status: 404 });
  }

  const revisions = db
    .prepare('SELECT * FROM worksheet_revisions WHERE worksheet_id = ? ORDER BY version DESC, id DESC')
    .all(numId);

  return NextResponse.json({ worksheet, revisions });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:create']);
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db
    .prepare('SELECT * FROM calibration_worksheets WHERE id = ?')
    .get(numId) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Folha de Coleta não encontrada.' }, { status: 404 });
  }

  const os = db
    .prepare('SELECT * FROM service_orders WHERE id = ?')
    .get(Number(existing.service_order_id)) as Record<string, string | number | null> | undefined;

  // ISO/IEC 17025:2017 §7.5.2 — Retenção imutável da versão anterior antes de sobrescrever
  const prevVersion = Number(existing.version || 1);
  const nextVersion = prevVersion + 1;
  db.prepare(
    `INSERT INTO worksheet_revisions (worksheet_id, version, reason, changed_by, snapshot_json)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    numId,
    prevVersion,
    String(body.change_reason || (body.action === 'generate_certificate' ? 'Consolidação para emissão de Certificado' : 'Atualização de leituras / registros técnicos')),
    auth.user.name,
    JSON.stringify(existing)
  );

  // Recalcular pontos usando o motor GUM validado no servidor (§7.6 & §7.11.2)
  const resolution =
    body.resolution !== undefined ? Number(body.resolution) : Number(existing.resolution || 0.01);
  const decimalPlaces =
    body.decimal_places !== undefined
      ? Number(body.decimal_places)
      : Number(existing.decimal_places || 2);
  const readingType = (String(body.reading_type ?? existing.reading_type ?? 'Digital') === 'Analógico'
    ? 'Analógico'
    : 'Digital') as 'Digital' | 'Analógico';
  const decisionRule = String(
    body.decision_rule ?? existing.decision_rule ?? 'NAO_APLICAVEL'
  ) as DecisionRuleCode;

  let calculatedPoints = [];
  if (Array.isArray(body.points)) {
    calculatedPoints = body.points.map((pt: CalibrationPointInput, idx: number) =>
      calculateGumPoint(
        {
          ...pt,
          resolution: pt.resolution ?? resolution,
          decimal_places: pt.decimal_places ?? decimalPlaces,
          reading_type: pt.reading_type ?? readingType,
          decision_rule: pt.decision_rule ?? decisionRule,
        },
        idx
      )
    );
  } else {
    try {
      calculatedPoints = JSON.parse(String(existing.points_json || '[]'));
    } catch {
      calculatedPoints = [];
    }
  }

  let extraTests: Record<string, unknown> = {};
  if (body.extra_tests && typeof body.extra_tests === 'object') {
    extraTests = { ...body.extra_tests };
    if (extraTests.balance) {
      extraTests.balance = calculateBalanceExtraTests(extraTests.balance as Record<string, unknown>);
    }
    if (extraTests.pressure) {
      extraTests.pressure = calculatePressureExtraTests(extraTests.pressure as Record<string, unknown>);
    }
  } else {
    try {
      extraTests = JSON.parse(String(existing.extra_tests_json || '{}'));
    } catch {
      extraTests = {};
    }
  }

  // Refresh standards snapshot from linked standards on O.S.
  const linkedStds = db
    .prepare(
      `SELECT sr.id, sr.tag, sr.name, sr.calibrating_lab, sr.certificate_number,
              sr.valid_until, sr.expanded_uncertainty, sr.coverage_factor_k, sr.uncertainty_unit
       FROM service_order_standards sos
       JOIN standard_resources sr ON sr.id = sos.standard_id
       WHERE sos.service_order_id = ?
       ORDER BY sr.tag ASC`
    )
    .all(Number(existing.service_order_id));

  const standardsJson =
    linkedStds.length > 0
      ? JSON.stringify(linkedStds)
      : String(existing.standards_snapshot_json || '[]');

  const adjustmentPerformed =
    body.adjustment_performed !== undefined
      ? body.adjustment_performed
        ? 1
        : 0
      : calculatedPoints.some((p: { readings_after?: number[] }) => (p.readings_after?.length || 0) > 0)
      ? 1
      : Number(existing.adjustment_performed || 0);

  const newStatus =
    body.action === 'generate_certificate'
      ? 'CONCLUIDA'
      : String(body.status ?? existing.status ?? 'EM_COLETA');

  db.prepare(
    `UPDATE calibration_worksheets SET
      template_code = ?, procedure_code = ?, procedure_description = ?,
      room_id = ?, environmental_log_id = ?, execution_location = ?,
      calibration_date = ?, start_time = ?, end_time = ?,
      ambient_temp = ?, ambient_humidity = ?, ambient_pressure = ?,
      reading_type = ?, resolution = ?, decimal_places = ?, decision_rule = ?,
      adjustment_performed = ?, preliminary_checks_json = ?, standards_snapshot_json = ?,
      points_json = ?, extra_tests_json = ?, observations = ?,
      version = ?, status = ?, executor_name = ?, updated_by = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    body.template_code ?? existing.template_code,
    body.procedure_code !== undefined ? body.procedure_code : existing.procedure_code,
    body.procedure_description !== undefined ? body.procedure_description : existing.procedure_description,
    body.room_id !== undefined ? (body.room_id ? Number(body.room_id) : null) : existing.room_id,
    body.environmental_log_id !== undefined
      ? body.environmental_log_id
        ? Number(body.environmental_log_id)
        : null
      : existing.environmental_log_id,
    body.execution_location ?? existing.execution_location,
    body.calibration_date ?? existing.calibration_date,
    body.start_time !== undefined ? body.start_time : existing.start_time,
    body.end_time !== undefined ? body.end_time : existing.end_time,
    body.ambient_temp !== undefined ? body.ambient_temp : existing.ambient_temp,
    body.ambient_humidity !== undefined ? body.ambient_humidity : existing.ambient_humidity,
    body.ambient_pressure !== undefined ? body.ambient_pressure : existing.ambient_pressure,
    readingType,
    resolution,
    decimalPlaces,
    decisionRule,
    adjustmentPerformed,
    body.preliminary_checks !== undefined
      ? JSON.stringify(body.preliminary_checks)
      : existing.preliminary_checks_json,
    standardsJson,
    JSON.stringify(calculatedPoints),
    JSON.stringify(extraTests),
    body.observations !== undefined ? body.observations : existing.observations,
    nextVersion,
    newStatus,
    body.executor_name ?? existing.executor_name,
    auth.user.name,
    numId
  );

  logAudit(db, {
    entityType: 'WORKSHEET',
    entityId: numId,
    entityCode: String(os?.number || `WS-${numId}`),
    action: 'UPDATED',
    actorName: auth.user.name,
    fieldChanged: 'version',
    oldValue: `v${prevVersion}`,
    newValue: `v${nextVersion}`,
    summary: `Folha de Coleta ${os?.number || numId} salva (v${nextVersion} — ${calculatedPoints.length} pontos GUM recalculados).`,
  });

  // Fluxo Zero Retrabalho: Gerar ou atualizar Certificado automaticamente em 1 clique!
  let generatedCertificate: Record<string, unknown> | null = null;
  if (body.action === 'generate_certificate' && os) {
    const freshWs = db
      .prepare('SELECT * FROM calibration_worksheets WHERE id = ?')
      .get(numId) as Record<string, string | number | null>;

    // Build automatic conformity statement (§7.8.6)
    let conformityStatement: string | null = null;
    if (decisionRule !== 'NAO_APLICAVEL' && calculatedPoints.length > 0) {
      const verdicts = calculatedPoints.map((p: { conformity_after: string | null; conformity_before: string }) =>
        p.conformity_after || p.conformity_before
      );
      const hasFail = verdicts.includes('NAO_CONFORME');
      const hasIndet = verdicts.includes('INDETERMINADO');
      const allPass = verdicts.every((v: string) => v === 'CONFORME');
      if (allPass) {
        conformityStatement = `CONFORME — Todos os pontos calibrados atendem ao critério de aceitação aplicando a regra de decisão acordada (${decisionRule}).`;
      } else if (hasFail) {
        conformityStatement = `NÃO CONFORME — Um ou mais pontos excederam o Erro Máximo Admissível segundo a regra de decisão (${decisionRule}).`;
      } else if (hasIndet) {
        conformityStatement = `INDETERMINADO (Zona de Guarda) — Há ponto(s) cuja faixa de incerteza cruza o limite de aceitação conforme ILAC-G8 (${decisionRule}).`;
      }
    }

    const eq = os.equipment_id
      ? (db
          .prepare(
            'SELECT interested_party, calibration_interval_agreed, calibration_interval_months, periodicity_days FROM equipment WHERE id = ?'
          )
          .get(Number(os.equipment_id)) as Record<string, string | number | null> | undefined)
      : undefined;

    const intervalAgreed =
      Number(os.calibration_interval_agreed || 0) === 1 || Number(eq?.calibration_interval_agreed || 0) === 1
        ? 1
        : 0;
    const intervalMonths =
      os.calibration_interval_months != null
        ? Number(os.calibration_interval_months)
        : eq?.calibration_interval_months != null
        ? Number(eq.calibration_interval_months)
        : null;
    const calDate = String(freshWs.calibration_date || new Date().toISOString().slice(0, 10));
    const validUntil = intervalAgreed
      ? computeAgreedValidUntil(calDate, true, intervalMonths, eq?.periodicity_days ? Number(eq.periodicity_days) : 365)
      : null;

    let disclaimer = os.certificate_disclaimer ? String(os.certificate_disclaimer) : null;
    if (!disclaimer && os.protocol_id) {
      const pr = db
        .prepare('SELECT certificate_disclaimer FROM entry_protocols WHERE id = ?')
        .get(Number(os.protocol_id)) as { certificate_disclaimer?: string | null } | undefined;
      if (pr?.certificate_disclaimer) disclaimer = pr.certificate_disclaimer;
    }

    // Check if an unlocked certificate already exists for this worksheet/O.S.
    const existingCert = (freshWs.certificate_id
      ? db.prepare('SELECT * FROM calibration_certificates WHERE id = ?').get(Number(freshWs.certificate_id))
      : db
          .prepare('SELECT * FROM calibration_certificates WHERE service_order_id = ? ORDER BY id DESC LIMIT 1')
          .get(Number(os.id))) as Record<string, string | number | null> | undefined;

    if (existingCert && existingCert.status !== 'EMITIDO' && existingCert.status !== 'ENVIADO') {
      db.prepare(
        `UPDATE calibration_certificates SET
          worksheet_id = ?, template_code = ?, procedure_text = ?,
          calibration_date = ?, valid_until = ?,
          calibration_interval_agreed = ?, calibration_interval_months = ?,
          decision_rule = ?, certificate_disclaimer = ?,
          location = ?, ambient_temp = ?, ambient_humidity = ?, ambient_pressure = ?,
          standards_json = ?, measurements_json = ?, extra_results_json = ?,
          adjustment_performed = ?, conformity_statement = ?,
          executor_name = ?, typist_name = ?, status = 'VERIFICACAO',
          notes = COALESCE(?, notes), updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        numId,
        String(freshWs.template_code || 'DM-GERAL'),
        String(freshWs.procedure_description || freshWs.procedure_code || ''),
        calDate,
        validUntil,
        intervalAgreed,
        intervalMonths,
        decisionRule,
        disclaimer,
        String(freshWs.execution_location || os.execution_location || 'Laboratório DANMETRO'),
        freshWs.ambient_temp || null,
        freshWs.ambient_humidity || null,
        freshWs.ambient_pressure || null,
        standardsJson,
        JSON.stringify(calculatedPoints),
        JSON.stringify(extraTests),
        adjustmentPerformed,
        conformityStatement,
        String(freshWs.executor_name || auth.user.name),
        auth.user.name,
        freshWs.observations || null,
        Number(existingCert.id)
      );
      db.prepare('UPDATE calibration_worksheets SET certificate_id = ? WHERE id = ?').run(
        Number(existingCert.id),
        numId
      );
      generatedCertificate = db
        .prepare('SELECT * FROM calibration_certificates WHERE id = ?')
        .get(Number(existingCert.id)) as Record<string, unknown>;
    } else if (!existingCert) {
      const certNum = nextDocumentNumber(db, 'CERT');
      const todayIso = new Date().toISOString().slice(0, 10);
      const osSector = String(os.sector || 'Calibrações diversas');
      const defaultSig = db
        .prepare(
          `SELECT u.name, u.job_title, pa.registry_code
           FROM personnel_authorizations pa
           JOIN users u ON u.id = pa.user_id
           WHERE pa.status = 'ATIVA' AND pa.can_authorize_results = 1 AND u.active = 1
             AND (pa.valid_until IS NULL OR pa.valid_until >= ?)
             AND (UPPER(pa.sector) = 'TODOS' OR LOWER(pa.sector) = LOWER(?))
           ORDER BY CASE WHEN LOWER(pa.sector) = LOWER(?) THEN 0 ELSE 1 END, u.id ASC
           LIMIT 1`
        )
        .get(todayIso, osSector, osSector) as unknown as
        | { name: string; job_title: string | null; registry_code: string | null }
        | undefined;
      const ins = db
        .prepare(
          `INSERT INTO calibration_certificates (
            number, revision, service_order_id, worksheet_id, customer_id, equipment_id,
            template_code, procedure_text, sector, calibration_type, calibration_date, valid_until,
            calibration_interval_agreed, calibration_interval_months, decision_rule,
            certificate_disclaimer, interested_party, location,
            ambient_temp, ambient_humidity, ambient_pressure,
            standards_json, measurements_json, extra_results_json,
            adjustment_performed, conformity_statement,
            executor_name, typist_name, status, notes,
            signatory_name, signatory_role, signatory_registry
          ) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFICACAO', ?, ?, ?, ?)`
        )
        .run(
          certNum,
          Number(os.id),
          numId,
          Number(os.customer_id),
          os.equipment_id ? Number(os.equipment_id) : null,
          String(freshWs.template_code || 'DM-GERAL'),
          String(freshWs.procedure_description || freshWs.procedure_code || ''),
          osSector,
          String(os.service_type || 'Calibração rastreável'),
          calDate,
          validUntil,
          intervalAgreed,
          intervalMonths,
          decisionRule,
          disclaimer,
          eq?.interested_party ? String(eq.interested_party) : null,
          String(freshWs.execution_location || os.execution_location || 'Laboratório DANMETRO'),
          freshWs.ambient_temp || null,
          freshWs.ambient_humidity || null,
          freshWs.ambient_pressure || null,
          standardsJson,
          JSON.stringify(calculatedPoints),
          JSON.stringify(extraTests),
          adjustmentPerformed,
          conformityStatement,
          String(freshWs.executor_name || auth.user.name),
          auth.user.name,
          freshWs.observations || null,
          defaultSig?.name || 'Admin Danmetro',
          defaultSig?.job_title || 'Responsável Técnico',
          defaultSig?.registry_code || 'Signatário Autorizado'
        );
      const certId = Number(ins.lastInsertRowid);
      db.prepare('UPDATE calibration_worksheets SET certificate_id = ? WHERE id = ?').run(certId, numId);
      db.prepare(
        `UPDATE service_orders SET
           certificate_number = ?,
           status = CASE WHEN status IN ('ABT', 'REC', 'CAL') THEN 'DIG' ELSE status END,
           completed_at = COALESCE(completed_at, ?),
           updated_at = datetime('now')
         WHERE id = ?`
      ).run(certNum, calDate, Number(os.id));

      logAudit(db, {
        entityType: 'CERTIFICATE',
        entityId: certId,
        entityCode: certNum,
        action: 'CREATED',
        actorName: auth.user.name,
        summary: `Certificado ${certNum} gerado automaticamente em 1 clique a partir da Folha de Coleta Digital da ${os.number} (${calculatedPoints.length} pontos GUM).`,
      });
      generatedCertificate = db
        .prepare('SELECT * FROM calibration_certificates WHERE id = ?')
        .get(certId) as Record<string, unknown>;
    }
  }

  const updated = db.prepare('SELECT * FROM calibration_worksheets WHERE id = ?').get(numId);
  const revisions = db
    .prepare('SELECT * FROM worksheet_revisions WHERE worksheet_id = ? ORDER BY version DESC, id DESC')
    .all(numId);

  return NextResponse.json({
    ok: true,
    worksheet: updated,
    revisions,
    certificate: generatedCertificate,
  });
}
