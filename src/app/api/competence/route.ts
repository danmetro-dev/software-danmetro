import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'competence:view');
  if (error) return error;

  const db = getDb();
  const userId = req.nextUrl.searchParams.get('userId') || '';
  const sector = (req.nextUrl.searchParams.get('sector') || '').trim();
  const status = (req.nextUrl.searchParams.get('status') || '').trim();

  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.sector, u.job_title, u.is_technician, u.active,
              (SELECT COUNT(*) FROM personnel_authorizations pa WHERE pa.user_id = u.id AND pa.status = 'ATIVA') as active_auth_count,
              (SELECT COUNT(*) FROM personnel_trainings pt WHERE pt.user_id = u.id) as training_count
       FROM users u
       WHERE u.active = 1
       ORDER BY u.name ASC`
    )
    .all();

  const authConds: string[] = [];
  const authParams: Array<string | number> = [];
  if (userId) {
    authConds.push('pa.user_id = ?');
    authParams.push(Number(userId));
  }
  if (sector) {
    authConds.push('(pa.sector = ? OR UPPER(pa.sector) = \'TODOS\')');
    authParams.push(sector);
  }
  if (status) {
    authConds.push('pa.status = ?');
    authParams.push(status);
  }
  const authWhere = authConds.length ? `WHERE ${authConds.join(' AND ')}` : '';

  const authorizations = db
    .prepare(
      `SELECT pa.*, u.name as user_name, u.email as user_email, u.role as user_role, u.job_title as user_job_title
       FROM personnel_authorizations pa
       JOIN users u ON u.id = pa.user_id
       ${authWhere}
       ORDER BY u.name ASC, pa.status ASC, pa.id DESC`
    )
    .all(...authParams) as Array<Record<string, unknown>>;

  const trainConds: string[] = [];
  const trainParams: Array<string | number> = [];
  if (userId) {
    trainConds.push('pt.user_id = ?');
    trainParams.push(Number(userId));
  }
  if (sector) {
    trainConds.push('(pt.sector = ? OR UPPER(pt.sector) = \'TODOS\')');
    trainParams.push(sector);
  }
  const trainWhere = trainConds.length ? `WHERE ${trainConds.join(' AND ')}` : '';

  const trainings = db
    .prepare(
      `SELECT pt.*, u.name as user_name, u.role as user_role, u.job_title as user_job_title
       FROM personnel_trainings pt
       JOIN users u ON u.id = pt.user_id
       ${trainWhere}
       ORDER BY pt.completed_date DESC, pt.id DESC`
    )
    .all(...trainParams) as Array<Record<string, unknown>>;

  const procedures = db
    .prepare(
      `SELECT id, code, title, sector, revision
       FROM controlled_documents
       WHERE status = 'VIGENTE' AND doc_category IN ('PTD', 'POP', 'INSTRUCAO')
       ORDER BY code ASC`
    )
    .all();

  const today = new Date().toISOString().slice(0, 10);
  const in30Days = new Date();
  in30Days.setDate(in30Days.getDate() + 30);
  const soonIso = in30Days.toISOString().slice(0, 10);

  const activeAuths = authorizations.filter((a) => a.status === 'ATIVA');
  const expiringOrExpiredAuths = activeAuths.filter((a) => {
    const vu = a.valid_until ? String(a.valid_until).slice(0, 10) : null;
    return Boolean(vu && vu <= soonIso);
  }).length;
  const expiredAuths = activeAuths.filter((a) => {
    const vu = a.valid_until ? String(a.valid_until).slice(0, 10) : null;
    return Boolean(vu && vu < today);
  }).length;
  const pendingTrainings = trainings.filter((t) => t.efficacy_status === 'PENDENTE').length;
  const authorizedSignatories = new Set(
    activeAuths.filter((a) => Number(a.can_authorize_results || 0) === 1).map((a) => a.user_id)
  ).size;

  return NextResponse.json({
    users,
    authorizations,
    trainings,
    procedures,
    summary: {
      totalUsers: users.length,
      activeAuthorizations: activeAuths.length,
      authorizedSignatories,
      expiringOrExpiredAuths,
      expiredAuths,
      totalTrainings: trainings.length,
      pendingTrainings,
    },
  });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'competence:manage');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const action = String(body.action || 'create_authorization');

  if (action === 'create_training') {
    const userId = Number(body.user_id || 0);
    const title = String(body.title || '').trim();
    if (!userId || !title) {
      return NextResponse.json(
        { error: 'Selecione o colaborador e informe o título do registro (§6.2.5).' },
        { status: 400 }
      );
    }
    const targetUser = db
      .prepare('SELECT id, name FROM users WHERE id = ?')
      .get(userId) as { id: number; name: string } | undefined;
    if (!targetUser) {
      return NextResponse.json({ error: 'Colaborador não encontrado.' }, { status: 404 });
    }

    const completedDate = String(body.completed_date || new Date().toISOString().slice(0, 10));
    const info = db
      .prepare(
        `INSERT INTO personnel_trainings (
          user_id, record_type, title, provider, sector, procedure_code,
          completed_date, valid_until, hours, efficacy_status, efficacy_notes,
          evaluator_name, certificate_ref, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        String(body.record_type || 'TREINAMENTO'),
        title,
        body.provider ? String(body.provider).trim() : null,
        body.sector ? String(body.sector).trim() : null,
        body.procedure_code ? String(body.procedure_code).trim().toUpperCase() : null,
        completedDate,
        body.valid_until ? String(body.valid_until).slice(0, 10) : null,
        Number(body.hours || 0),
        String(body.efficacy_status || 'EFICAZ'),
        body.efficacy_notes ? String(body.efficacy_notes).trim() : null,
        body.evaluator_name ? String(body.evaluator_name).trim() : auth.user.name,
        body.certificate_ref ? String(body.certificate_ref).trim() : null,
        auth.user.name
      );

    const trainId = Number(info.lastInsertRowid);
    logAudit(db, {
      entityType: 'COMPETENCE',
      entityId: trainId,
      entityCode: `TR-${trainId}`,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `Registro de ${body.record_type || 'TREINAMENTO'} (§6.2.5) gravado para ${targetUser.name}: ${title}.`,
    });

    const created = db.prepare('SELECT * FROM personnel_trainings WHERE id = ?').get(trainId);
    return NextResponse.json({ training: created }, { status: 201 });
  }

  // Default: create_authorization (§6.2.6)
  const userId = Number(body.user_id || 0);
  const sector = String(body.sector || '').trim();
  if (!userId || !sector) {
    return NextResponse.json(
      { error: 'Selecione o colaborador e o setor/grandeza para autorização (§6.2.6).' },
      { status: 400 }
    );
  }
  const targetUser = db
    .prepare('SELECT id, name FROM users WHERE id = ?')
    .get(userId) as { id: number; name: string } | undefined;
  if (!targetUser) {
    return NextResponse.json({ error: 'Colaborador não encontrado.' }, { status: 404 });
  }

  const authorizedAt = String(body.authorized_at || new Date().toISOString().slice(0, 10));
  const info = db
    .prepare(
      `INSERT INTO personnel_authorizations (
        user_id, sector, procedure_code, can_execute, can_develop_validate,
        can_analyze_conformity, can_opinions, can_authorize_results,
        registry_code, authorized_at, valid_until, authorized_by, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ATIVA', ?)`
    )
    .run(
      userId,
      sector,
      body.procedure_code ? String(body.procedure_code).trim().toUpperCase() : null,
      body.can_execute ? 1 : 0,
      body.can_develop_validate ? 1 : 0,
      body.can_analyze_conformity ? 1 : 0,
      body.can_opinions ? 1 : 0,
      body.can_authorize_results ? 1 : 0,
      body.registry_code ? String(body.registry_code).trim() : null,
      authorizedAt,
      body.valid_until ? String(body.valid_until).slice(0, 10) : null,
      auth.user.name,
      body.notes ? String(body.notes).trim() : null
    );

  const authId = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'COMPETENCE',
    entityId: authId,
    entityCode: `AUT-${authId}`,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Autorização (§6.2.6) concedida a ${targetUser.name} no setor ${sector}${
      body.procedure_code ? ` (${String(body.procedure_code).toUpperCase()})` : ''
    }${body.can_authorize_results ? ' [Signatário Autorizado]' : ''}.`,
  });

  const created = db.prepare('SELECT * FROM personnel_authorizations WHERE id = ?').get(authId);
  return NextResponse.json({ authorization: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'competence:manage');
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const action = String(body.action || 'update_authorization');
  const id = Number(body.id || 0);
  if (!id) {
    return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
  }

  if (action === 'update_training') {
    const existing = db
      .prepare('SELECT pt.*, u.name as user_name FROM personnel_trainings pt JOIN users u ON u.id = pt.user_id WHERE pt.id = ?')
      .get(id) as Record<string, string | number | null> | undefined;
    if (!existing) {
      return NextResponse.json({ error: 'Registro de treinamento não encontrado.' }, { status: 404 });
    }
    const newEff = String(body.efficacy_status ?? existing.efficacy_status);
    const newNotes =
      body.efficacy_notes !== undefined
        ? body.efficacy_notes != null
          ? String(body.efficacy_notes)
          : null
        : existing.efficacy_notes;
    db.prepare(
      `UPDATE personnel_trainings SET
         efficacy_status = ?,
         efficacy_notes = ?,
         evaluator_name = ?
       WHERE id = ?`
    ).run(
      newEff,
      newNotes,
      auth.user.name,
      id
    );

    logAudit(db, {
      entityType: 'COMPETENCE',
      entityId: id,
      entityCode: `TR-${id}`,
      action: 'UPDATED',
      actorName: auth.user.name,
      fieldChanged: 'efficacy_status',
      oldValue: String(existing.efficacy_status),
      newValue: newEff,
      summary: `Avaliação de eficácia (§6.2.5) de ${existing.user_name} (${existing.title}) atualizada para ${newEff}.`,
    });
    return NextResponse.json({ ok: true });
  }

  const existing = db
    .prepare(
      'SELECT pa.*, u.name as user_name FROM personnel_authorizations pa JOIN users u ON u.id = pa.user_id WHERE pa.id = ?'
    )
    .get(id) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Autorização não encontrada.' }, { status: 404 });
  }

  const newStatus = String(body.status ?? existing.status);
  db.prepare(
    `UPDATE personnel_authorizations SET
       status = ?,
       can_execute = ?,
       can_develop_validate = ?,
       can_analyze_conformity = ?,
       can_opinions = ?,
       can_authorize_results = ?,
       registry_code = ?,
       valid_until = ?,
       notes = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    newStatus,
    body.can_execute !== undefined ? (body.can_execute ? 1 : 0) : Number(existing.can_execute || 0),
    body.can_develop_validate !== undefined ? (body.can_develop_validate ? 1 : 0) : Number(existing.can_develop_validate || 0),
    body.can_analyze_conformity !== undefined ? (body.can_analyze_conformity ? 1 : 0) : Number(existing.can_analyze_conformity || 0),
    body.can_opinions !== undefined ? (body.can_opinions ? 1 : 0) : Number(existing.can_opinions || 0),
    body.can_authorize_results !== undefined ? (body.can_authorize_results ? 1 : 0) : Number(existing.can_authorize_results || 0),
    body.registry_code !== undefined ? (body.registry_code ? String(body.registry_code) : null) : existing.registry_code,
    body.valid_until !== undefined ? (body.valid_until ? String(body.valid_until) : null) : existing.valid_until,
    body.notes !== undefined ? (body.notes ? String(body.notes) : null) : existing.notes,
    id
  );

  logAudit(db, {
    entityType: 'COMPETENCE',
    entityId: id,
    entityCode: `AUT-${id}`,
    action: newStatus !== existing.status ? 'STATUS_CHANGED' : 'UPDATED',
    actorName: auth.user.name,
    fieldChanged: newStatus !== existing.status ? 'status' : null,
    oldValue: newStatus !== existing.status ? String(existing.status) : null,
    newValue: newStatus !== existing.status ? newStatus : null,
    summary: `Autorização (§6.2.6) de ${existing.user_name} (${existing.sector}) atualizada (${newStatus}).`,
  });

  return NextResponse.json({ ok: true });
}
