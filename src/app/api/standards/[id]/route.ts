import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextDocumentNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { computeStandardImpact } from '@/lib/iso17025';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(req, 'standards:view');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();

  const standard = db
    .prepare('SELECT * FROM standard_resources WHERE id = ?')
    .get(numId) as Record<string, unknown> | undefined;

  if (!standard) {
    return NextResponse.json({ error: 'Padrão não encontrado.' }, { status: 404 });
  }

  const intermediateChecks = db
    .prepare('SELECT * FROM standard_intermediate_checks WHERE standard_id = ? ORDER BY check_date DESC, id DESC')
    .all(numId);

  const sinceDate = req.nextUrl.searchParams.get('sinceDate');
  const impact = computeStandardImpact(db, numId, sinceDate);

  const nonConformities = db
    .prepare('SELECT * FROM non_conformities WHERE standard_id = ? ORDER BY id DESC')
    .all(numId);

  const attachments = db
    .prepare("SELECT * FROM attachments WHERE entity_type = 'STANDARD' AND entity_id = ? ORDER BY id DESC")
    .all(numId);

  return NextResponse.json({
    standard,
    intermediateChecks,
    impact,
    nonConformities,
    attachments,
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { auth, error } = await requireAuth(req, 'standards:write');
  if (error) return error;

  const { id } = await ctx.params;
  const numId = Number(id);
  const db = getDb();
  const body = await req.json();

  const existing = db
    .prepare('SELECT * FROM standard_resources WHERE id = ?')
    .get(numId) as Record<string, string | number | null> | undefined;

  if (!existing) {
    return NextResponse.json({ error: 'Padrão não encontrado.' }, { status: 404 });
  }

  const tag = String(existing.tag);

  // 1. Checagem Intermediária (PCI — §6.4.10)
  if (body.action === 'add_intermediate_check') {
    const rawReadings: number[] = Array.isArray(body.readings)
      ? body.readings.map((n: unknown) => Number(n)).filter((n: number) => !Number.isNaN(n))
      : String(body.readings_text || '')
          .split(/[;,\s]+/)
          .map((s) => Number(s.replace(',', '.')))
          .filter((n) => !Number.isNaN(n));

    let meanVal: number | null = null;
    let stdDevVal: number | null = null;
    if (rawReadings.length > 0) {
      meanVal = rawReadings.reduce((a, b) => a + b, 0) / rawReadings.length;
      if (rawReadings.length > 1) {
        const variance =
          rawReadings.reduce((acc, v) => acc + (v - meanVal!) ** 2, 0) / (rawReadings.length - 1);
        stdDevVal = Math.sqrt(variance);
      } else {
        stdDevVal = 0;
      }
    }

    const limitLower =
      body.limit_lower !== undefined && body.limit_lower !== '' ? Number(body.limit_lower) : null;
    const limitUpper =
      body.limit_upper !== undefined && body.limit_upper !== '' ? Number(body.limit_upper) : null;

    let result = String(body.result || 'CONFORME');
    if (meanVal !== null) {
      if ((limitLower !== null && meanVal < limitLower) || (limitUpper !== null && meanVal > limitUpper)) {
        result = 'NAO_CONFORME';
      }
    }

    const checkDate = body.check_date || new Date().toISOString().slice(0, 10);
    db.prepare(
      `INSERT INTO standard_intermediate_checks (
        standard_id, check_date, reference_used, visual_condition, readings_json,
        mean_value, std_dev, limit_lower, limit_upper, result, performed_by, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      numId,
      checkDate,
      body.reference_used || null,
      body.visual_condition || 'Sem avarias aparentes',
      JSON.stringify(rawReadings),
      meanVal,
      stdDevVal,
      limitLower,
      limitUpper,
      result,
      body.performed_by || auth.user.name,
      body.notes || null
    );

    db.prepare('UPDATE standard_resources SET last_check_date = ?, next_check_date = COALESCE(?, next_check_date) WHERE id = ?').run(
      checkDate,
      body.next_check_date || null,
      numId
    );

    logAudit(db, {
      entityType: 'STANDARD',
      entityId: numId,
      entityCode: tag,
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Checagem intermediária (PCI §6.4.10) registrada para ${tag} em ${checkDate}: ${result}${
        meanVal !== null ? ` (Média: ${meanVal.toFixed(4)})` : ''
      }.`,
    });

    return NextResponse.json({ ok: true, result, mean: meanVal, stdDev: stdDevVal });
  }

  // 2. Colocar Fora de Serviço / Quarentena (§6.4.9) + Análise de Impacto + FNC opcional (§7.10)
  if (body.action === 'out_of_service') {
    const reason = String(body.reason || '').trim();
    if (!reason) {
      return NextResponse.json(
        { error: 'Informe o motivo para colocar o padrão fora de serviço (§6.4.9).' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);

    db.prepare(
      `UPDATE standard_resources SET
         status = 'FORA_DE_SERVICO',
         out_of_service_reason = ?,
         out_of_service_at = ?,
         out_of_service_by = ?
       WHERE id = ?`
    ).run(reason, nowIso, auth.user.name, numId);

    // Libera reservas futuras para impedir uso inadvertido
    db.prepare('DELETE FROM standard_reservations WHERE standard_id = ? AND reservation_date >= ?').run(
      numId,
      today
    );

    const impact = computeStandardImpact(db, numId, body.since_date || null);

    logAudit(db, {
      entityType: 'STANDARD',
      entityId: numId,
      entityCode: tag,
      action: 'STATUS_CHANGED',
      actorName: auth.user.name,
      fieldChanged: 'status',
      oldValue: String(existing.status),
      newValue: 'FORA_DE_SERVICO',
      summary: `Padrão ${tag} colocado FORA DE SERVIÇO (§6.4.9). Motivo: ${reason}. Impacto identificado: ${impact.affectedOrders.length} O.S. e ${impact.affectedCertificates.length} certificado(s).`,
    });

    let createdFnc: Record<string, unknown> | null = null;
    if (body.open_fnc) {
      const fncNumber = nextDocumentNumber(db, 'FNC');
      const info = db
        .prepare(
          `INSERT INTO non_conformities (
            number, source, standard_id, title, description, impact_analysis,
            affected_os_json, affected_certs_json, immediate_action, suspend_service, opened_by
          ) VALUES (?, 'PADRAO_FORA_SERVICO', ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          fncNumber,
          numId,
          `Padrão ${tag} (${existing.name}) colocado fora de serviço (§6.4.9)`,
          reason,
          `Análise de impacto desde ${impact.sinceDate || 'início do histórico'}: ${impact.affectedOrders.length} O.S. e ${impact.affectedCertificates.length} certificado(s) utilizaram o padrão ${tag}.`,
          JSON.stringify(impact.affectedOrders),
          JSON.stringify(impact.affectedCertificates),
          `Padrão ${tag} segregado em quarentena (FORA_DE_SERVICO) e bloqueado para novas O.S. e reservas.`,
          auth.user.name
        );
      const fncId = Number(info.lastInsertRowid);
      createdFnc = db.prepare('SELECT * FROM non_conformities WHERE id = ?').get(fncId) as Record<
        string,
        unknown
      >;
      logAudit(db, {
        entityType: 'FNC',
        entityId: fncId,
        entityCode: fncNumber,
        action: 'CREATED',
        actorName: auth.user.name,
        summary: `FNC ${fncNumber} (§7.10) aberta automaticamente pelo bloqueio do padrão ${tag} (${impact.affectedOrders.length} O.S. / ${impact.affectedCertificates.length} cert. afetados).`,
      });
    }

    return NextResponse.json({ ok: true, impact, createdFnc });
  }

  // 3. Abrir FNC (§7.10) a partir da análise de impacto do padrão
  if (body.action === 'open_fnc') {
    const impact = computeStandardImpact(db, numId, body.since_date || null);
    const fncNumber = nextDocumentNumber(db, 'FNC');
    const description =
      String(body.description || existing.out_of_service_reason || '').trim() ||
      `Trabalho não conforme associado ao padrão ${tag}.`;

    const info = db
      .prepare(
        `INSERT INTO non_conformities (
          number, source, standard_id, title, description, impact_analysis,
          affected_os_json, affected_certs_json, immediate_action, suspend_service, opened_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        fncNumber,
        body.source || 'PADRAO_FORA_SERVICO',
        numId,
        body.title || `Impacto metrológico do padrão ${tag} (§6.4.9 / §7.10)`,
        description,
        `Período analisado: desde ${impact.sinceDate || 'início'}. O.S. afetadas: ${impact.affectedOrders.length}. Certificados afetados: ${impact.affectedCertificates.length}.`,
        JSON.stringify(impact.affectedOrders),
        JSON.stringify(impact.affectedCertificates),
        body.immediate_action || `Retenção/revisão dos certificados emitidos com ${tag}.`,
        body.suspend_service !== undefined ? (body.suspend_service ? 1 : 0) : 1,
        auth.user.name
      );

    const fncId = Number(info.lastInsertRowid);
    logAudit(db, {
      entityType: 'FNC',
      entityId: fncId,
      entityCode: fncNumber,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `FNC ${fncNumber} aberta para análise de impacto do padrão ${tag} (${impact.affectedOrders.length} O.S. / ${impact.affectedCertificates.length} cert.).`,
    });

    const fnc = db.prepare('SELECT * FROM non_conformities WHERE id = ?').get(fncId);
    return NextResponse.json({ ok: true, fnc }, { status: 201 });
  }

  // 4. Retornar padrão ao serviço (§6.4.9 — exige validade em dia)
  if (body.action === 'return_to_service') {
    const validUntil = body.valid_until || existing.valid_until;
    const today = new Date().toISOString().slice(0, 10);
    if (validUntil && String(validUntil).slice(0, 10) < today) {
      return NextResponse.json(
        { error: 'Não é possível retornar o padrão ao serviço com certificado vencido. Atualize a nova validade primeiro.' },
        { status: 422 }
      );
    }
    db.prepare(
      `UPDATE standard_resources SET
         status = 'DISPONIVEL',
         certificate_number = COALESCE(?, certificate_number),
         valid_until = COALESCE(?, valid_until),
         out_of_service_reason = NULL
       WHERE id = ?`
    ).run(body.certificate_number || null, validUntil || null, numId);

    logAudit(db, {
      entityType: 'STANDARD',
      entityId: numId,
      entityCode: tag,
      action: 'STATUS_CHANGED',
      actorName: auth.user.name,
      fieldChanged: 'status',
      oldValue: String(existing.status),
      newValue: 'DISPONIVEL',
      summary: `Padrão ${tag} verificado e liberado para retorno ao serviço (§6.4.9).`,
    });
    return NextResponse.json({ ok: true });
  }

  // 5. Atualização dos dados completos ISO 17025 (§6.4 / §6.5)
  db.prepare(
    `UPDATE standard_resources SET
      name = ?, sector = ?, range_text = ?, certificate_number = ?, valid_until = ?, status = ?,
      manufacturer = ?, model = ?, serial_number = ?, firmware_version = ?,
      calibrating_lab = ?, rbc_accreditation_code = ?, traceability_statement = ?,
      expanded_uncertainty = ?, coverage_factor_k = ?, uncertainty_unit = ?,
      correction_notes = ?, acceptance_criteria = ?, maintenance_plan = ?, next_check_date = ?
     WHERE id = ?`
  ).run(
    body.name ?? existing.name,
    body.sector ?? existing.sector,
    body.range_text !== undefined ? body.range_text : existing.range_text,
    body.certificate_number !== undefined ? body.certificate_number : existing.certificate_number,
    body.valid_until !== undefined ? body.valid_until : existing.valid_until,
    body.status ?? existing.status,
    body.manufacturer !== undefined ? body.manufacturer : existing.manufacturer,
    body.model !== undefined ? body.model : existing.model,
    body.serial_number !== undefined ? body.serial_number : existing.serial_number,
    body.firmware_version !== undefined ? body.firmware_version : existing.firmware_version,
    body.calibrating_lab !== undefined ? body.calibrating_lab : existing.calibrating_lab,
    body.rbc_accreditation_code !== undefined ? body.rbc_accreditation_code : existing.rbc_accreditation_code,
    body.traceability_statement !== undefined ? body.traceability_statement : existing.traceability_statement,
    body.expanded_uncertainty !== undefined ? body.expanded_uncertainty : existing.expanded_uncertainty,
    body.coverage_factor_k !== undefined ? body.coverage_factor_k : existing.coverage_factor_k,
    body.uncertainty_unit !== undefined ? body.uncertainty_unit : existing.uncertainty_unit,
    body.correction_notes !== undefined ? body.correction_notes : existing.correction_notes,
    body.acceptance_criteria !== undefined ? body.acceptance_criteria : existing.acceptance_criteria,
    body.maintenance_plan !== undefined ? body.maintenance_plan : existing.maintenance_plan,
    body.next_check_date !== undefined ? body.next_check_date : existing.next_check_date,
    numId
  );

  logAudit(db, {
    entityType: 'STANDARD',
    entityId: numId,
    entityCode: tag,
    action: 'UPDATED',
    actorName: auth.user.name,
    summary: `Ficha metrológica (§6.4 / §6.5) do padrão ${tag} atualizada.`,
  });

  const updated = db.prepare('SELECT * FROM standard_resources WHERE id = ?').get(numId);
  return NextResponse.json({ ok: true, standard: updated });
}
