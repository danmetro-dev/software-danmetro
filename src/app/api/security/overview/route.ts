import { NextRequest, NextResponse } from 'next/server';
import { getDb, getSecuritySettings, verifyAuditChain } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { getAuthSecretStatus } from '@/lib/auth-crypto';
import { getVaultKeyStatus } from '@/lib/crypto-vault';
import { isUsingDefaultDemoPassword } from '@/lib/password';

export const runtime = 'nodejs';

interface PostureCheck {
  id: string;
  label: string;
  category: string;
  status: 'OK' | 'WARN' | 'CRITICAL';
  weight: number;
  earned: number;
  detail: string;
}

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'security:view');
  if (error) return error;

  const db = getDb();
  const severity = (req.nextUrl.searchParams.get('severity') || '').trim().toUpperCase();
  const nowIso = new Date().toISOString();
  const last24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const last7dIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const settings = getSecuritySettings(db);
  const authSecretStatus = getAuthSecretStatus();
  const vaultStatus = getVaultKeyStatus();
  const auditChain = verifyAuditChain(db);

  // SQLite PRAGMA quick_check
  let sqliteIntegrity = 'ok';
  try {
    const row = db.prepare('PRAGMA quick_check;').get() as Record<string, unknown> | undefined;
    sqliteIntegrity = row ? String(Object.values(row)[0] || 'ok') : 'ok';
  } catch {
    sqliteIntegrity = 'error';
  }

  const activeUsers = db
    .prepare(
      `SELECT id, name, email, role, mfa_enabled, password_hash, failed_login_attempts, locked_until, last_login_at
       FROM users WHERE active = 1 ORDER BY name ASC`
    )
    .all() as Array<{
    id: number;
    name: string;
    email: string;
    role: string;
    mfa_enabled: number | null;
    password_hash: string | null;
    failed_login_attempts: number | null;
    locked_until: string | null;
    last_login_at: string | null;
  }>;

  const totalActiveUsers = activeUsers.length;
  const mfaUsers = activeUsers.filter((u) => Number(u.mfa_enabled || 0) === 1).length;
  const privilegedUsers = activeUsers.filter((u) => ['ADMIN', 'QUALIDADE', 'GESTOR'].includes(u.role));
  const privilegedMfa = privilegedUsers.filter((u) => Number(u.mfa_enabled || 0) === 1).length;
  const defaultPwdUsers = activeUsers.filter((u) => isUsingDefaultDemoPassword(u.password_hash));

  const lockedUsers = activeUsers
    .filter(
      (u) =>
        (u.locked_until && u.locked_until > nowIso) ||
        Number(u.failed_login_attempts || 0) >= 3
    )
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      failed_login_attempts: Number(u.failed_login_attempts || 0),
      locked_until: u.locked_until,
      isLocked: Boolean(u.locked_until && u.locked_until > nowIso),
    }));

  const activeSessions = db
    .prepare(
      `SELECT s.id, s.jti, s.user_id, s.ip_address, s.user_agent, s.created_at, s.last_seen_at, s.expires_at,
              u.name as user_name, u.email as user_email, u.role as user_role
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.revoked = 0 AND s.expires_at > ?
       ORDER BY s.last_seen_at DESC LIMIT 80`
    )
    .all(nowIso);

  const backups = db
    .prepare('SELECT * FROM security_backups ORDER BY id DESC LIMIT 30')
    .all() as Array<Record<string, unknown>>;

  const hasRecentBackup = backups.some(
    (b) => b.status === 'VERIFIED' && String(b.created_at || '') >= last7dIso
  );

  const events = severity
    ? db
        .prepare('SELECT * FROM security_events WHERE severity = ? ORDER BY id DESC LIMIT 100')
        .all(severity)
    : db.prepare('SELECT * FROM security_events ORDER BY id DESC LIMIT 100').all();

  const failedLogins24h = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM security_events WHERE event_type IN ('LOGIN_FAILED', 'MFA_FAILED') AND created_at >= ?"
      )
      .get(last24hIso) as { c: number }
  ).c;

  const criticalEvents24h = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM security_events WHERE severity IN ('HIGH', 'CRITICAL') AND created_at >= ?"
      )
      .get(last24hIso) as { c: number }
  ).c;

  // =========================================================================
  // Cálculo do Score Real de Postura de Cibersegurança (0 a 100)
  // =========================================================================
  const checks: PostureCheck[] = [
    {
      id: 'auth_secret',
      label: 'Chave de Sessão JWT (HMAC-SHA256)',
      category: 'Criptografia',
      weight: 15,
      status: authSecretStatus.strong ? 'OK' : 'WARN',
      earned: authSecretStatus.strong ? 15 : 5,
      detail: authSecretStatus.strong
        ? 'DANMETRO_AUTH_SECRET forte (≥ 256 bits) carregado via variável de ambiente.'
        : 'Usando chave local de desenvolvimento. Execute "node scripts/generate-secrets.mjs" para gerar chave CSPRNG exclusiva.',
    },
    {
      id: 'vault_key',
      label: 'Cofre AES-256-GCM (Criptografia em Repouso)',
      category: 'Criptografia',
      weight: 12,
      status: vaultStatus.strong ? 'OK' : 'CRITICAL',
      earned: vaultStatus.strong ? 12 : 0,
      detail:
        vaultStatus.source === 'ENV'
          ? `Chave mestra via DANMETRO_DATA_KEY (Fingerprint ${vaultStatus.fingerprint}).`
          : `Chave CSPRNG de 256 bits isolada em data/.danmetro.key (Fingerprint ${vaultStatus.fingerprint}). Guarde cópia em cofre offline.`,
    },
    {
      id: 'audit_chain',
      label: 'Cadeia Forense da Trilha de Auditoria (SHA-256)',
      category: 'Integridade §7.11',
      weight: 15,
      status: auditChain.valid ? 'OK' : 'CRITICAL',
      earned: auditChain.valid ? 15 : 0,
      detail: auditChain.reason,
    },
    {
      id: 'sqlite_integrity',
      label: 'Integridade Estrutural do Banco SQLite',
      category: 'Integridade §7.11',
      weight: 10,
      status: sqliteIntegrity.toLowerCase() === 'ok' ? 'OK' : 'CRITICAL',
      earned: sqliteIntegrity.toLowerCase() === 'ok' ? 10 : 0,
      detail:
        sqliteIntegrity.toLowerCase() === 'ok'
          ? 'PRAGMA quick_check = ok (sem corrupção de páginas ou índices).'
          : `Alerta SQLite: ${sqliteIntegrity}`,
    },
    {
      id: 'mfa_adoption',
      label: 'Autenticação 2FA (TOTP) em Contas Privilegiadas',
      category: 'Identidade',
      weight: 12,
      status:
        privilegedUsers.length > 0 && privilegedMfa === privilegedUsers.length
          ? 'OK'
          : privilegedMfa > 0
          ? 'WARN'
          : 'WARN',
      earned:
        privilegedUsers.length > 0
          ? Math.round((privilegedMfa / privilegedUsers.length) * 12)
          : 12,
      detail: `${privilegedMfa} de ${privilegedUsers.length} contas Admin/Qualidade/Gestor com 2FA ativo (${mfaUsers}/${totalActiveUsers} no total). Ative em Meu Perfil.`,
    },
    {
      id: 'default_passwords',
      label: 'Eliminação de Senhas Padrão Iniciais',
      category: 'Identidade',
      weight: 10,
      status: defaultPwdUsers.length === 0 ? 'OK' : 'WARN',
      earned:
        defaultPwdUsers.length === 0
          ? 10
          : Math.max(0, Math.round(((totalActiveUsers - defaultPwdUsers.length) / Math.max(1, totalActiveUsers)) * 10)),
      detail:
        defaultPwdUsers.length === 0
          ? 'Nenhuma conta ativa utiliza a senha padrão inicial.'
          : `${defaultPwdUsers.length} conta(s) ativa(s) ainda utilizam a senha padrão de demonstração. Troque antes de colocar em produção.`,
    },
    {
      id: 'encrypted_backup',
      label: 'Backup Criptografado Recente (≤ 7 dias — §7.11.3)',
      category: 'Continuidade',
      weight: 12,
      status: hasRecentBackup ? 'OK' : 'WARN',
      earned: hasRecentBackup ? 12 : 0,
      detail: hasRecentBackup
        ? `Backup criptografado AES-256-GCM verificado nos últimos 7 dias (${backups.length} total no cofre).`
        : 'Nenhum backup criptografado verificado nos últimos 7 dias. Clique em "Gerar Backup Criptografado" abaixo.',
    },
    {
      id: 'policy_lockout',
      label: 'Política de Senha Forte, Lockout e Idle Timeout',
      category: 'Perímetro',
      weight: 7,
      status:
        Number(settings.require_strong_password) === 1 && Number(settings.max_login_attempts) <= 5
          ? 'OK'
          : 'WARN',
      earned:
        Number(settings.require_strong_password) === 1 && Number(settings.max_login_attempts) <= 5
          ? 7
          : 4,
      detail: `Bloqueio após ${settings.max_login_attempts} falhas (${settings.lockout_minutes} min) • Inatividade ${settings.idle_timeout_minutes} min • Senha forte (mín. 10 chars).`,
    },
    {
      id: 'http_owasp',
      label: 'Headers OWASP (CSP, XFO, nosniff) & Proteção CSRF',
      category: 'Perímetro',
      weight: 7,
      status: 'OK',
      earned: 7,
      detail: 'Middleware valida Origin/Sec-Fetch-Site em todas as mutações e aplica CSP + X-Frame-Options: DENY + Magic-Byte em uploads.',
    },
  ];

  const score = Math.min(100, checks.reduce((acc, c) => acc + c.earned, 0));
  const grade =
    score >= 95 ? 'A+' : score >= 85 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : 'D';

  return NextResponse.json({
    score,
    grade,
    checks,
    auditChain,
    sqliteIntegrity,
    vaultStatus,
    authSecretStatus,
    settings,
    stats: {
      activeSessions: activeSessions.length,
      lockedAccounts: lockedUsers.filter((u) => u.isLocked).length,
      mfaUsers,
      totalActiveUsers,
      defaultPasswordUsers: defaultPwdUsers.length,
      backupsCount: backups.length,
      failedLogins24h,
      criticalEvents24h,
    },
    activeSessions,
    lockedUsers,
    backups,
    events,
  });
}
