import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  getDb,
  getSecuritySettings,
  logAudit,
  logSecurityEvent,
} from '@/lib/db';
import { dummyVerifyPassword, verifyPassword } from '@/lib/password';
import {
  getClientIp,
  getCompanyById,
  getDefaultCompany,
  getSafeUserById,
  setSessionCookie,
} from '@/lib/auth-server';
import {
  signMfaChallengeToken,
  verifyMfaChallengeToken,
} from '@/lib/auth-crypto';
import { decryptText } from '@/lib/crypto-vault';
import { consumeRecoveryCode, verifyTotpCode } from '@/lib/totp';
import { getRolePermissions, isValidRole } from '@/lib/rbac';

export const runtime = 'nodejs';

const INVALID_MSG = 'E-mail ou senha inválidos.';

interface UserLoginRow {
  id: number;
  email: string;
  name: string;
  role: string;
  active: number;
  password_hash: string | null;
  token_version: number | null;
  company_id: number | null;
  mfa_enabled: number | null;
  mfa_secret_enc: string | null;
  mfa_recovery_hashes_json: string | null;
  mfa_last_step: number | null;
  failed_login_attempts: number | null;
  locked_until: string | null;
}

async function finishLogin(
  req: NextRequest,
  row: UserLoginRow,
  viaMfa: boolean
) {
  const db = getDb();
  const ip = getClientIp(req);
  const ua = req.headers.get('user-agent') || null;
  const now = new Date().toISOString();

  db.prepare(
    'UPDATE users SET last_login_at = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?'
  ).run(now, row.id);

  const user = getSafeUserById(db, row.id)!;
  const company =
    (user.company_id ? getCompanyById(db, user.company_id) : null) ||
    getDefaultCompany(db);
  const permissions = getRolePermissions(user.role);

  logAudit(db, {
    entityType: 'AUTH',
    entityId: user.id,
    entityCode: user.email,
    action: viaMfa ? 'LOGIN_MFA' : 'LOGIN',
    actorName: user.name,
    ipAddress: ip,
    summary: `${user.name} acessou o sistema${viaMfa ? ' com verificação 2FA' : ''}${
      company ? ` (${company.trade_name})` : ''
    }.`,
    metadata: { ip, userAgent: ua, viaMfa },
  });

  logSecurityEvent(db, {
    eventType: 'LOGIN_SUCCESS',
    severity: 'INFO',
    actorName: user.name,
    targetEmail: user.email,
    ipAddress: ip,
    userAgent: ua,
    summary: `Login autenticado de ${user.name} (${user.role})${viaMfa ? ' [2FA OK]' : ''}.`,
  });

  const res = NextResponse.json({ user, company, permissions });
  await setSessionCookie(
    res,
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      company_id: user.company_id,
      token_version: Number(row.token_version || 1),
    },
    req
  );
  return res;
}

