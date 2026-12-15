import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextDocumentNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import {
  computeAgreedValidUntil,
  computeCertificateHash,
  validatePersonnelAuthorization,
} from '@/lib/iso17025';

export const runtime = 'nodejs';

const AUTHORIZED_SIGNATORY_ROLES = new Set(['ADMIN', 'GESTOR', 'QUALIDADE']);

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const status = req.nextUrl.searchParams.get('status') || '';

  const conds: string[] = [];
  const params: string[] = [];
  if (q) {
    conds.push(
      '(cc.number LIKE ? OR so.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR e.name LIKE ? OR e.tag LIKE ?)'
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  if (status) {
    conds.push('cc.status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const certificates = db
    .prepare(
      `SELECT cc.*,
        so.number as os_number,
        c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
        e.name as equipment_name, e.tag as equipment_tag, e.serial_number as equipment_serial, e.qr_token as equipment_qr,
        (SELECT COUNT(*) FROM certificate_revisions cr WHERE cr.certificate_id = cc.id) as revisions_count
      FROM calibration_certificates cc
      JOIN customers c ON c.id = cc.customer_id
      LEFT JOIN service_orders so ON so.id = cc.service_order_id
      LEFT JOIN equipment e ON e.id = cc.equipment_id
      ${where}
      ORDER BY cc.id DESC`
    )
    .all(...params);

  const sequences = db.prepare('SELECT * FROM document_sequences ORDER BY doc_type ASC').all();

  return NextResponse.json({ certificates, sequences });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:create']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  let customerId = body.customer_id ? Number(body.customer_id) : 0;
  let equipmentId = body.equipment_id ? Number(body.equipment_id) : null;
  let sector = body.sector || 'Calibrações diversas';
  let calibrationType = body.calibration_type || 'Calibração rastreável';
  let location = body.location || 'Laboratório DANMETRO';
  let executorName = body.executor_name || auth.user.name;
  let standardsJson = '[]';
  let decisionRule = body.decision_rule || 'NAO_APLICAVEL';
  let intervalAgreed = body.calibration_interval_agreed ? 1 : 0;
  let intervalMonths: number | null = body.calibration_interval_months
    ? Number(body.calibration_interval_months)
    : null;
  let disclaimer: string | null = body.certificate_disclaimer || null;
  let interestedParty: string | null = body.interested_party || null;
  let eqPeriodicityDays: number | null = null;

  if (body.service_order_id) {
    const os = db
      .prepare('SELECT * FROM service_orders WHERE id = ?')
      .get(Number(body.service_order_id)) as Record<string, string | number | null> | undefined;
    if (os) {
      customerId = Number(os.customer_id);
      equipmentId = os.equipment_id ? Number(os.equipment_id) : equipmentId;
      sector = String(os.sector || sector);
      calibrationType = String(os.service_type || calibrationType);
      location = String(os.execution_location || location);
      executorName = String(os.technician_name || executorName);
      if (os.decision_rule && !body.decision_rule) {
        decisionRule = String(os.decision_rule);
      }
      if (Number(os.calibration_interval_agreed || 0) === 1 && body.calibration_interval_agreed === undefined) {
        intervalAgreed = 1;
        intervalMonths = os.calibration_interval_months ? Number(os.calibration_interval_months) : intervalMonths;
      }
      if (os.certificate_disclaimer && !disclaimer) {
        disclaimer = String(os.certificate_disclaimer);
      }
      // Herda também ressalva do protocolo de recebimento, se houver (§7.4.3)
      if (!disclaimer && os.protocol_id) {
        const pr = db
          .prepare('SELECT certificate_disclaimer FROM entry_protocols WHERE id = ?')
          .get(Number(os.protocol_id)) as { certificate_disclaimer?: string | null } | undefined;
        if (pr?.certificate_disclaimer) {
          disclaimer = pr.certificate_disclaimer;
        }
      }
      const stds = db
        .prepare(
          `SELECT sr.id, sr.tag, sr.name, sr.calibrating_lab, sr.certificate_number,
                  sr.valid_until, sr.expanded_uncertainty, sr.coverage_factor_k, sr.uncertainty_unit
           FROM service_order_standards sos JOIN standard_resources sr ON sr.id = sos.standard_id
           WHERE sos.service_order_id = ?`
        )
        .all(Number(os.id));
      standardsJson = JSON.stringify(stds);
    }
  }

  if (equipmentId) {
    const eq = db
      .prepare(
        'SELECT interested_party, decision_rule, calibration_interval_agreed, calibration_interval_months, periodicity_days FROM equipment WHERE id = ?'
      )
      .get(equipmentId) as Record<string, string | number | null> | undefined;
    if (eq) {
      if (!interestedParty && eq.interested_party) interestedParty = String(eq.interested_party);
      if (decisionRule === 'NAO_APLICAVEL' && eq.decision_rule) decisionRule = String(eq.decision_rule);
      eqPeriodicityDays = eq.periodicity_days ? Number(eq.periodicity_days) : null;
      if (!intervalAgreed && Number(eq.calibration_interval_agreed || 0) === 1 && body.calibration_interval_agreed === undefined) {
        intervalAgreed = 1;
        intervalMonths = eq.calibration_interval_months ? Number(eq.calibration_interval_months) : intervalMonths;
      }
    }
  }

  if (!customerId) {
    return NextResponse.json({ error: 'Selecione uma O.S. ou um Cliente.' }, { status: 400 });
  }

  const number = nextDocumentNumber(db, 'CERT');
  const calDate = body.calibration_date || new Date().toISOString().slice(0, 10);

  // ISO/IEC 17025:2017 §7.8.4.3 — Validade SOMENTE quando formalmente acordada com o cliente
  const validUntil = intervalAgreed
    ? body.valid_until || computeAgreedValidUntil(calDate, true, intervalMonths, eqPeriodicityDays)
    : null;

  const info = db
    .prepare(
      `INSERT INTO calibration_certificates (
        number, revision, service_order_id, customer_id, equipment_id, template_code,
        sector, calibration_type, calibration_date, valid_until,
        calibration_interval_agreed, calibration_interval_months,
        decision_rule, certificate_disclaimer, interested_party,
        location, ambient_temp, ambient_humidity, ambient_pressure,
        standards_json, executor_name, typist_name, status, notes
      ) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RASCUNHO', ?)`
    )
    .run(
      number,
      body.service_order_id ? Number(body.service_order_id) : null,
      customerId,
      equipmentId,
      body.template_code || 'DM-GERAL',
      sector,
      calibrationType,
      calDate,
      validUntil,
      intervalAgreed,
      intervalMonths,
      decisionRule,
      disclaimer,
      interestedParty,
      location,
      body.ambient_temp || null,
      body.ambient_humidity || null,
      body.ambient_pressure || null,
      standardsJson,
      executorName,
      auth.user.name,
      body.notes || null
    );

  const certId = Number(info.lastInsertRowid);

  if (body.service_order_id) {
    db.prepare("UPDATE service_orders SET certificate_number = ?, updated_at = datetime('now') WHERE id = ?").run(
      number,
      Number(body.service_order_id)
    );
  }

  logAudit(db, {
    entityType: 'CERTIFICATE',
    entityId: certId,
    entityCode: number,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Certificado de Calibração ${number} iniciado (${sector} — ${calibrationType})${
      intervalAgreed ? ' com intervalo acordado pelo cliente (§7.8.4.3)' : ' sem recomendação de intervalo (§7.8.4.3)'
    }.`,
  });

  const cert = db.prepare('SELECT * FROM calibration_certificates WHERE id = ?').get(certId);
  return NextResponse.json({ certificate: cert }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:create']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const id = Number(body.id);
  const existing = db
    .prepare('SELECT * FROM calibration_certificates WHERE id = ?')
    .get(id) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Certificado não encontrado.' }, { status: 404 });
  }

  const currentStatus = String(existing.status || 'RASCUNHO');
  const isLocked = currentStatus === 'EMITIDO' || currentStatus === 'ENVIADO';

  // ISO/IEC 17025:2017 §7.8.8 — Fluxo formal de Emenda / Nova Revisão pós-emissão
  if (body.action === 'amend') {
    if (!isLocked) {
      return NextResponse.json(
        { error: 'A emenda (§7.8.8) aplica-se apenas a certificados já EMITIDOS ou ENVIADOS.' },
        { status: 400 }
      );
    }
    const reason = String(body.amendment_reason || '').trim();
    if (!reason) {
      return NextResponse.json(
        { error: 'Informe o motivo formal da emenda (§7.8.8) antes de abrir uma nova revisão.' },
        { status: 400 }
      );
    }
    if (!AUTHORIZED_SIGNATORY_ROLES.has(auth.user.role)) {
      return NextResponse.json(
        { error: 'Apenas perfis autorizados (ADMIN, GESTOR ou QUALIDADE) podem abrir emenda de certificado emitido.' },
        { status: 403 }
      );
    }

    const oldRev = Number(existing.revision || 0);
    const newRev = oldRev + 1;
    const supersedes = `${existing.number}${oldRev > 0 ? ` Rev. ${oldRev}` : ''}`;

    // Snapshot imutável da versão anterior (§7.5.2 & §7.8.8)
    db.prepare(
      `INSERT INTO certificate_revisions (certificate_id, revision, reason, changed_by, snapshot_json, integrity_hash)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      oldRev,
      reason,
      auth.user.name,
      JSON.stringify(existing),
      existing.integrity_hash ? String(existing.integrity_hash) : computeCertificateHash(existing)
    );

    db.prepare(
      `UPDATE calibration_certificates SET
         revision = ?,
         status = 'VERIFICACAO',
         supersedes_cert_number = ?,
         amendment_reason = ?,
         integrity_hash = NULL,
         emitted_at = NULL,
         emitted_by = NULL,
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(newRev, supersedes, reason, id);

    logAudit(db, {
      entityType: 'CERTIFICATE',
      entityId: id,
      entityCode: String(existing.number),
      action: 'AMENDED',
      actorName: auth.user.name,
      fieldChanged: 'revision',
      oldValue: `Rev. ${oldRev} (${currentStatus})`,
      newValue: `Rev. ${newRev} (VERIFICACAO)`,
      summary: `Emenda (§7.8.8) aberta para ${existing.number}: Rev. ${oldRev} → Rev. ${newRev}. Motivo: ${reason}`,
    });

    const updated = db.prepare('SELECT * FROM calibration_certificates WHERE id = ?').get(id);
    return NextResponse.json({ ok: true, certificate: updated });
  }

  const newStatus = String(body.status ?? currentStatus);

  // Bloqueio de edição direta pós-emissão (§7.5.2 & §7.8.8)
  if (isLocked) {
    const isDeliveryOnly =
      currentStatus === 'EMITIDO' &&
      newStatus === 'ENVIADO' &&
      body.ambient_temp === undefined &&
      body.ambient_humidity === undefined &&
      body.calibration_date === undefined &&
      body.valid_until === undefined &&
      body.executor_name === undefined &&
      body.notes === undefined;

    if (!isDeliveryOnly) {
      return NextResponse.json(
        {
          error:
            'Bloqueio ISO 17025 (§7.5.2 / §7.8.8): Certificado já EMITIDO é imutável. Para alterar qualquer dado, abra uma Emenda / Nova Revisão.',
        },
        { status: 422 }
      );
    }
  }

  const executorName = String(body.executor_name ?? existing.executor_name ?? '').trim();
  let verifierName = String(
    body.verifier_name !== undefined ? body.verifier_name : existing.verifier_name || ''
  ).trim();

  let autoSignatoryName = existing.signatory_name ? String(existing.signatory_name) : null;
  let autoSignatoryRole = existing.signatory_role ? String(existing.signatory_role) : null;
  let autoSignatoryRegistry = existing.signatory_registry ? String(existing.signatory_registry) : null;

  // ISO/IEC 17025:2017 §6.2.6, §7.8.1.1 & §7.8.7.1 — Segregação de funções + Matriz de Competência
  if (newStatus === 'EMITIDO' && currentStatus !== 'EMITIDO') {
    if (!AUTHORIZED_SIGNATORY_ROLES.has(auth.user.role)) {
      return NextResponse.json(
        {
          error:
            'Bloqueio ISO 17025 (§6.2.6 / §7.8.1.1): Apenas signatários autorizados (Admin, Gestor ou Qualidade) podem autorizar e emitir certificados.',
        },
        { status: 403 }
      );
    }
    const authCheck = validatePersonnelAuthorization(db, {
      userId: auth.user.id,
      sector: String(existing.sector || ''),
      capability: 'authorize_results',
    });
    if (!authCheck.authorized) {
      return NextResponse.json({ error: authCheck.reason, code: authCheck.code }, { status: 403 });
    }
    if (existing.opinions_interpretations && String(existing.opinions_interpretations).trim()) {
      const opCheck = validatePersonnelAuthorization(db, {
        userId: auth.user.id,
        sector: String(existing.sector || ''),
        capability: 'opinions',
      });
      if (!opCheck.authorized) {
        return NextResponse.json({ error: opCheck.reason, code: opCheck.code }, { status: 403 });
      }
    }
    if (!verifierName) {
      verifierName = auth.user.name;
    }
    if (
      executorName &&
      (executorName.toLowerCase() === auth.user.name.toLowerCase() ||
        executorName.toLowerCase() === verifierName.toLowerCase())
    ) {
      return NextResponse.json(
        {
          error: `Bloqueio ISO 17025 (§6.2.6 / §7.8.1.1): Autoaprovação proibida. O executante (${executorName}) não pode verificar/emitir o próprio certificado.`,
        },
        { status: 422 }
      );
    }
    if (!autoSignatoryName) autoSignatoryName = auth.user.name;
    if (!autoSignatoryRole) autoSignatoryRole = auth.user.job_title || 'Signatário Autorizado';
    if (!autoSignatoryRegistry && authCheck.authorization?.registry_code) {
      autoSignatoryRegistry = String(authCheck.authorization.registry_code);
    }
  }

  // ISO/IEC 17025:2017 §7.8.4.3 — Validade só se acordada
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

  const calDate = String(body.calibration_date ?? existing.calibration_date ?? '');
  let validUntil: string | null = null;
  if (intervalAgreed === 1) {
    validUntil =
      body.valid_until !== undefined
        ? body.valid_until || computeAgreedValidUntil(calDate, true, intervalMonths)
        : (existing.valid_until as string | null) || computeAgreedValidUntil(calDate, true, intervalMonths);
  }

  // Retenção do registro técnico original antes de alteração após saída do rascunho (§7.5.2)
  if (currentStatus !== 'RASCUNHO' && currentStatus !== 'EMITIDO') {
    db.prepare(
      `INSERT INTO certificate_revisions (certificate_id, revision, reason, changed_by, snapshot_json, integrity_hash)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      Number(existing.revision || 0),
      String(body.change_reason || `Atualização de registro técnico (${currentStatus} → ${newStatus})`),
      auth.user.name,
      JSON.stringify(existing),
      computeCertificateHash(existing)
    );
  }

  const emittedAt =
    newStatus === 'EMITIDO' && !existing.emitted_at ? new Date().toISOString() : existing.emitted_at;
  const emittedBy = newStatus === 'EMITIDO' && !existing.emitted_by ? auth.user.name : existing.emitted_by;

  db.prepare(
    `UPDATE calibration_certificates SET
      status = ?, ambient_temp = ?, ambient_humidity = ?, ambient_pressure = ?,
      calibration_date = ?, valid_until = ?,
      calibration_interval_agreed = ?, calibration_interval_months = ?,
      decision_rule = ?, certificate_disclaimer = ?,
      executor_name = ?, typist_name = ?, verifier_name = ?, notes = ?,
      signatory_name = ?, signatory_role = ?, signatory_registry = ?,
      emitted_at = ?, emitted_by = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    newStatus,
    body.ambient_temp !== undefined ? body.ambient_temp : existing.ambient_temp,
    body.ambient_humidity !== undefined ? body.ambient_humidity : existing.ambient_humidity,
    body.ambient_pressure !== undefined ? body.ambient_pressure : existing.ambient_pressure,
    calDate || null,
    validUntil,
    intervalAgreed,
    intervalMonths,
    body.decision_rule ?? existing.decision_rule ?? 'NAO_APLICAVEL',
    body.certificate_disclaimer !== undefined ? body.certificate_disclaimer : existing.certificate_disclaimer,
    executorName || null,
    body.typist_name !== undefined ? body.typist_name : existing.typist_name,
    verifierName || null,
    body.notes !== undefined ? body.notes : existing.notes,
    autoSignatoryName,
    autoSignatoryRole,
    autoSignatoryRegistry,
    emittedAt || null,
    emittedBy || null,
    id
  );

  // Calcula hash de integridade SHA-256 ao emitir (§7.8 / §7.11)
  if (newStatus === 'EMITIDO') {
    const fresh = db.prepare('SELECT * FROM calibration_certificates WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;
    const hash = computeCertificateHash(fresh);
    db.prepare('UPDATE calibration_certificates SET integrity_hash = ? WHERE id = ?').run(hash, id);
  }

  logAudit(db, {
    entityType: 'CERTIFICATE',
    entityId: id,
    entityCode: String(existing.number),
    action: newStatus !== currentStatus ? 'STATUS_CHANGED' : 'UPDATED',
    actorName: auth.user.name,
    fieldChanged: newStatus !== currentStatus ? 'status' : null,
    oldValue: newStatus !== currentStatus ? currentStatus : null,
    newValue: newStatus !== currentStatus ? newStatus : null,
    summary: `Certificado ${existing.number}${Number(existing.revision || 0) > 0 ? ` Rev. ${existing.revision}` : ''} atualizado (${newStatus})${
      newStatus === 'EMITIDO' ? ` — Autorizado por ${verifierName}` : ''
    }.`,
  });

  const updated = db.prepare('SELECT * FROM calibration_certificates WHERE id = ?').get(id);
  return NextResponse.json({ ok: true, certificate: updated });
}
