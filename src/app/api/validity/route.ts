import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextDocumentNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { calculateNormalizedErrorEn } from '@/lib/iso17025';
import { parsePtNumber } from '@/lib/gum';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'validity:view');
  if (error) return error;

  const db = getDb();
  const standardIdParam = req.nextUrl.searchParams.get('standardId');

  const standards = db
    .prepare('SELECT id, tag, name, sector, range_text, certificate_number, valid_until, status FROM standard_resources ORDER BY tag ASC')
    .all();

  const controlChecks = standardIdParam
    ? db
        .prepare(
          `SELECT sic.*, sr.tag as standard_tag, sr.name as standard_name, sr.sector as standard_sector
           FROM standard_intermediate_checks sic
           JOIN standard_resources sr ON sr.id = sic.standard_id
           WHERE sic.standard_id = ?
           ORDER BY sic.check_date ASC, sic.id ASC`
        )
        .all(Number(standardIdParam))
    : db
        .prepare(
          `SELECT sic.*, sr.tag as standard_tag, sr.name as standard_name, sr.sector as standard_sector
           FROM standard_intermediate_checks sic
           JOIN standard_resources sr ON sr.id = sic.standard_id
           ORDER BY sic.check_date ASC, sic.id ASC`
        )
        .all();

  const proficiencyTests = db
    .prepare(
      `SELECT pt.*, nc.number as fnc_number, nc.status as fnc_status
       FROM proficiency_tests pt
       LEFT JOIN non_conformities nc ON nc.id = pt.non_conformity_id
       ORDER BY pt.round_date DESC, pt.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const plans = db
    .prepare(
      `SELECT vp.*, sr.tag as standard_tag, sr.name as standard_name
       FROM validity_monitoring_plans vp
       LEFT JOIN standard_resources sr ON sr.id = vp.standard_id
       ORDER BY vp.year DESC, vp.code ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const providers = db
    .prepare(
      `SELECT id, code, name, accreditation_code
       FROM external_providers
       WHERE provider_type IN ('PROVEDOR_EP', 'LAB_CALIBRACAO_RBC', 'LAB_TERCEIRIZADO')
       ORDER BY name ASC`
    )
    .all();

  const allChecks = controlChecks as Array<Record<string, unknown>>;
  const outOfLimitChecks = allChecks.filter(
    (c) => c.result === 'NAO_CONFORME' || c.result === 'ALERTA'
  ).length;
  const totalEp = proficiencyTests.length;
  const unsatisfactoryEp = proficiencyTests.filter((p) => p.result === 'INSATISFATORIO').length;
  const satisfactoryRate =
    totalEp > 0 ? Math.round(((totalEp - unsatisfactoryEp) / totalEp) * 1000) / 10 : 100;

  const today = new Date().toISOString().slice(0, 10);
  const overduePlans = plans.filter(
    (p) => p.next_due_date && String(p.next_due_date).slice(0, 10) < today && p.last_status !== 'CONFORME'
  ).length;

  return NextResponse.json({
    standards,
    controlChecks,
    proficiencyTests,
    plans,
    providers,
    summary: {
      totalChecks: allChecks.length,
      outOfLimitChecks,
      totalEp,
      unsatisfactoryEp,
      satisfactoryRate,
      activePlans: plans.length,
      overduePlans,
    },
  });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'validity:manage');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const action = String(body.action || 'add_proficiency_test');

  if (action === 'add_control_point') {
    const standardId = Number(body.standard_id || 0);
    if (!standardId) {
      return NextResponse.json({ error: 'Selecione o padrão de referência (§7.7.1 d).' }, { status: 400 });
    }
    const std = db
      .prepare('SELECT id, tag, name FROM standard_resources WHERE id = ?')
      .get(standardId) as { id: number; tag: string; name: string } | undefined;
    if (!std) return NextResponse.json({ error: 'Padrão não encontrado.' }, { status: 404 });

    const readingsRaw = String(body.readings_text || '')
      .split(/[;\s]+/)
      .map((s) => parsePtNumber(s))
      .filter((n): n is number => n !== null);
    if (readingsRaw.length === 0) {
      return NextResponse.json(
        { error: 'Informe ao menos uma leitura numérica para o ponto da Carta de Controle.' },
        { status: 400 }
      );
    }

    const mean = readingsRaw.reduce((a, b) => a + b, 0) / readingsRaw.length;
    const stdDev =
      readingsRaw.length > 1
        ? Math.sqrt(
            readingsRaw.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (readingsRaw.length - 1)
          )
        : 0;

    const limLower = parsePtNumber(body.limit_lower);
    const limUpper = parsePtNumber(body.limit_upper);
    let result = 'CONFORME';
    if (
      (limLower !== null && mean < limLower) ||
      (limUpper !== null && mean > limUpper)
    ) {
      result = 'NAO_CONFORME';
    } else if (limLower !== null && limUpper !== null && limUpper > limLower) {
      const center = (limLower + limUpper) / 2;
      const halfRange = (limUpper - limLower) / 2;
      if (Math.abs(mean - center) >= halfRange * 0.8) {
        result = 'ALERTA';
      }
    }

    const checkDate = String(body.check_date || new Date().toISOString().slice(0, 10));
    const info = db
      .prepare(
        `INSERT INTO standard_intermediate_checks (
          standard_id, check_date, reference_used, visual_condition, readings_json,
          mean_value, std_dev, limit_lower, limit_upper, result, performed_by, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        standardId,
        checkDate,
        body.reference_used ? String(body.reference_used).trim() : 'Padrão de checagem',
        body.visual_condition ? String(body.visual_condition).trim() : 'Sem avarias aparentes',
        JSON.stringify(readingsRaw),
        Math.round(mean * 10000) / 10000,
        Math.round(stdDev * 10000) / 10000,
        limLower,
        limUpper,
        result,
        auth.user.name,
        body.notes ? String(body.notes).trim() : null
      );

    db.prepare('UPDATE standard_resources SET last_check_date = ? WHERE id = ?').run(checkDate, standardId);

    const checkId = Number(info.lastInsertRowid);
    logAudit(db, {
      entityType: 'VALIDITY',
      entityId: checkId,
      entityCode: std.tag,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `Ponto de Carta de Controle (§7.7.1 d) gravado para ${std.tag}: média ${mean.toFixed(4)} (${result}).`,
    });

    return NextResponse.json({ ok: true, id: checkId, mean, stdDev, result }, { status: 201 });
  }

  if (action === 'open_fnc_from_ep') {
    const epId = Number(body.proficiency_test_id || 0);
    const ep = db.prepare('SELECT * FROM proficiency_tests WHERE id = ?').get(epId) as
      | Record<string, unknown>
      | undefined;
    if (!ep) return NextResponse.json({ error: 'Ensaio de proficiência não encontrado.' }, { status: 404 });
    if (ep.non_conformity_id) {
      return NextResponse.json({ error: 'Este EP já possui FNC aberta.' }, { status: 409 });
    }

    const fncNum = nextDocumentNumber(db, 'FNC');
    const fncInfo = db
      .prepare(
        `INSERT INTO non_conformities (
          number, source, title, description, impact_analysis,
          immediate_action, suspend_service, corrective_action_required, status, opened_by
        ) VALUES (?, 'ENSAIO_PROFICIENCIA', ?, ?, ?, ?, 0, 1, 'ABERTA', ?)`
      )
      .run(
        fncNum,
        `EP Insatisfatório ${ep.code} (${ep.sector} — En = ${ep.en_value})`,
        `Resultado fora do critério |En| ≤ 1,00 no programa "${ep.program_name}" (${ep.measurand}): x_lab = ${ep.lab_value} ± ${ep.lab_uncertainty} ${ep.unit} vs x_ref = ${ep.ref_value} ± ${ep.ref_uncertainty} ${ep.unit} (En = ${ep.en_value}).`,
        'Avaliar impacto sobre calibrações recentes na grandeza e revisar balanço de incerteza e padrões utilizados (§7.7.3 / §7.10).',
        String(ep.action_plan || 'Investigar causa raiz, realizar checagem intermediária e reavaliar método antes de liberar novos certificados.'),
        auth.user.name
      );

    const fncId = Number(fncInfo.lastInsertRowid);
    db.prepare('UPDATE proficiency_tests SET non_conformity_id = ? WHERE id = ?').run(fncId, epId);

    logAudit(db, {
      entityType: 'FNC',
      entityId: fncId,
      entityCode: fncNum,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `FNC ${fncNum} aberta automaticamente a partir do EP insatisfatório ${ep.code} (En = ${ep.en_value} — §7.7.3).`,
    });

    return NextResponse.json({ ok: true, fncId, fncNumber: fncNum }, { status: 201 });
  }

  if (action === 'create_plan') {
    const title = String(body.title || '').trim();
    const sector = String(body.sector || '').trim();
    if (!title || !sector) {
      return NextResponse.json(
        { error: 'Informe o título e o setor da atividade de monitoramento (§7.7.1).' },
        { status: 400 }
      );
    }
    const countRow = db.prepare('SELECT COUNT(*) as c FROM validity_monitoring_plans').get() as { c: number };
    const code = String(body.code || `PGV-${String(countRow.c + 1).padStart(2, '0')}`)
      .trim()
      .toUpperCase();
    const year = Number(body.year || new Date().getFullYear());

    const info = db
      .prepare(
        `INSERT INTO validity_monitoring_plans (
          code, year, sector, method_type, title, standard_id, frequency,
          acceptance_criteria, responsible_name, next_due_date, last_status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NO_PRAZO', ?)`
      )
      .run(
        code,
        year,
        sector,
        String(body.method_type || 'CARTA_CONTROLE'),
        title,
        body.standard_id ? Number(body.standard_id) : null,
        String(body.frequency || 'Mensal'),
        String(body.acceptance_criteria || 'Conforme limites da carta de controle / |En| ≤ 1,00'),
        String(body.responsible_name || auth.user.name),
        body.next_due_date || null,
        body.notes ? String(body.notes).trim() : null
      );

    const planId = Number(info.lastInsertRowid);
    logAudit(db, {
      entityType: 'VALIDITY',
      entityId: planId,
      entityCode: code,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `Atividade ${code} adicionada ao Plano de Garantia da Validade (§7.7.1): ${title}.`,
    });

    return NextResponse.json({ ok: true, id: planId, code }, { status: 201 });
  }

  // Default: add_proficiency_test (§7.7.2)
  const programName = String(body.program_name || '').trim();
  const measurand = String(body.measurand || '').trim();
  const labValue = parsePtNumber(body.lab_value);
  const labU = parsePtNumber(body.lab_uncertainty);
  const refValue = parsePtNumber(body.ref_value);
  const refU = parsePtNumber(body.ref_uncertainty);

  if (!programName || !measurand || labValue === null || labU === null || refValue === null || refU === null) {
    return NextResponse.json(
      { error: 'Preencha programa, mensurando e os 4 valores numéricos (x_lab, U_lab, x_ref, U_ref) para cálculo de En (§7.7.2).' },
      { status: 400 }
    );
  }

  const { en, result } = calculateNormalizedErrorEn(labValue, labU, refValue, refU);
  const code = nextDocumentNumber(db, 'EP');
  const zScore = parsePtNumber(body.z_score);

  let providerName = String(body.provider_name || '').trim();
  const providerId = body.provider_id ? Number(body.provider_id) : null;
  if (providerId && !providerName) {
    const prov = db.prepare('SELECT name FROM external_providers WHERE id = ?').get(providerId) as
      | { name: string }
      | undefined;
    if (prov) providerName = prov.name;
  }
  if (!providerName) providerName = 'Provedor Externo de EP';

  let fncId: number | null = null;
  let fncNumber: string | null = null;

  if (result === 'INSATISFATORIO' && body.auto_open_fnc !== false) {
    fncNumber = nextDocumentNumber(db, 'FNC');
    const fncInfo = db
      .prepare(
        `INSERT INTO non_conformities (
          number, source, title, description, impact_analysis,
          immediate_action, suspend_service, corrective_action_required, status, opened_by
        ) VALUES (?, 'ENSAIO_PROFICIENCIA', ?, ?, ?, ?, 0, 1, 'ABERTA', ?)`
      )
      .run(
        fncNumber,
        `EP Insatisfatório ${code} (${body.sector || 'Geral'} — En = ${en})`,
        `Resultado fora do critério |En| ≤ 1,00 no programa "${programName}" (${measurand}): x_lab = ${labValue} ± ${labU} ${body.unit || ''} vs x_ref = ${refValue} ± ${refU} ${body.unit || ''} (En = ${en}).`,
        'Avaliar impacto em resultados anteriores na grandeza e evitar relato de resultados incorretos (§7.7.3).',
        String(body.action_plan || 'Investigar causa raiz, conferir padrões e repetir comparação.'),
        auth.user.name
      );
    fncId = Number(fncInfo.lastInsertRowid);

    logAudit(db, {
      entityType: 'FNC',
      entityId: fncId,
      entityCode: fncNumber,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `FNC ${fncNumber} aberta automaticamente por EP insatisfatório ${code} (En = ${en} — §7.7.3).`,
    });
  }

  const info = db
    .prepare(
      `INSERT INTO proficiency_tests (
        code, program_name, comparison_type, provider_id, provider_name,
        sector, measurand, unit, round_date, lab_value, lab_uncertainty,
        ref_value, ref_uncertainty, en_value, z_score, result,
        non_conformity_id, responsible_name, action_plan, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      programName,
      String(body.comparison_type || 'ENSAIO_PROFICIENCIA'),
      providerId,
      providerName,
      String(body.sector || 'Temperatura e Umidade'),
      measurand,
      String(body.unit || ''),
      String(body.round_date || new Date().toISOString().slice(0, 10)),
      labValue,
      labU,
      refValue,
      refU,
      en,
      zScore,
      result,
      fncId,
      String(body.responsible_name || auth.user.name),
      body.action_plan ? String(body.action_plan).trim() : null,
      body.notes ? String(body.notes).trim() : null
    );

  const epId = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'VALIDITY',
    entityId: epId,
    entityCode: code,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Ensaio de Proficiência ${code} (${programName}) registrado: En = ${en} (${result})${
      fncNumber ? ` → FNC ${fncNumber} aberta (§7.7.3)` : ''
    }.`,
  });

  return NextResponse.json({ ok: true, id: epId, code, en, result, fncNumber }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'validity:manage');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const id = Number(body.id || 0);
  if (!id) return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });

  const plan = db.prepare('SELECT * FROM validity_monitoring_plans WHERE id = ?').get(id) as
    | Record<string, string | number | null>
    | undefined;
  if (!plan) return NextResponse.json({ error: 'Atividade do plano não encontrada.' }, { status: 404 });

  const today = new Date().toISOString().slice(0, 10);
  const nextStatus = String(body.last_status || 'CONFORME');
  db.prepare(
    `UPDATE validity_monitoring_plans SET
       last_executed_date = ?,
       next_due_date = ?,
       last_status = ?,
       notes = ?
     WHERE id = ?`
  ).run(
    body.last_executed_date ? String(body.last_executed_date) : today,
    body.next_due_date !== undefined
      ? body.next_due_date != null
        ? String(body.next_due_date)
        : null
      : plan.next_due_date,
    nextStatus,
    body.notes !== undefined
      ? body.notes != null
        ? String(body.notes)
        : null
      : plan.notes,
    id
  );

  logAudit(db, {
    entityType: 'VALIDITY',
    entityId: id,
    entityCode: String(plan.code),
    action: 'UPDATED',
    actorName: auth.user.name,
    summary: `Execução do plano ${plan.code} (${plan.title}) atualizada para ${nextStatus} (§7.7.1).`,
  });

  return NextResponse.json({ ok: true });
}