export async function POST(req: NextRequest) {
  let body: {
    email?: unknown;
    password?: unknown;
    mfaToken?: unknown;
    mfaCode?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const db = getDb();
  const ip = getClientIp(req);
  const ua = req.headers.get('user-agent') || null;
  const settings = getSecuritySettings(db);

  // =========================================================================
  // ETAPA 2: Verificação 2FA (TOTP ou Código de Recuperação)
  // =========================================================================
  if (body.mfaToken) {
    const rlMfa = checkRateLimit(db, `mfa:ip:${ip}`, 10, 10 * 60 * 1000, 15 * 60 * 1000);
    if (!rlMfa.allowed) {
      logSecurityEvent(db, {
        eventType: 'RATE_LIMIT_BLOCKED',
        severity: 'HIGH',
        ipAddress: ip,
        userAgent: ua,
        summary: `Rate limit atingido na etapa 2FA pelo IP ${ip}.`,
      });
      return NextResponse.json(
        { error: `Muitas tentativas de código 2FA. Aguarde ${Math.ceil(rlMfa.retryAfterSeconds / 60)} min.` },
        { status: 429, headers: { 'Retry-After': String(rlMfa.retryAfterSeconds) } }
      );
    }

    const challenge = await verifyMfaChallengeToken(String(body.mfaToken));
    if (!challenge) {
      return NextResponse.json(
        { error: 'Desafio 2FA expirado. Faça login novamente com e-mail e senha.' },
        { status: 401 }
      );
    }

    const mfaCode = String(body.mfaCode || '').trim();
    if (!mfaCode) {
      return NextResponse.json(
        { error: 'Informe o código de 6 dígitos do autenticador ou um código de recuperação.' },
        { status: 400 }
      );
    }

    const row = db
      .prepare(
        `SELECT id, email, name, role, active, password_hash, token_version, company_id,
                mfa_enabled, mfa_secret_enc, mfa_recovery_hashes_json, mfa_last_step,
                failed_login_attempts, locked_until
         FROM users WHERE id = ?`
      )
      .get(challenge.sub) as unknown as UserLoginRow | undefined;

    if (!row || Number(row.active) !== 1 || Number(row.token_version || 1) !== challenge.tv || !row.mfa_secret_enc) {
      return NextResponse.json({ error: 'Sessão 2FA inválida. Refaça o login.' }, { status: 401 });
    }

    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
      return NextResponse.json(
        { error: 'Conta temporariamente bloqueada por excesso de tentativas. Aguarde ou contate o administrador.' },
        { status: 423 }
      );
    }

    let totpValid = false;
    let usedStep: number | undefined;
    try {
      const secret = decryptText(row.mfa_secret_enc, 'mfa-secret');
      const check = verifyTotpCode(secret, mfaCode, {
        window: 1,
        lastUsedStep: row.mfa_last_step,
      });
      totpValid = check.valid;
      usedStep = check.step;
    } catch {
      totpValid = false;
    }

    if (totpValid && usedStep !== undefined) {
      db.prepare('UPDATE users SET mfa_last_step = ? WHERE id = ?').run(usedStep, row.id);
      return finishLogin(req, row, true);
    }

    // Tenta código de recuperação de uso único
    let hashes: string[] = [];
    try {
      hashes = JSON.parse(row.mfa_recovery_hashes_json || '[]') as string[];
    } catch {
      hashes = [];
    }
    const recovery = consumeRecoveryCode(mfaCode, hashes);
    if (recovery.valid) {
      db.prepare('UPDATE users SET mfa_recovery_hashes_json = ? WHERE id = ?').run(
        JSON.stringify(recovery.remainingHashes),
        row.id
      );
      logSecurityEvent(db, {
        eventType: 'MFA_RECOVERY_USED',
        severity: 'MEDIUM',
        actorName: row.name,
        targetEmail: row.email,
        ipAddress: ip,
        userAgent: ua,
        summary: `${row.name} utilizou um código de recuperação 2FA (restam ${recovery.remainingHashes.length}).`,
      });
      return finishLogin(req, row, true);
    }

    // Falha no código 2FA
    const fails = Number(row.failed_login_attempts || 0) + 1;
    const maxAttempts = Math.max(3, Number(settings.max_login_attempts || 5));
    const lockMin = Math.max(5, Number(settings.lockout_minutes || 15));
    if (fails >= maxAttempts) {
      const lockedUntil = new Date(Date.now() + lockMin * 60 * 1000).toISOString();
      db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(
        fails,
        lockedUntil,
        row.id
      );
      logSecurityEvent(db, {
        eventType: 'ACCOUNT_LOCKED',
        severity: 'HIGH',
        targetEmail: row.email,
        ipAddress: ip,
        userAgent: ua,
        summary: `Conta ${row.email} bloqueada por ${lockMin} min após falhas consecutivas de 2FA.`,
      });
      return NextResponse.json(
        { error: `Conta bloqueada temporariamente (${lockMin} min) por múltiplas falhas de verificação 2FA.` },
        { status: 423 }
      );
    }

    db.prepare('UPDATE users SET failed_login_attempts = ? WHERE id = ?').run(fails, row.id);
    logSecurityEvent(db, {
      eventType: 'MFA_FAILED',
      severity: 'HIGH',
      targetEmail: row.email,
      ipAddress: ip,
      userAgent: ua,
      summary: `Código 2FA inválido para ${row.email} (tentativa ${fails}/${maxAttempts}).`,
    });
    return NextResponse.json({ error: 'Código 2FA inválido ou já utilizado.' }, { status: 401 });
  }

  // =========================================================================
  // ETAPA 1: E-mail + Senha (com Rate Limit, Lockout e Tempo Constante)
  // =========================================================================
  const rlIp = checkRateLimit(db, `login:ip:${ip}`, 20, 15 * 60 * 1000, 15 * 60 * 1000);
  if (!rlIp.allowed) {
    logSecurityEvent(db, {
      eventType: 'RATE_LIMIT_BLOCKED',
      severity: 'HIGH',
      ipAddress: ip,
      userAgent: ua,
      summary: `Bloqueio de força bruta no login: IP ${ip} excedeu o limite de tentativas.`,
    });
    return NextResponse.json(
      {
        error: `Muitas tentativas de acesso deste dispositivo. Tente novamente em ${Math.ceil(
          rlIp.retryAfterSeconds / 60
        )} minuto(s).`,
      },
      { status: 429, headers: { 'Retry-After': String(rlIp.retryAfterSeconds) } }
    );
  }

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!email || !password) {
    return NextResponse.json({ error: 'Informe e-mail e senha.' }, { status: 400 });
  }

  const row = db
    .prepare(
      `SELECT id, email, name, role, active, password_hash, token_version, company_id,
              mfa_enabled, mfa_secret_enc, mfa_recovery_hashes_json, mfa_last_step,
              failed_login_attempts, locked_until
       FROM users WHERE lower(email) = ?`
    )
    .get(email) as unknown as UserLoginRow | undefined;

  if (!row) {
    // Execução scrypt dummy em tempo constante (previne enumeração de e-mails válidos)
    dummyVerifyPassword(password);
    logSecurityEvent(db, {
      eventType: 'LOGIN_FAILED',
      severity: 'MEDIUM',
      targetEmail: email,
      ipAddress: ip,
      userAgent: ua,
      summary: `Tentativa de login para e-mail não cadastrado: ${email}.`,
    });
    return NextResponse.json({ error: INVALID_MSG }, { status: 401 });
  }

  // Verifica bloqueio temporário por força bruta
  if (row.locked_until) {
    const lockMs = new Date(row.locked_until).getTime();
    if (!Number.isNaN(lockMs) && lockMs > Date.now()) {
      const remMin = Math.max(1, Math.ceil((lockMs - Date.now()) / 60000));
      logSecurityEvent(db, {
        eventType: 'ACCOUNT_LOCKED',
        severity: 'HIGH',
        targetEmail: row.email,
        ipAddress: ip,
        userAgent: ua,
        summary: `Tentativa de acesso enquanto a conta ${row.email} está bloqueada (restam ${remMin} min).`,
      });
      return NextResponse.json(
        {
          error: `Conta temporariamente bloqueada por segurança devido a múltiplas tentativas falhas. Aguarde ${remMin} minuto(s) ou solicite desbloqueio ao Administrador.`,
        },
        { status: 423 }
      );
    }
  }

  if (!verifyPassword(password, row.password_hash)) {
    const fails = Number(row.failed_login_attempts || 0) + 1;
    const maxAttempts = Math.max(3, Number(settings.max_login_attempts || 5));
    const lockMin = Math.max(5, Number(settings.lockout_minutes || 15));

    if (fails >= maxAttempts) {
      const lockedUntil = new Date(Date.now() + lockMin * 60 * 1000).toISOString();
      db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(
        fails,
        lockedUntil,
        row.id
      );
      logSecurityEvent(db, {
        eventType: 'ACCOUNT_LOCKED',
        severity: 'HIGH',
        targetEmail: row.email,
        ipAddress: ip,
        userAgent: ua,
        summary: `Conta ${row.email} bloqueada automaticamente por ${lockMin} min após ${fails} senhas incorretas.`,
      });
      logAudit(db, {
        entityType: 'SECURITY',
        entityId: row.id,
        entityCode: row.email,
        action: 'ACCOUNT_LOCKED',
        actorName: 'Sistema de Segurança',
        ipAddress: ip,
        severity: 'HIGH',
        summary: `Bloqueio automático da conta ${row.email} por ${lockMin} min (${fails} falhas de login).`,
      });
      return NextResponse.json(
        {
          error: `Conta bloqueada temporariamente por ${lockMin} minutos após ${fails} tentativas inválidas.`,
        },
        { status: 423 }
      );
    }

    db.prepare('UPDATE users SET failed_login_attempts = ? WHERE id = ?').run(fails, row.id);
    logSecurityEvent(db, {
      eventType: 'LOGIN_FAILED',
      severity: 'MEDIUM',
      targetEmail: row.email,
      ipAddress: ip,
      userAgent: ua,
      summary: `Senha incorreta para ${row.email} (tentativa ${fails}/${maxAttempts}).`,
    });
    return NextResponse.json({ error: INVALID_MSG }, { status: 401 });
  }

  if (Number(row.active) !== 1) {
    return NextResponse.json(
      { error: 'Usuário inativo. Procure o administrador do sistema.' },
      { status: 403 }
    );
  }

  if (!isValidRole(row.role)) {
    return NextResponse.json(
      { error: 'Perfil de acesso inválido. Procure o administrador do sistema.' },
      { status: 403 }
    );
  }

  // Se 2FA estiver ativo na conta, exige código TOTP antes de emitir cookie de sessão
  if (Number(row.mfa_enabled || 0) === 1 && row.mfa_secret_enc) {
    const mfaToken = await signMfaChallengeToken(row.id, Number(row.token_version || 1));
    return NextResponse.json({
      mfaRequired: true,
      mfaToken,
      email: row.email,
    });
  }

  return finishLogin(req, row, false);
}
