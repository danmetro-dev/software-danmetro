import { isValidRole, type Role } from './rbac';

export const SESSION_COOKIE_NAME = 'danmetro_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 horas

export interface SessionPayload {
  sub: number;
  email: string;
  name: string;
  role: Role;
  companyId: number | null;
  tv: number;
  iat: number;
  exp: number;
}

export type SessionInput = Omit<SessionPayload, 'iat' | 'exp'>;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function getAuthSecret(): string {
  return (
    process.env.DANMETRO_AUTH_SECRET ||
    process.env.AUTH_SECRET ||
    'danmetro-local-dev-secret-v1-change-in-prod'
  );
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

export async function signSessionToken(
  input: SessionInput,
  ttlSeconds: number = SESSION_TTL_SECONDS
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    ...input,
    iat: now,
    exp: now + ttlSeconds,
  };

  const headerPart = encodeJsonPart({ alg: 'HS256', typ: 'JWT' });
  const payloadPart = encodeJsonPart(payload);
  const signingInput = `${headerPart}.${payloadPart}`;

  const key = await getHmacKey('sign');
  const sigBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(signingInput)
  );
  const sigPart = bytesToBase64Url(new Uint8Array(sigBuffer));

  return `${signingInput}.${sigPart}`;
}

export async function verifySessionToken(
  token: string | null | undefined
): Promise<SessionPayload | null> {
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
      typ?: string;
    };
    if (header.alg !== 'HS256') return null;

    const payload = JSON.parse(
      textDecoder.decode(base64UrlToBytes(payloadPart))
    ) as Partial<SessionPayload>;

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
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}
