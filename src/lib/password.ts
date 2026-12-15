import crypto from 'node:crypto';
import { MAX_PASSWORD_LENGTH } from './security-password';

const SCRYPT_KEYLEN = 64;
const SCRYPT_PREFIX = 'scrypt';
const DUMMY_SALT = '0123456789abcdef0123456789abcdef';

export function getDefaultDemoPassword(): string {
  return process.env.DANMETRO_DEFAULT_PASSWORD || 'Danmetro@2026';
}

export function hashPassword(password: string): string {
  const safe = String(password || '').slice(0, MAX_PASSWORD_LENGTH);
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(safe, salt, SCRYPT_KEYLEN).toString('hex');
  return `${SCRYPT_PREFIX}$${salt}$${derived}`;
}

export function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): boolean {
  if (!password || !storedHash || password.length > MAX_PASSWORD_LENGTH) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== SCRYPT_PREFIX) return false;

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || expectedHex.length % 2 !== 0) return false;

  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * Executa derivação scrypt dummy quando o e-mail não existe no banco,
 * normalizando o tempo de resposta para impedir enumeração de usuários via timing attack.
 */
export function dummyVerifyPassword(password: string): void {
  try {
    const safe = String(password || 'dummy').slice(0, MAX_PASSWORD_LENGTH);
    crypto.scryptSync(safe, DUMMY_SALT, SCRYPT_KEYLEN);
  } catch {
    // ignore
  }
}

/**
 * Verifica se o hash armazenado ainda corresponde à senha padrão inicial (alerta no /seguranca).
 */
export function isUsingDefaultDemoPassword(storedHash: string | null | undefined): boolean {
  return verifyPassword(getDefaultDemoPassword(), storedHash);
}
