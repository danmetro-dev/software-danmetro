import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Gera segredo criptográfico de 160 bits codificado em Base32 para TOTP (RFC 6238).
 */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

/**
 * Monta URI padrão otpauth:// compatível com Google Authenticator, Microsoft Authenticator, Authy e 1Password.
 */
export function buildOtpAuthUri(
  accountEmail: string,
  secretBase32: string,
  issuer = 'DANMETRO'
): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${iss}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
}

function computeHotp(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(codeInt % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

/**
 * Valida código TOTP de 6 dígitos com tolerância de ±1 janela (30s) e bloqueio anti-replay.
 */
export function verifyTotpCode(
  secretBase32: string,
  inputCode: string,
  options?: { window?: number; lastUsedStep?: number | null; nowMs?: number }
): { valid: boolean; step?: number } {
  const clean = String(inputCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) {
    return { valid: false };
  }
  const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  const currentStep = Math.floor(nowSec / TOTP_STEP_SECONDS);
  const window = options?.window ?? 1;
  const lastStep = options?.lastUsedStep ?? null;
  const inputBuf = Buffer.from(clean, 'utf8');

  for (let delta = -window; delta <= window; delta++) {
    const step = currentStep + delta;
    if (lastStep !== null && step <= lastStep) continue;
    const expected = computeHotp(secretBase32, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (crypto.timingSafeEqual(inputBuf, expectedBuf)) {
      return { valid: true, step };
    }
  }
  return { valid: false };
}

function hashRecoveryCode(normalizedCode: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(12).toString('hex');
  const digest = crypto
    .createHash('sha256')
    .update(`${salt}:${normalizedCode}`, 'utf8')
    .digest('hex');
  return `rc1$${salt}$${digest}`;
}

/**
 * Gera 8 códigos de recuperação de uso único (formato XXXX-XXXX) e seus hashes para armazenamento seguro.
 */
export function generateRecoveryCodes(count = 8): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];

  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += RECOVERY_ALPHABET[bytes[j] % RECOVERY_ALPHABET.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    plainCodes.push(formatted);
    hashedCodes.push(hashRecoveryCode(raw));
  }
  return { plainCodes, hashedCodes };
}

/**
 * Verifica e consome um código de recuperação (uso único), removendo-o da lista de hashes restantes.
 */
export function consumeRecoveryCode(
  inputCode: string,
  storedHashes: string[]
): { valid: boolean; remainingHashes: string[] } {
  const normalized = String(inputCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (normalized.length !== 8) {
    return { valid: false, remainingHashes: storedHashes };
  }

  let matchedIdx = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    const parts = storedHashes[i].split('$');
    if (parts.length !== 3 || parts[0] !== 'rc1') continue;
    const candidate = hashRecoveryCode(normalized, parts[1]);
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(storedHashes[i], 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      matchedIdx = i;
      break;
    }
  }

  if (matchedIdx === -1) {
    return { valid: false, remainingHashes: storedHashes };
  }

  const remainingHashes = storedHashes.filter((_, idx) => idx !== matchedIdx);
  return { valid: true, remainingHashes };
}
