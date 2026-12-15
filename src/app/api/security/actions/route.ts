import { NextRequest, NextResponse } from 'next/server';
import {
  getDb,
  logAudit,
  logSecurityEvent,
  verifyAuditChain,
} from '@/lib/db';
import {
  getClientIp,
  requireAuth,
  revokeAllUserSessions,
  revokeSessionByJti,
} from '@/lib/auth-server';
import { hasPermission } from '@/lib/rbac';
import {
  createEncryptedDatabaseBackup,
  verifyEncryptedBackup,
} from '@/lib/backup';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'security:view');
  if (error) return error;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const action = String(body.action || '');
  const db = getDb();
  const ip = getClientIp(req);

  // Verificação forense pode ser executada por ADMIN ou QUALIDADE (security:view)
  if (action === 'verify_integrity') {
    const auditChain = verifyAuditChain(db);
    let sqliteIntegrity = 'ok';
    try {
      const row = db.prepare('PRAGMA integrity_check;').get() as Record<string, unknown> | undefined;
      sqliteIntegrity = row ? String(Object.values(row)[0] || 'ok') : 'ok';
    } catch {
      sqliteIntegrity = 'error';
    }

    const ok = auditChain.valid && sqliteIntegrity.toLowerCase() === 'ok';
    logSecurityEvent(db, {
      eventType: 'INTEGRITY_CHECK',
      severity: ok ? 'INFO' : 'CRITICAL',
      actorName: auth.user.name,
      ipAddress: ip,
      summary: ok
        ? `Verificação forense concluída: Cadeia SHA-256 (${auditChain.totalEntries} registros) e SQLite 100% íntegros.`
        : `ALERTA DE INTEGRIDADE: ${auditChain.reason} | SQLite: ${sqliteIntegrity}`,
    });

    return NextResponse.json({ ok, auditChain, sqliteIntegrity });
  }

  // Demais ações exigem permissão security:manage (exclusiva ADMIN)
  if (!hasPermission(auth.user.role, 'security:manage')) {
    return NextResponse.json(
      { error: 'Apenas Administradores (security:manage) podem executar esta ação de segurança.' },
      { status: 403 }
    );
  }

  if (action === 'create_backup') {
    const backup = createEncryptedDatabaseBackup(
      db,
      auth.user.name,
      body.notes ? String(body.notes) : null
    );
    return NextResponse.json({ ok: true, backup }, { status: 201 });
  }

  if (action === 'verify_backup') {
    const backupId = Number(body.backup_id || 0);
    if (!backupId) {
      return NextResponse.json({ error: 'backup_id é obrigatório.' }, { status: 400 });
    }
    const result = verifyEncryptedBackup(db, backupId, auth.user.name);
    return NextResponse.json(result, { status: result.valid ? 200 : 422 });
  }

  if (action === 'revoke_session') {
    const jti = String(body.jti || '').trim();
    if (!jti) return NextResponse.json({ error: 'jti inválido.' }, { status: 400 });
    revokeSessionByJti(db, jti, auth.user.name);
    logSecurityEvent(db, {
      eventType: 'SESSION_REVOKED',
      severity: 'MEDIUM',
      actorName: auth.user.name,
      ipAddress: ip,
      summary: `${auth.user.name} encerrou remotamente a sessão ${jti.slice(0, 8)}...`,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === 'revoke_user_sessions') {
    const userId = Number(body.user_id || 0);
    if (!userId) return NextResponse.json({ error: 'user_id inválido.' }, { status: 400 });
    const count = revokeAllUserSessions(db, userId, auth.user.name);
    db.prepare("UPDATE users SET token_version = COALESCE(token_version, 1) + 1, updated_at = datetime('now') WHERE id = ?").run(
      userId
    );
    logSecurityEvent(db, {
      eventType: 'SESSION_REVOKED',
      severity: 'HIGH',
      actorName: auth.user.name,
      ipAddress: ip,
      summary: `${auth.user.name} revogou todas as sessões (${count}) e rotacionou o token da conta #${userId}.`,
    });
    return NextResponse.json({ ok: true, revokedCount: count });
  }

  if (action === 'revoke_all_sessions') {
    const now = new Date().toISOString();
    const myJti = auth.payload.jti || '';
    const r = db
      .prepare(
        'UPDATE user_sessions SET revoked = 1, revoked_at = ?, revoked_by = ? WHERE revoked = 0 AND jti <> ?'
      )
      .run(now, `${auth.user.name} (emergência)`, myJti);
    const count = Number(r.changes || 0);
    logAudit(db, {
      entityType: 'SECURITY',
      entityId: auth.user.id,
      entityCode: 'GLOBAL-SESSIONS',
      action: 'SESSIONS_REVOKED',
      actorName: auth.user.name,
      ipAddress: ip,
      severity: 'HIGH',
      summary: `Revogação global de emergência executada por ${auth.user.name}: ${count} sessão(ões) encerrada(s).`,
    });
    logSecurityEvent(db, {
      eventType: 'SESSION_REVOKED',
      severity: 'HIGH',
      actorName: auth.user.name,
      ipAddress: ip,
      summary: `Revogação global: ${count} sessão(ões) ativa(s) encerrada(s) imediatamente.`,
    });
    return NextResponse.json({ ok: true, revokedCount: count });
  }

  if (action === 'unlock_user') {
    const userId = Number(body.user_id || 0);
    const target = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(userId) as
      | { id: number; name: string; email: string }
      | undefined;
    if (!target) return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });

    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(userId);
    logAudit(db, {
      entityType: 'SECURITY',
      entityId: target.id,
      entityCode: target.email,
      action: 'ACCOUNT_UNLOCKED',
      actorName: auth.user.name,
      ipAddress: ip,
      summary: `Conta ${target.email} (${target.name}) desbloqueada manualmente por ${auth.user.name}.`,
    });
    logSecurityEvent(db, {
      eventType: 'ACCOUNT_UNLOCKED',
      severity: 'INFO',
      actorName: auth.user.name,
      targetEmail: target.email,
      ipAddress: ip,
      summary: `Conta ${target.email} desbloqueada e contador de falhas zerado.`,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === 'update_settings') {
    const maxAttempts = Math.max(3, Math.min(10, Number(body.max_login_attempts ?? 5)));
    const lockMin = Math.max(5, Math.min(120, Number(body.lockout_minutes ?? 15)));
    const idleMin = Math.max(10, Math.min(480, Number(body.idle_timeout_minutes ?? 60)));
    const maxHours = Math.max(1, Math.min(24, Number(body.session_max_hours ?? 8)));
    const reqMfaAdmin = body.require_mfa_admin ? 1 : 0;
    const reqStrongPwd = body.require_strong_password !== false ? 1 : 0;
    const retentionDays = Math.max(7, Math.min(3650, Number(body.backup_retention_days ?? 90)));

    db.prepare(
      `UPDATE security_settings SET
         max_login_attempts = ?,
         lockout_minutes = ?,
         idle_timeout_minutes = ?,
         session_max_hours = ?,
         require_mfa_admin = ?,
         require_strong_password = ?,
         backup_retention_days = ?,
         updated_by = ?,
         updated_at = datetime('now')
       WHERE id = 1`
    ).run(
      maxAttempts,
      lockMin,
      idleMin,
      maxHours,
      reqMfaAdmin,
      reqStrongPwd,
      retentionDays,
      auth.user.name
    );

    logAudit(db, {
      entityType: 'SECURITY',
      entityId: 1,
      entityCode: 'POLICY',
      action: 'SETTINGS_UPDATED',
      actorName: auth.user.name,
      ipAddress: ip,
      summary: `Política de cibersegurança atualizada: lockout ${maxAttempts}x/${lockMin}min, idle ${idleMin}min, sessão ${maxHours}h, senha forte=${reqStrongPwd}.`,
    });
    logSecurityEvent(db, {
      eventType: 'SETTINGS_UPDATED',
      severity: 'MEDIUM',
      actorName: auth.user.name,
      ipAddress: ip,
      summary: `Parâmetros da política de segurança atualizados por ${auth.user.name}.`,
    });

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Ação de segurança desconhecida.' }, { status: 400 });
}
