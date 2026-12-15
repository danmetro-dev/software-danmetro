import { isValidRole, type Role } from './rbac';

export const SESSION_COOKIE_NAME = 'danmetro_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 horas padrão
const MFA_CHALLENGE_TTL_SECONDS = 60 * 5; // 5 minutos para digitar código 2FA
const DEV_FALLBACK_SECRET = 'danmetro-local-dev-secret-v1-change-in-prod';

export interface SessionPayload {
  sub: number;
  email: string;
  name: string;
  role: Role;
  companyId: number | null;
  tv: number;
  jti?: string;
  iat: number;
  exp: number;
}

export interface MfaChallengePayload {
  purpose: 'mfa_challenge';
  sub: number;
  tv: number;
  iat: number;
  exp: number;
}

export type SessionInput = Omit<SessionPayload, 'iat' | 'exp'>;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function getAuthSecretStatus(): {
  configured: boolean;
  strong: boolean;
  mode: 'ENV' | 'DEV_FALLBACK';
} {
  const envSecret = (process.env.DANMETRO_AUTH_SECRET || process.env.AUTH_SECRET || '').trim();
  if (envSecret.length > 0) {
    return {
      configured: true,
      strong: envSecret.length >= 32 && envSecret !== DEV_FALLBACK_SECRET,
      mode: 'ENV',
    };
  }
  return { configured: false, strong: false, mode: 'DEV_FALLBACK' };
}

function getAuthSecret(): string {
  const envSecret = (process.env.DANMETRO_AUTH_SECRET || process.env.AUTH_SECRET || '').trim();
  if (envSecret.length >= 32) {
    return envSecret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'FALHA DE SEGURANÇA: DANMETRO_AUTH_SECRET não configurado ou menor que 32 caracteres em produção. Execute "node scripts/generate-secrets.mjs".'
    );
  }
  return envSecret || DEV_FALLBACK_SECRET;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeJsonPart(obj: unknown): string {
  return bytesToBase64Url(textEncoder.encode(JSON.stringify(obj)));
}

async function getHmacKey(usage: 'sign' | 'verify'): Promise<CryptoKey> {
  const secretBytes = textEncoder.encode(getAuthSecret());
  return crypto.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage]
  );
}

async function signRawJwt(payload: Record<string, unknown>): Promise<string> {
  const headerPart = encodeJsonPart({ alg: 'HS256', typ: 'JWT' });
  const payloadPart = encodeJsonPart(payload);
  const signingInput = `${headerPart}.${payloadPart}`;
  const key = await getHmacKey('sign');
  const sigBuffer = await crypto.subtle.sign('HMAC', key, textEncoder.encode(signingInput));
  const sigPart = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${signingInput}.${sigPart}`;
}

async function verifyRawJwt(token: string | null | undefined): Promise<Record<string, unknown> | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = parts;
  if (!headerPart || !payloadPart || !sigPart) return null;

  try {
    const key = await getHmacKey('verify');
    const signingInput = `${headerPart}.${payloadPart}`;
    const sigBytes = base64UrlToBytes(sigPart);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      textEncoder.encode(signingInput)
    );
    if (!valid) return null;

    const header = JSON.parse(textDecoder.decode(base64UrlToBytes(headerPart))) as {
      alg?: string;
    };
    if (header.alg !== 'HS256') return null;

    return JSON.parse(textDecoder.decode(base64UrlToBytes(payloadPart))) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function signSessionToken(
  input: SessionInput,
  ttlSeconds: number = SESSION_TTL_SECONDS
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    ...input,
    jti: input.jti || crypto.randomUUID(),
    iat: now,
    exp: now + ttlSeconds,
  };
  return signRawJwt(payload as unknown as Record<string, unknown>);
}

export async function verifySessionToken(
  token: string | null | undefined
): Promise<SessionPayload | null> {
  const payload = (await verifyRawJwt(token)) as Partial<SessionPayload> | null;
  if (!payload) return null;
  if ((payload as Record<string, unknown>).purpose) return null;

  if (
    typeof payload.sub !== 'number' ||
    !Number.isInteger(payload.sub) ||
    payload.sub <= 0 ||
    typeof payload.email !== 'string' ||
    typeof payload.name !== 'string' ||
    typeof payload.role !== 'string' ||
    !isValidRole(payload.role) ||
    typeof payload.tv !== 'number' ||
    !Number.isInteger(payload.tv) ||
    payload.tv < 1 ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number'
  ) {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) return null;

  return {
    sub: payload.sub,
    email: payload.email,
    name: payload.name,
    role: payload.role,
    companyId: typeof payload.companyId === 'number' ? payload.companyId : null,
    tv: payload.tv,
    jti: typeof payload.jti === 'string' ? payload.jti : undefined,
    iat: payload.iat,
    exp: payload.exp,
  };
}

/**
 * Emite token temporário (5 min) após validação da senha, exigindo código 2FA TOTP antes de abrir a sessão.
 */
export async function signMfaChallengeToken(userId: number, tokenVersion: number): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: MfaChallengePayload = {
    purpose: 'mfa_challenge',
    sub: userId,
    tv: tokenVersion,
    iat: now,
    exp: now + MFA_CHALLENGE_TTL_SECONDS,
  };
  return signRawJwt(payload as unknown as Record<string, unknown>);
}

export async function verifyMfaChallengeToken(
  token: string | null | undefined
): Promise<MfaChallengePayload | null> {
  const payload = (await verifyRawJwt(token)) as Partial<MfaChallengePayload> | null;
  if (!payload || payload.purpose !== 'mfa_challenge') return null;
  if (
    typeof payload.sub !== 'number' ||
    !Number.isInteger(payload.sub) ||
    payload.sub <= 0 ||
    typeof payload.tv !== 'number' ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number'
  ) {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) return null;
  return {
    purpose: 'mfa_challenge',
    sub: payload.sub,
    tv: payload.tv,
    iat: payload.iat,
    exp: payload.exp,
  };
}
