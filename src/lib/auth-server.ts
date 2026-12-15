import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, getSecuritySettings, logSecurityEvent } from './db';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
} from './auth-crypto';
import {
  getRolePermissions,
  hasAnyPermission,
  hasPermission,
  isValidRole,
  type Permission,
  type Role,
} from './rbac';

export interface SafeUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  sector: string | null;
  phone: string | null;
  company_id: number | null;
  company_code: string | null;
  company_name: string | null;
  job_title: string | null;
  is_technician: boolean;
  is_seller: boolean;
  active: boolean;
  mfa_enabled: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface SafeCompany {
  id: number;
  code: string;
  trade_name: string;
  legal_name: string;
  cnpj: string;
  ie: string | null;
  tagline: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  support_hours: string | null;
  is_default: boolean;
  active: boolean;
  created_at: string;
  updated_at: string | null;
}

export interface AuthContext {
  user: SafeUser;
  company: SafeCompany | null;
  permissions: Permission[];
  payload: SessionPayload;
}

export const SAFE_USER_COLUMNS = `
  u.id,
  u.name,
  u.email,
  u.role,
  u.sector,
  u.phone,
  u.company_id,
  u.job_title,
  u.is_technician,
  u.is_seller,
  u.active,
  u.mfa_enabled,
  u.must_change_password,
  u.last_login_at,
  u.created_at,
  u.updated_at,
  c.code AS company_code,
  c.trade_name AS company_name
`;

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return '127.0.0.1';
}

export function mapSafeUser(row: Record<string, unknown>): SafeUser {
  const roleStr = String(row.role || 'TECNICO');
  const role: Role = isValidRole(roleStr) ? roleStr : 'TECNICO';
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    email: String(row.email || ''),
    role,
    sector: row.sector != null ? String(row.sector) : null,
    phone: row.phone != null ? String(row.phone) : null,
    company_id: row.company_id != null ? Number(row.company_id) : null,
    company_code: row.company_code != null ? String(row.company_code) : null,
    company_name: row.company_name != null ? String(row.company_name) : null,
    job_title: row.job_title != null ? String(row.job_title) : null,
    is_technician: Number(row.is_technician || 0) === 1,
    is_seller: Number(row.is_seller || 0) === 1,
    active: Number(row.active ?? 1) === 1,
    mfa_enabled: Number(row.mfa_enabled || 0) === 1,
    must_change_password: Number(row.must_change_password || 0) === 1,
    last_login_at: row.last_login_at != null ? String(row.last_login_at) : null,
    created_at: String(row.created_at || ''),
    updated_at: row.updated_at != null ? String(row.updated_at) : null,
  };
}

export function mapSafeCompany(row: Record<string, unknown>): SafeCompany {
  return {
    id: Number(row.id),
    code: String(row.code || ''),
    trade_name: String(row.trade_name || ''),
    legal_name: String(row.legal_name || ''),
    cnpj: String(row.cnpj || ''),
    ie: row.ie != null ? String(row.ie) : null,
    tagline: row.tagline != null ? String(row.tagline) : null,
    address: row.address != null ? String(row.address) : null,
    city: row.city != null ? String(row.city) : null,
    state: row.state != null ? String(row.state) : null,
    phone: row.phone != null ? String(row.phone) : null,
    email: row.email != null ? String(row.email) : null,
    support_hours: row.support_hours != null ? String(row.support_hours) : null,
    is_default: Number(row.is_default || 0) === 1,
    active: Number(row.active ?? 1) === 1,
    created_at: String(row.created_at || ''),
    updated_at: row.updated_at != null ? String(row.updated_at) : null,
  };
}

