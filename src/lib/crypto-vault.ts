import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type VaultPurpose = 'mfa-secret' | 'backup-archive' | 'sensitive-field';

const DATA_DIR = path.join(process.cwd(), 'data');
const LOCAL_KEY_FILE = path.join(DATA_DIR, '.danmetro.key');
const TEXT_PREFIX = 'enc:v1:';
const ENVELOPE_MAGIC = Buffer.from('DMBK', 'ascii');
const ENVELOPE_VERSION = 1;

let cachedMasterKey: Buffer | null = null;
let cachedKeySource: 'ENV' | 'LOCAL_KEY_FILE' | null = null;

function loadOrCreateMasterKey(): { key: Buffer; source: 'ENV' | 'LOCAL_KEY_FILE' } {
  if (cachedMasterKey && cachedKeySource) {
    return { key: cachedMasterKey, source: cachedKeySource };
  }

  const envRaw = (process.env.DANMETRO_DATA_KEY || '').trim();
  if (envRaw.length >= 32) {
    const key = /^[0-9a-fA-F]{64}$/.test(envRaw)
      ? Buffer.from(envRaw, 'hex')
      : crypto.createHash('sha256').update(envRaw, 'utf8').digest();
    cachedMasterKey = key;
    cachedKeySource = 'ENV';
    return { key, source: 'ENV' };
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(LOCAL_KEY_FILE)) {
    const hex = fs.readFileSync(LOCAL_KEY_FILE, 'utf8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(hex)) {
      const key = Buffer.from(hex, 'hex');
      cachedMasterKey = key;
      cachedKeySource = 'LOCAL_KEY_FILE';
      return { key, source: 'LOCAL_KEY_FILE' };
    }
  }

  const fresh = crypto.randomBytes(32);
  fs.writeFileSync(LOCAL_KEY_FILE, `${fresh.toString('hex')}\n`, { mode: 0o600 });
  cachedMasterKey = fresh;
  cachedKeySource = 'LOCAL_KEY_FILE';
  return { key: fresh, source: 'LOCAL_KEY_FILE' };
}

function deriveSubkey(purpose: VaultPurpose): Buffer {
  const { key } = loadOrCreateMasterKey();
  const salt = Buffer.from('danmetro-vault-hkdf-salt-v1', 'utf8');
  const info = Buffer.from(`danmetro:${purpose}`, 'utf8');
  return Buffer.from(crypto.hkdfSync('sha256', key, salt, info, 32));
}

export function getVaultKeyStatus(): {
  source: 'ENV' | 'LOCAL_KEY_FILE';
  strong: boolean;
  fingerprint: string;
} {
  const { key, source } = loadOrCreateMasterKey();
  const fingerprint = crypto.createHash('sha256').update(key).digest('hex').slice(0, 12).toUpperCase();
  return {
    source,
    strong: key.length === 32,
    fingerprint,
  };
}

/**
 * Criptografa uma string em repouso usando AES-256-GCM (IV 96-bit aleatório + Auth Tag 128-bit).
 */
export function encryptText(plaintext: string, purpose: VaultPurpose = 'sensitive-field'): string {
  const subkey = deriveSubkey(purpose);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', subkey, iv);
  cipher.setAAD(Buffer.from(purpose, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${TEXT_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Descriptografa e autentica uma string cifrada via AES-256-GCM.
 * Lança erro caso o dado tenha sido adulterado ou a chave não corresponda.
 */
export function decryptText(payload: string, purpose: VaultPurpose = 'sensitive-field'): string {
  if (!payload.startsWith(TEXT_PREFIX)) {
    throw new Error('Formato de dado criptografado inválido.');
  }
  const rest = payload.slice(TEXT_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) {
    throw new Error('Estrutura de envelope AES-256-GCM corrompida.');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const ciphertext = Buffer.from(dataHex, 'hex');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('IV ou AuthTag inválidos.');
  }
  const subkey = deriveSubkey(purpose);
  const decipher = crypto.createDecipheriv('aes-256-gcm', subkey, iv);
  decipher.setAAD(Buffer.from(purpose, 'utf8'));
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString('utf8');
}

/**
 * Criptografa um Buffer binário (ex.: backup SQLite) em envelope autenticado AES-256-GCM (.dmbak.enc).
 * Formato: [4B magic "DMBK"][1B ver=1][4B headerLen][header JSON (AAD)][12B IV][16B AuthTag][ciphertext]
 */
export function encryptBuffer(
  plainBuf: Buffer,
  purpose: VaultPurpose,
  headerMeta: Record<string, unknown>
): Buffer {
  const subkey = deriveSubkey(purpose);
  const headerBytes = Buffer.from(JSON.stringify(headerMeta), 'utf8');
  const headerLenBuf = Buffer.alloc(4);
  headerLenBuf.writeUInt32BE(headerBytes.length, 0);

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', subkey, iv);
  cipher.setAAD(headerBytes);
  const ciphertext = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([
    ENVELOPE_MAGIC,
    Buffer.from([ENVELOPE_VERSION]),
    headerLenBuf,
    headerBytes,
    iv,
    tag,
    ciphertext,
  ]);
}

/**
 * Descriptografa e valida autenticidade de um envelope .dmbak.enc.
 */
export function decryptBuffer(
  envelope: Buffer,
  purpose: VaultPurpose
): { header: Record<string, unknown>; data: Buffer } {
  if (envelope.length < 4 + 1 + 4 + 12 + 16) {
    throw new Error('Envelope de backup truncado ou inválido.');
  }
  if (!envelope.subarray(0, 4).equals(ENVELOPE_MAGIC)) {
    throw new Error('Assinatura mágica do backup Danmetro inválida.');
  }
  const version = envelope[4];
  if (version !== ENVELOPE_VERSION) {
    throw new Error(`Versão de envelope não suportada: v${version}.`);
  }
  const headerLen = envelope.readUInt32BE(5);
  const headerEnd = 9 + headerLen;
  if (headerEnd + 28 > envelope.length) {
    throw new Error('Cabeçalho de backup corrompido.');
  }

  const headerBytes = envelope.subarray(9, headerEnd);
  const iv = envelope.subarray(headerEnd, headerEnd + 12);
  const tag = envelope.subarray(headerEnd + 12, headerEnd + 28);
  const ciphertext = envelope.subarray(headerEnd + 28);

  const subkey = deriveSubkey(purpose);
  const decipher = crypto.createDecipheriv('aes-256-gcm', subkey, iv);
  decipher.setAAD(headerBytes);
  decipher.setAuthTag(tag);
  const data = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  const header = JSON.parse(headerBytes.toString('utf8')) as Record<string, unknown>;
  return { header, data };
}
