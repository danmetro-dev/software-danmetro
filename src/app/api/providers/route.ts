import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'providers:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const providerType = (req.nextUrl.searchParams.get('type') || '').trim();
  const status = (req.nextUrl.searchParams.get('status') || '').trim();

  const conds: string[] = [];
  const params: string[] = [];
  if (q) {
    conds.push('(code LIKE ? OR name LIKE ? OR cnpj LIKE ? OR accreditation_code LIKE ? OR scope_services LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (providerType) {
    conds.push('provider_type = ?');
    params.push(providerType);
  }
  if (status) {
    conds.push('qualification_status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const providers = db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(*) FROM provider_evaluations pe WHERE pe.provider_id = p.id) as evaluations_count
       FROM external_providers p
       ${where}
       ORDER BY CASE WHEN p.qualification_status = 'QUALIFICADO' THEN 0 WHEN p.qualification_status = 'CONDICIONAL' THEN 1 WHEN p.qualification_status = 'EM_AVALIACAO' THEN 2 ELSE 3 END, p.name ASC`
    )
    .all(...params);

  const evaluations = db
    .prepare(
      `SELECT pe.*,
              ep.code as provider_code, ep.name as provider_name, ep.accreditation_code,
              sr.tag as standard_tag, sr.name as standard_name,
              so.number as os_number
       FROM provider_evaluations pe
       JOIN external_providers ep ON ep.id = pe.provider_id
       LEFT JOIN standard_resources sr ON sr.id = pe.standard_id
       LEFT JOIN service_orders so ON so.id = pe.service_order_id
       ORDER BY pe.eval_date DESC, pe.id DESC LIMIT 120`
    )
    .all();

  const standards = db
    .prepare('SELECT id, tag, name, sector, certificate_number, valid_until FROM standard_resources ORDER BY tag ASC')
    .all();

  const orders = db
    .prepare(
      `SELECT so.id, so.number, so.sector, c.trade_name as customer_trade_name, c.legal_name as customer_name
       FROM service_orders so
       JOIN customers c ON c.id = so.customer_id
       WHERE so.status NOT IN ('CAN', 'EXC')
       ORDER BY so.id DESC LIMIT 60`
    )
    .all();

  const today = new Date().toISOString().slice(0, 10);
  const allProviders = db
    .prepare('SELECT qualification_status, next_reevaluation_date FROM external_providers')
    .all() as Array<{ qualification_status: string; next_reevaluation_date: string | null }>;

  const summary = {
    total: allProviders.length,
    qualified: allProviders.filter((p) => p.qualification_status === 'QUALIFICADO').length,
    conditionalOrBlocked: allProviders.filter(
      (p) => p.qualification_status === 'CONDICIONAL' || p.qualification_status === 'BLOQUEADO'
    ).length,
    reevalDue: allProviders.filter(
      (p) => p.next_reevaluation_date && p.next_reevaluation_date.slice(0, 10) <= today
    ).length,
    totalEvaluations: evaluations.length,
  };

  return NextResponse.json({ providers, evaluations, standards, orders, summary });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'providers:manage');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const action = String(body.action || 'create_provider');

  if (action === 'add_evaluation') {
    const providerId = Number(body.provider_id || 0);
    if (!providerId) {
      return NextResponse.json({ error: 'Selecione o provedor externo (§6.6).' }, { status: 400 });
    }
    const prov = db
      .prepare('SELECT id, code, name, qualification_status FROM external_providers WHERE id = ?')
      .get(providerId) as { id: number; code: string; name: string; qualification_status: string } | undefined;
    if (!prov) {
      return NextResponse.json({ error: 'Provedor não encontrado.' }, { status: 404 });
    }

    const qScore = Math.max(0, Math.min(100, Number(body.score_quality ?? 100)));
    const dScore = Math.max(0, Math.min(100, Number(body.score_deadline ?? 100)));
    const docScore = Math.max(0, Math.min(100, Number(body.score_documentation ?? 100)));
    const overall = Math.round(((qScore + dScore + docScore) / 3) * 10) / 10;
    const evalDate = String(body.eval_date || new Date().toISOString().slice(0, 10));
    const decision = String(body.decision || (overall >= 80 ? 'APROVADO' : overall >= 60 ? 'APROVADO_COM_RESSALVA' : 'REPROVADO'));
    const approvedForUse = decision === 'REPROVADO' ? 0 : body.approved_for_use !== undefined ? (body.approved_for_use ? 1 : 0) : 1;

    const info = db
      .prepare(
        `INSERT INTO provider_evaluations (
          provider_id, eval_type, eval_date, reference_doc, standard_id, service_order_id,
          score_quality, score_deadline, score_documentation, overall_score,
          approved_for_use, decision, actions_taken, evaluator_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        providerId,
        String(body.eval_type || 'RECEBIMENTO_CERTIFICADO'),
        evalDate,
        body.reference_doc ? String(body.reference_doc).trim() : null,
        body.standard_id ? Number(body.standard_id) : null,
        body.service_order_id ? Number(body.service_order_id) : null,
        qScore,
        dScore,
        docScore,
        overall,
        approvedForUse,
        decision,
        body.actions_taken ? String(body.actions_taken).trim() : null,
        auth.user.name
      );

    // Recalcula média e status do provedor automaticamente (§6.6.2 b/d)
    const avgRow = db
      .prepare('SELECT AVG(overall_score) as avg_score FROM provider_evaluations WHERE provider_id = ?')
      .get(providerId) as { avg_score?: number };
    const avgScore = Math.round(Number(avgRow?.avg_score ?? overall) * 10) / 10;

    const nextReeval = new Date(`${evalDate.slice(0, 10)}T00:00:00`);
    nextReeval.setFullYear(nextReeval.getFullYear() + 1);
    const nextReevalIso = Number.isNaN(nextReeval.getTime()) ? null : nextReeval.toISOString().slice(0, 10);

    let nextQualStatus = prov.qualification_status;
    if (decision === 'REPROVADO' || avgScore < 65) {
      nextQualStatus = 'CONDICIONAL';
    } else if (prov.qualification_status === 'EM_AVALIACAO' && decision === 'APROVADO') {
      nextQualStatus = 'QUALIFICADO';
    }

    db.prepare(
      `UPDATE external_providers SET
         average_score = ?,
         last_evaluation_date = ?,
         next_reevaluation_date = COALESCE(?, next_reevaluation_date),
         qualification_status = ?,
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(avgScore, evalDate, nextReevalIso, nextQualStatus, providerId);

    const evalId = Number(info.lastInsertRowid);
    logAudit(db, {
      entityType: 'PROVIDER',
      entityId: providerId,
      entityCode: prov.code,
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Avaliação §6.6.2 (${body.eval_type || 'RECEBIMENTO_CERTIFICADO'}) de ${prov.name}: nota ${overall}% (${decision})${
        body.reference_doc ? ` • Ref: ${body.reference_doc}` : ''
      }.`,
    });

    const created = db.prepare('SELECT * FROM provider_evaluations WHERE id = ?').get(evalId);
    return NextResponse.json({ evaluation: created, averageScore: avgScore, qualificationStatus: nextQualStatus }, { status: 201 });
  }

  // Default: create_provider (§6.6)
  const name = String(body.name || '').trim();
  const scope = String(body.scope_services || '').trim();
  if (!name || !scope) {
    return NextResponse.json(
      { error: 'Informe o nome do provedor externo e o escopo de produtos/serviços (§6.6.3 a).' },
      { status: 400 }
    );
  }

  const countRow = db.prepare('SELECT COUNT(*) as c FROM external_providers').get() as { c: number };
  const code = String(body.code || `PRV-${String(countRow.c + 1).padStart(3, '0')}`)
    .trim()
    .toUpperCase();

  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const defaultReeval = nextYear.toISOString().slice(0, 10);

  const info = db
    .prepare(
      `INSERT INTO external_providers (
        code, name, cnpj, provider_type, accreditation_code, accreditation_body,
        scope_services, acceptance_criteria, competence_requirements,
        contact_name, contact_email, contact_phone, qualification_status,
        last_evaluation_date, next_reevaluation_date, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      name,
      body.cnpj ? String(body.cnpj).trim() : null,
      String(body.provider_type || 'LAB_CALIBRACAO_RBC'),
      body.accreditation_code ? String(body.accreditation_code).trim() : null,
      body.accreditation_body ? String(body.accreditation_body).trim() : 'Cgcre/Inmetro',
      scope,
      body.acceptance_criteria ? String(body.acceptance_criteria).trim() : null,
      body.competence_requirements ? String(body.competence_requirements).trim() : null,
      body.contact_name ? String(body.contact_name).trim() : null,
      body.contact_email ? String(body.contact_email).trim() : null,
      body.contact_phone ? String(body.contact_phone).trim() : null,
      String(body.qualification_status || 'EM_AVALIACAO'),
      today,
      body.next_reevaluation_date || defaultReeval,
      body.notes ? String(body.notes).trim() : null
    );

  const provId = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'PROVIDER',
    entityId: provId,
    entityCode: code,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Provedor externo ${code} — ${name} (${body.provider_type || 'LAB_CALIBRACAO_RBC'}) cadastrado (§6.6).`,
  });

  const created = db.prepare('SELECT * FROM external_providers WHERE id = ?').get(provId);
  return NextResponse.json({ provider: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'providers:manage');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const id = Number(body.id || 0);
  if (!id) return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });

  const existing = db.prepare('SELECT * FROM external_providers WHERE id = ?').get(id) as
    | Record<string, string | number | null>
    | undefined;
  if (!existing) return NextResponse.json({ error: 'Provedor não encontrado.' }, { status: 404 });

  const newStatus = String(body.qualification_status ?? existing.qualification_status);
  db.prepare(
    `UPDATE external_providers SET
       qualification_status = ?,
       accreditation_code = ?,
       acceptance_criteria = ?,
       competence_requirements = ?,
       next_reevaluation_date = ?,
       notes = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    newStatus,
    body.accreditation_code !== undefined
      ? body.accreditation_code != null
        ? String(body.accreditation_code)
        : null
      : existing.accreditation_code,
    body.acceptance_criteria !== undefined
      ? body.acceptance_criteria != null
        ? String(body.acceptance_criteria)
        : null
      : existing.acceptance_criteria,
    body.competence_requirements !== undefined
      ? body.competence_requirements != null
        ? String(body.competence_requirements)
        : null
      : existing.competence_requirements,
    body.next_reevaluation_date !== undefined
      ? body.next_reevaluation_date != null
        ? String(body.next_reevaluation_date)
        : null
      : existing.next_reevaluation_date,
    body.notes !== undefined
      ? body.notes != null
        ? String(body.notes)
        : null
      : existing.notes,
    id
  );

  logAudit(db, {
    entityType: 'PROVIDER',
    entityId: id,
    entityCode: String(existing.code),
    action: newStatus !== existing.qualification_status ? 'STATUS_CHANGED' : 'UPDATED',
    actorName: auth.user.name,
    fieldChanged: newStatus !== existing.qualification_status ? 'qualification_status' : null,
    oldValue: newStatus !== existing.qualification_status ? String(existing.qualification_status) : null,
    newValue: newStatus !== existing.qualification_status ? newStatus : null,
    summary: `Provedor externo ${existing.code} (${existing.name}) atualizado para ${newStatus} (§6.6).`,
  });

  return NextResponse.json({ ok: true });
}