export function getSafeUserById(db: DatabaseSync, id: number): SafeUser | null {
  const row = db
    .prepare(
      `SELECT ${SAFE_USER_COLUMNS}
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;

  return row ? mapSafeUser(row) : null;
}

export function getCompanyById(
  db: DatabaseSync,
  id: number
): SafeCompany | null {
  const row = db
    .prepare('SELECT * FROM companies WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapSafeCompany(row) : null;
}

export function getDefaultCompany(db: DatabaseSync): SafeCompany | null {
  const row = db
    .prepare(
      'SELECT * FROM companies WHERE active = 1 ORDER BY is_default DESC, id ASC LIMIT 1'
    )
    .get() as Record<string, unknown> | undefined;
  return row ? mapSafeCompany(row) : null;
}

export async function getSessionContext(
  req: NextRequest
): Promise<{ context: AuthContext | null; invalidCookie: boolean }> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return { context: null, invalidCookie: false };
  }

  const payload = await verifySessionToken(token);
  if (!payload) {
    return { context: null, invalidCookie: true };
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT ${SAFE_USER_COLUMNS}, u.token_version
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.id = ?`
    )
    .get(payload.sub) as Record<string, unknown> | undefined;

  if (!row) {
    return { context: null, invalidCookie: true };
  }

  const isActive = Number(row.active ?? 0) === 1;
  const tokenVersion = Number(row.token_version || 1);
  const roleStr = String(row.role || '');

  if (!isActive || !isValidRole(roleStr) || tokenVersion !== payload.tv) {
    return { context: null, invalidCookie: true };
  }

  // Validação da sessão rastreada (revogação individual + Idle Timeout)
  if (payload.jti) {
    const sess = db
      .prepare('SELECT id, revoked, last_seen_at, expires_at FROM user_sessions WHERE jti = ? AND user_id = ?')
      .get(payload.jti, payload.sub) as
      | { id: number; revoked: number; last_seen_at: string; expires_at: string }
      | undefined;

    if (sess) {
      if (Number(sess.revoked) === 1) {
        return { context: null, invalidCookie: true };
      }
      const nowMs = Date.now();
      const expMs = new Date(sess.expires_at).getTime();
      if (!Number.isNaN(expMs) && expMs <= nowMs) {
        db.prepare("UPDATE user_sessions SET revoked = 1, revoked_at = ?, revoked_by = 'EXPIRED' WHERE id = ?")
          .run(new Date(nowMs).toISOString(), sess.id);
        return { context: null, invalidCookie: true };
      }

      const settings = getSecuritySettings(db);
      const idleTimeoutMs = Math.max(5, Number(settings.idle_timeout_minutes || 60)) * 60 * 1000;
      const lastSeenMs = new Date(sess.last_seen_at).getTime();
      if (!Number.isNaN(lastSeenMs) && nowMs - lastSeenMs > idleTimeoutMs) {
        db.prepare("UPDATE user_sessions SET revoked = 1, revoked_at = ?, revoked_by = 'IDLE_TIMEOUT' WHERE id = ?")
          .run(new Date(nowMs).toISOString(), sess.id);
        logSecurityEvent(db, {
          eventType: 'SESSION_REVOKED',
          severity: 'INFO',
          actorName: String(row.name || ''),
          targetEmail: String(row.email || ''),
          ipAddress: getClientIp(req),
          summary: `Sessão de ${row.name} encerrada automaticamente por inatividade (${settings.idle_timeout_minutes} min).`,
        });
        return { context: null, invalidCookie: true };
      }

      // Atualiza last_seen_at a cada 60s para evitar escritas excessivas no SQLite
      if (Number.isNaN(lastSeenMs) || nowMs - lastSeenMs >= 60_000) {
        db.prepare('UPDATE user_sessions SET last_seen_at = ? WHERE id = ?').run(
          new Date(nowMs).toISOString(),
          sess.id
        );
      }
    }
  }

  const user = mapSafeUser(row);
  const company =
    (user.company_id ? getCompanyById(db, user.company_id) : null) ||
    getDefaultCompany(db);
  const permissions = getRolePermissions(user.role);

  return {
    context: { user, company, permissions, payload },
    invalidCookie: false,
  };
}

export async function requireAuth(
  req: NextRequest,
  required?: Permission | readonly Permission[]
): Promise<
  | { auth: AuthContext; error?: never }
  | { auth?: never; error: NextResponse }
> {
  const { context, invalidCookie } = await getSessionContext(req);

  if (!context) {
    const res = NextResponse.json(
      { error: 'Sessão expirada ou não autenticada. Faça login novamente.' },
      { status: 401 }
    );
    if (invalidCookie) {
      clearSessionCookie(res);
    }
    return { error: res };
  }

  if (required) {
    const allowed = Array.isArray(required)
      ? hasAnyPermission(context.user.role, required)
      : hasPermission(context.user.role, required as Permission);

    if (!allowed) {
      return {
        error: NextResponse.json(
          { error: 'Você não tem permissão para realizar esta ação.' },
          { status: 403 }
        ),
      };
    }
  }

  return { auth: context };
}

export async function setSessionCookie(
  res: NextResponse,
  user: {
    id: number;
    email: string;
    name: string;
    role: Role;
    company_id: number | null;
    token_version: number;
  },
  req?: NextRequest
): Promise<string> {
  const db = getDb();
  const settings = getSecuritySettings(db);
  const maxHours = Math.max(1, Math.min(24, Number(settings.session_max_hours || 8)));
  const ttlSeconds = maxHours * 3600 || SESSION_TTL_SECONDS;
  const jti = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  db.prepare(
    `INSERT INTO user_sessions (jti, user_id, ip_address, user_agent, created_at, last_seen_at, expires_at, revoked)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    jti,
    user.id,
    req ? getClientIp(req) : null,
    req ? (req.headers.get('user-agent') || '').slice(0, 260) : null,
    now.toISOString(),
    now.toISOString(),
    expiresAt.toISOString()
  );

  const token = await signSessionToken(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      companyId: user.company_id,
      tv: Math.max(1, Number(user.token_version || 1)),
      jti,
    },
    ttlSeconds
  );

  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ttlSeconds,
  });

  return token;
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export function revokeSessionByJti(db: DatabaseSync, jti: string, actorName: string): void {
  db.prepare(
    'UPDATE user_sessions SET revoked = 1, revoked_at = ?, revoked_by = ? WHERE jti = ? AND revoked = 0'
  ).run(new Date().toISOString(), actorName, jti);
}

export function revokeAllUserSessions(
  db: DatabaseSync,
  userId: number,
  actorName: string,
  exceptJti?: string | null
): number {
  const now = new Date().toISOString();
  if (exceptJti) {
    const r = db
      .prepare(
        'UPDATE user_sessions SET revoked = 1, revoked_at = ?, revoked_by = ? WHERE user_id = ? AND jti <> ? AND revoked = 0'
      )
      .run(now, actorName, userId, exceptJti);
    return Number(r.changes || 0);
  }
  const r = db
    .prepare(
      'UPDATE user_sessions SET revoked = 1, revoked_at = ?, revoked_by = ? WHERE user_id = ? AND revoked = 0'
    )
    .run(now, actorName, userId);
  return Number(r.changes || 0);
}
