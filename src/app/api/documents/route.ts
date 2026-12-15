import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'documents:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const category = (req.nextUrl.searchParams.get('category') || '').trim();
  const status = (req.nextUrl.searchParams.get('status') || '').trim();
  const documentId = req.nextUrl.searchParams.get('documentId');

  if (documentId) {
    const docId = Number(documentId);
    const document = db
      .prepare('SELECT * FROM controlled_documents WHERE id = ?')
      .get(docId);
    if (!document) {
      return NextResponse.json({ error: 'Documento não encontrado.' }, { status: 404 });
    }
    const revisions = db
      .prepare('SELECT * FROM document_revisions WHERE document_id = ? ORDER BY revision DESC, id DESC')
      .all(docId);
    const validations = db
      .prepare('SELECT * FROM method_validations WHERE document_id = ? ORDER BY validation_date DESC, id DESC')
      .all(docId);
    const deviations = db
      .prepare(
        `SELECT md.*, so.number as os_number
         FROM method_deviations md
         LEFT JOIN service_orders so ON so.id = md.service_order_id
         WHERE md.document_id = ?
         ORDER BY md.id DESC`
      )
      .all(docId);
    return NextResponse.json({ document, revisions, validations, deviations });
  }

  const conds: string[] = [];
  const params: string[] = [];
  if (q) {
    conds.push('(code LIKE ? OR title LIKE ? OR sector LIKE ? OR external_reference LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (category) {
    conds.push('doc_category = ?');
    params.push(category);
  }
  if (status) {
    conds.push('status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const documents = db
    .prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM method_validations mv WHERE mv.document_id = d.id) as validations_count,
              (SELECT COUNT(*) FROM document_revisions dr WHERE dr.document_id = d.id) as revisions_count
       FROM controlled_documents d
       ${where}
       ORDER BY CASE WHEN d.status = 'VIGENTE' THEN 0 WHEN d.status = 'ELABORACAO' THEN 1 ELSE 2 END, d.code ASC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const validations = db
    .prepare(
      `SELECT mv.*, d.code as doc_code, d.title as doc_title, d.sector as doc_sector, d.revision as current_doc_revision
       FROM method_validations mv
       JOIN controlled_documents d ON d.id = mv.document_id
       ORDER BY mv.validation_date DESC, mv.id DESC`
    )
    .all();

  const deviations = db
    .prepare(
      `SELECT md.*, so.number as os_number, d.title as doc_title
       FROM method_deviations md
       LEFT JOIN service_orders so ON so.id = md.service_order_id
       LEFT JOIN controlled_documents d ON d.id = md.document_id
       ORDER BY md.id DESC`
    )
    .all();

  const orders = db
    .prepare(
      `SELECT so.id, so.number, so.sector, c.trade_name as customer_trade_name, c.legal_name as customer_name
       FROM service_orders so
       JOIN customers c ON c.id = so.customer_id
       WHERE so.status NOT IN ('CAN', 'EXC')
       ORDER BY so.id DESC LIMIT 80`
    )
    .all();

  const today = new Date().toISOString().slice(0, 10);
  const allDocs = db.prepare('SELECT status, next_review_date FROM controlled_documents').all() as Array<{
    status: string;
    next_review_date: string | null;
  }>;

  const summary = {
    vigente: allDocs.filter((d) => d.status === 'VIGENTE').length,
    elaboracao: allDocs.filter((d) => d.status === 'ELABORACAO').length,
    obsoleto: allDocs.filter((d) => d.status === 'OBSOLETO').length,
    reviewDue: allDocs.filter(
      (d) => d.status === 'VIGENTE' && d.next_review_date && d.next_review_date.slice(0, 10) <= today
    ).length,
    totalValidations: validations.length,
    totalDeviations: deviations.length,
  };

  return NextResponse.json({ documents, validations, deviations, orders, summary });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'documents:manage');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const action = String(body.action || 'create_document');

  if (action === 'add_validation') {
    const docId = Number(body.document_id || 0);
    if (!docId || !String(body.validity_statement || '').trim()) {
      return NextResponse.json(
        { error: 'Selecione o método (documento) e preencha a declaração de validade (§7.2.2.4).' },
        { status: 400 }
      );
    }
    const doc = db
      .prepare('SELECT id, code, revision FROM controlled_documents WHERE id = ?')
      .get(docId) as { id: number; code: string; revision: number } | undefined;
    if (!doc) {
      return NextResponse.json({ error: 'Documento não encontrado.' }, { status: 404 });
    }

    const info = db
      .prepare(
        `INSERT INTO method_validations (
          document_id, record_kind, document_revision, validation_date, technique,
          requirements_spec, performance_params, results_summary, validity_statement,
          conclusion, responsible_name, approved_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        docId,
        String(body.record_kind || 'VERIFICACAO'),
        doc.revision,
        String(body.validation_date || new Date().toISOString().slice(0, 10)),
        body.technique ? String(body.technique).trim() : null,
        body.requirements_spec ? String(body.requirements_spec).trim() : null,
        body.performance_params ? String(body.performance_params).trim() : null,
        body.results_summary ? String(body.results_summary).trim() : null,
        String(body.validity_statement).trim(),
        String(body.conclusion || 'ADEQUADO'),
        body.responsible_name ? String(body.responsible_name).trim() : auth.user.name,
        auth.user.name
      );

    const valId = Number(info.lastInsertRowid);
    logAudit(db, {
      entityType: 'DOCUMENT',
      entityId: docId,
      entityCode: doc.code,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `${body.record_kind || 'VERIFICACAO'} de método (§7.2) registrada para ${doc.code} Rev.${doc.revision}: ${body.conclusion || 'ADEQUADO'}.`,
    });

    const created = db.prepare('SELECT * FROM method_validations WHERE id = ?').get(valId);
    return NextResponse.json({ validation: created }, { status: 201 });
  }

  if (action === 'add_deviation') {
    const procCode = String(body.procedure_code || '').trim().toUpperCase();
    const desc = String(body.deviation_description || '').trim();
    const just = String(body.technical_justification || '').trim();
    if (!procCode || !desc || !just) {
      return NextResponse.json(
        { error: 'Informe procedimento, descrição do desvio e justificativa técnica (§7.2.1.7).' },
        { status: 400 }
      );
    }

    const doc = db
      .prepare('SELECT id FROM controlled_documents WHERE LOWER(code) = LOWER(?) LIMIT 1')
      .get(procCode) as { id: number } | undefined;

    const accepted = body.client_accepted ? 1 : 0;
    const info = db
      .prepare(
        `INSERT INTO method_deviations (
          service_order_id, document_id, procedure_code, deviation_description,
          technical_justification, authorized_by, client_accepted, client_accepted_by, client_accepted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        body.service_order_id ? Number(body.service_order_id) : null,
        doc?.id ?? null,
        procCode,
        desc,
        just,
        auth.user.name,
        accepted,
        accepted ? String(body.client_accepted_by || 'Cliente (acordado)') : null,
        accepted ? new Date().toISOString().slice(0, 10) : null
      );

    const devId = Number(info.lastInsertRowid);
    logAudit(db, {
      entityType: 'DOCUMENT',
      entityId: devId,
      entityCode: procCode,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `Desvio de método (§7.2.1.7) autorizado para ${procCode}: ${desc}${
        accepted ? ' (Aceito pelo cliente)' : ' (Aguardando aceite do cliente)'
      }.`,
    });

    const created = db.prepare('SELECT * FROM method_deviations WHERE id = ?').get(devId);
    return NextResponse.json({ deviation: created }, { status: 201 });
  }

  // Default: create_document (§8.3)
  const code = String(body.code || '').trim().toUpperCase();
  const title = String(body.title || '').trim();
  if (!code || !title) {
    return NextResponse.json(
      { error: 'Código unívoco e título do documento são obrigatórios (§8.3.2 e).' },
      { status: 400 }
    );
  }

  const existing = db
    .prepare('SELECT id FROM controlled_documents WHERE LOWER(code) = LOWER(?)')
    .get(code);
  if (existing) {
    return NextResponse.json(
      { error: `Já existe um documento com o código ${code}. Use "Nova Revisão" para atualizá-lo.` },
      { status: 409 }
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const defaultNextReview = nextYear.toISOString().slice(0, 10);

  const info = db
    .prepare(
      `INSERT INTO controlled_documents (
        code, title, doc_category, origin, sector, revision, status,
        effective_date, next_review_date, distribution_points, summary_changes,
        content_body, external_reference, author_name
      ) VALUES (?, ?, ?, ?, ?, ?, 'ELABORACAO', ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      title,
      String(body.doc_category || 'PTD'),
      String(body.origin || 'INTERNO'),
      String(body.sector || 'Geral'),
      Number(body.revision || 0),
      body.effective_date || today,
      body.next_review_date || defaultNextReview,
      body.distribution_points ? String(body.distribution_points).trim() : 'Acesso digital no ponto de uso (O.S. / Coleta)',
      body.summary_changes ? String(body.summary_changes).trim() : 'Emissão inicial do documento.',
      body.content_body ? String(body.content_body).trim() : null,
      body.external_reference ? String(body.external_reference).trim() : null,
      auth.user.name
    );

  const docId = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'DOCUMENT',
    entityId: docId,
    entityCode: code,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Documento controlado ${code} (${title}) criado em ELABORACAO (§8.3).`,
  });

  const created = db.prepare('SELECT * FROM controlled_documents WHERE id = ?').get(docId);
  return NextResponse.json({ document: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'documents:manage');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const action = String(body.action || 'update_document');
  const id = Number(body.id || 0);
  if (!id) return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });

  if (action === 'confirm_deviation_client') {
    const dev = db.prepare('SELECT * FROM method_deviations WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!dev) return NextResponse.json({ error: 'Desvio não encontrado.' }, { status: 404 });
    const acceptedBy = String(body.client_accepted_by || 'Cliente (confirmado formalmente)').trim();
    const acceptedAt = new Date().toISOString().slice(0, 10);
    db.prepare(
      'UPDATE method_deviations SET client_accepted = 1, client_accepted_by = ?, client_accepted_at = ? WHERE id = ?'
    ).run(acceptedBy, acceptedAt, id);

    logAudit(db, {
      entityType: 'DOCUMENT',
      entityId: id,
      entityCode: String(dev.procedure_code),
      action: 'UPDATED',
      actorName: auth.user.name,
      summary: `Aceite do cliente registrado para desvio de método (§7.2.1.7) em ${dev.procedure_code} por ${acceptedBy}.`,
    });
    return NextResponse.json({ ok: true });
  }

  const doc = db.prepare('SELECT * FROM controlled_documents WHERE id = ?').get(id) as
    | Record<string, string | number | null>
    | undefined;
  if (!doc) return NextResponse.json({ error: 'Documento não encontrado.' }, { status: 404 });

  const today = new Date().toISOString().slice(0, 10);

  if (action === 'approve') {
    db.prepare(
      `INSERT INTO document_revisions (document_id, revision, status_at_snapshot, change_summary, approved_by, approved_at, snapshot_json)
       VALUES (?, ?, 'VIGENTE', ?, ?, ?, ?)`
    ).run(
      id,
      Number(doc.revision || 0),
      String(doc.summary_changes || 'Aprovação e publicação de versão vigente (§8.3.2 a).'),
      auth.user.name,
      today,
      JSON.stringify(doc)
    );

    db.prepare(
      `UPDATE controlled_documents SET
         status = 'VIGENTE',
         effective_date = COALESCE(effective_date, ?),
         approved_by = ?,
         approved_at = ?,
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(today, auth.user.name, today, id);

    logAudit(db, {
      entityType: 'DOCUMENT',
      entityId: id,
      entityCode: String(doc.code),
      action: 'STATUS_CHANGED',
      actorName: auth.user.name,
      fieldChanged: 'status',
      oldValue: String(doc.status),
      newValue: 'VIGENTE',
      summary: `Documento ${doc.code} Rev.${doc.revision} aprovado e publicado como VIGENTE (§8.3.2 a).`,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === 'new_revision') {
    const changeSummary = String(body.summary_changes || '').trim();
    if (!changeSummary) {
      return NextResponse.json(
        { error: 'Descreva o resumo das alterações da nova revisão (§8.3.2 c).' },
        { status: 400 }
      );
    }

    const oldRev = Number(doc.revision || 0);
    const newRev = oldRev + 1;

    // Preserva snapshot da revisão anterior
    db.prepare(
      `INSERT INTO document_revisions (document_id, revision, status_at_snapshot, change_summary, approved_by, approved_at, snapshot_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      oldRev,
      String(doc.status),
      String(doc.summary_changes || `Revisão ${oldRev} substituída pela Rev.${newRev}`),
      doc.approved_by ? String(doc.approved_by) : null,
      doc.approved_at ? String(doc.approved_at) : null,
      JSON.stringify(doc)
    );

    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    const nextReview = body.next_review_date || nextYear.toISOString().slice(0, 10);
    const nextStatus = body.publish_now ? 'VIGENTE' : 'ELABORACAO';

    db.prepare(
      `UPDATE controlled_documents SET
         revision = ?,
         status = ?,
         summary_changes = ?,
         content_body = ?,
         next_review_date = ?,
         effective_date = ?,
         approved_by = ?,
         approved_at = ?,
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      newRev,
      nextStatus,
      changeSummary,
      body.content_body !== undefined
        ? body.content_body != null
          ? String(body.content_body)
          : null
        : doc.content_body,
      String(nextReview),
      nextStatus === 'VIGENTE' ? today : doc.effective_date,
      nextStatus === 'VIGENTE' ? auth.user.name : null,
      nextStatus === 'VIGENTE' ? today : null,
      id
    );

    logAudit(db, {
      entityType: 'DOCUMENT',
      entityId: id,
      entityCode: String(doc.code),
      action: 'AMENDED',
      actorName: auth.user.name,
      fieldChanged: 'revision',
      oldValue: `Rev.${oldRev}`,
      newValue: `Rev.${newRev} (${nextStatus})`,
      summary: `Nova revisão criada para ${doc.code}: Rev.${oldRev} → Rev.${newRev}. Alterações: ${changeSummary}`,
    });
    return NextResponse.json({ ok: true, revision: newRev });
  }

  if (action === 'obsolete') {
    const reason = String(body.obsolete_retention_reason || 'Substituído ou descontinuado — retido apenas para histórico (§8.3.2 f).').trim();

    db.prepare(
      `INSERT INTO document_revisions (document_id, revision, status_at_snapshot, change_summary, approved_by, approved_at, snapshot_json)
       VALUES (?, ?, 'OBSOLETO', ?, ?, ?, ?)`
    ).run(id, Number(doc.revision || 0), `Tornado OBSOLETO: ${reason}`, auth.user.name, today, JSON.stringify(doc));

    db.prepare(
      `UPDATE controlled_documents SET
         status = 'OBSOLETO',
         obsoleted_at = ?,
         obsolete_retention_reason = ?,
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(today, reason, id);

    logAudit(db, {
      entityType: 'DOCUMENT',
      entityId: id,
      entityCode: String(doc.code),
      action: 'STATUS_CHANGED',
      actorName: auth.user.name,
      fieldChanged: 'status',
      oldValue: String(doc.status),
      newValue: 'OBSOLETO',
      summary: `Documento ${doc.code} Rev.${doc.revision} marcado como OBSOLETO (§8.3.2 f): ${reason}`,
    });
    return NextResponse.json({ ok: true });
  }

  // Generic metadata update
  db.prepare(
    `UPDATE controlled_documents SET
       title = ?, sector = ?, distribution_points = ?, external_reference = ?,
       next_review_date = ?, content_body = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    body.title != null ? String(body.title) : doc.title,
    body.sector != null ? String(body.sector) : doc.sector,
    body.distribution_points !== undefined
      ? body.distribution_points != null
        ? String(body.distribution_points)
        : null
      : doc.distribution_points,
    body.external_reference !== undefined
      ? body.external_reference != null
        ? String(body.external_reference)
        : null
      : doc.external_reference,
    body.next_review_date !== undefined
      ? body.next_review_date != null
        ? String(body.next_review_date)
        : null
      : doc.next_review_date,
    body.content_body !== undefined
      ? body.content_body != null
        ? String(body.content_body)
        : null
      : doc.content_body,
    id
  );

  logAudit(db, {
    entityType: 'DOCUMENT',
    entityId: id,
    entityCode: String(doc.code),
    action: 'UPDATED',
    actorName: auth.user.name,
    summary: `Metadados do documento ${doc.code} atualizados.`,
  });
  return NextResponse.json({ ok: true });
}
