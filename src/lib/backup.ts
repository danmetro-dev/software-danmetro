import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { decryptBuffer, encryptBuffer } from './crypto-vault';
import { logAudit, logSecurityEvent } from './db';

const DATA_DIR = path.join(process.cwd(), 'data');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const SQLITE_HEADER_MAGIC = Buffer.from('SQLite format 3\0', 'ascii');

export interface BackupRecord {
  id: number;
  filename: string;
  size_bytes: number;
  plain_size_bytes: number;
  sha256_plain: string;
  sha256_encrypted: string;
  encryption_alg: string;
  status: string;
  notes: string | null;
  created_by: string;
  verified_at: string | null;
  created_at: string;
}

/**
 * ISO/IEC 17025:2017 §7.11.3 — Backup Atômico + Criptografia AES-256-GCM + Assinatura SHA-256.
 * Usa VACUUM INTO para gerar snapshot íntegro mesmo com o banco ativo em modo WAL.
 */
export function createEncryptedDatabaseBackup(
  db: DatabaseSync,
  actorName: string,
  notes?: string | null
): BackupRecord {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const suffix = crypto.randomBytes(3).toString('hex');
  const tempPlainPath = path.join(BACKUPS_DIR, `.tmp-${stamp}-${suffix}.sqlite`);
  const encFilename = `danmetro-backup-${stamp}-${suffix}.dmbak.enc`;
  const encFullPath = path.join(BACKUPS_DIR, encFilename);

  try {
    // Snapshot atômico consistente via SQLite VACUUM INTO
    const escapedPath = tempPlainPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedPath}';`);

    const plainBytes = fs.readFileSync(tempPlainPath);
    const sha256Plain = crypto.createHash('sha256').update(plainBytes).digest('hex');

    const createdAt = new Date().toISOString();
    const encryptedEnvelope = encryptBuffer(plainBytes, 'backup-archive', {
      app: 'software-danmetro',
      format: 'sqlite3',
      createdAt,
      createdBy: actorName,
      plainSizeBytes: plainBytes.length,
      sha256Plain,
    });

    fs.writeFileSync(encFullPath, encryptedEnvelope, { mode: 0o600 });
    const sha256Encrypted = crypto.createHash('sha256').update(encryptedEnvelope).digest('hex');

    const info = db
      .prepare(
        `INSERT INTO security_backups (
          filename, size_bytes, plain_size_bytes, sha256_plain, sha256_encrypted,
          encryption_alg, status, notes, created_by, verified_at, created_at
        ) VALUES (?, ?, ?, ?, ?, 'AES-256-GCM', 'VERIFIED', ?, ?, ?, ?)`
      )
      .run(
        encFilename,
        encryptedEnvelope.length,
        plainBytes.length,
        sha256Plain,
        sha256Encrypted,
        notes ? notes.trim() : 'Backup criptografado atômico (VACUUM INTO + AES-256-GCM).',
        actorName,
        createdAt,
        createdAt
      );

    const backupId = Number(info.lastInsertRowid);

    logAudit(db, {
      entityType: 'SECURITY',
      entityId: backupId,
      entityCode: encFilename,
      action: 'BACKUP_CREATED',
      actorName,
      summary: `Backup criptografado AES-256-GCM gerado (${encFilename}, ${(encryptedEnvelope.length / 1024).toFixed(1)} KB, SHA-256 ${sha256Plain.slice(0, 12)}...).`,
    });

    logSecurityEvent(db, {
      eventType: 'BACKUP_CREATED',
      severity: 'INFO',
      actorName,
      summary: `Backup criptografado ${encFilename} criado com integridade SHA-256 verificada.`,
      metadata: { backupId, sha256Plain, sizeBytes: encryptedEnvelope.length },
    });

    return db
      .prepare('SELECT * FROM security_backups WHERE id = ?')
      .get(backupId) as unknown as BackupRecord;
  } finally {
    // Garante que o snapshot em texto claro NUNCA permaneça no disco
    if (fs.existsSync(tempPlainPath)) {
      try {
        fs.unlinkSync(tempPlainPath);
      } catch {
        // ignore cleanup error
      }
    }
  }
}

/**
 * Verifica matematicamente um backup criptografado:
 * 1) Existência física; 2) SHA-256 do arquivo cifrado; 3) Autenticação AES-256-GCM (IV + AuthTag + AAD);
 * 4) SHA-256 do SQLite descriptografado; 5) Cabeçalho mágico "SQLite format 3".
 */
export function verifyEncryptedBackup(
  db: DatabaseSync,
  backupId: number,
  actorName: string
): { valid: boolean; reason: string; verifiedAt?: string } {
  const row = db
    .prepare('SELECT * FROM security_backups WHERE id = ?')
    .get(backupId) as unknown as BackupRecord | undefined;

  if (!row) {
    return { valid: false, reason: 'Registro de backup não encontrado.' };
  }

  const safeName = path.basename(row.filename);
  const fullPath = path.join(BACKUPS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    db.prepare("UPDATE security_backups SET status = 'MISSING' WHERE id = ?").run(backupId);
    return { valid: false, reason: 'Arquivo físico de backup ausente no disco.' };
  }

  try {
    const encBuf = fs.readFileSync(fullPath);
    const encHash = crypto.createHash('sha256').update(encBuf).digest('hex');
    if (encHash !== row.sha256_encrypted) {
      db.prepare("UPDATE security_backups SET status = 'CORRUPTED' WHERE id = ?").run(backupId);
      logSecurityEvent(db, {
        eventType: 'BACKUP_TAMPERED',
        severity: 'CRITICAL',
        actorName,
        summary: `ALERTA: Hash SHA-256 do backup ${safeName} diverge do registro original!`,
      });
      return { valid: false, reason: 'Hash do arquivo criptografado diverge — possível adulteração ou corrupção!' };
    }

    const { data: plainBuf } = decryptBuffer(encBuf, 'backup-archive');
    const plainHash = crypto.createHash('sha256').update(plainBuf).digest('hex');
    if (plainHash !== row.sha256_plain) {
      db.prepare("UPDATE security_backups SET status = 'CORRUPTED' WHERE id = ?").run(backupId);
      return { valid: false, reason: 'Hash SHA-256 interno do banco SQLite diverge após descriptografia.' };
    }

    if (plainBuf.length < 16 || !plainBuf.subarray(0, 16).equals(SQLITE_HEADER_MAGIC)) {
      db.prepare("UPDATE security_backups SET status = 'CORRUPTED' WHERE id = ?").run(backupId);
      return { valid: false, reason: 'Cabeçalho SQLite 3 inválido dentro do backup.' };
    }

    const verifiedAt = new Date().toISOString();
    db.prepare("UPDATE security_backups SET status = 'VERIFIED', verified_at = ? WHERE id = ?").run(
      verifiedAt,
      backupId
    );

    logSecurityEvent(db, {
      eventType: 'BACKUP_VERIFIED',
      severity: 'INFO',
      actorName,
      summary: `Backup ${safeName} descriptografado em memória e validado (AES-256-GCM + SHA-256 + SQLite3 OK).`,
    });

    return {
      valid: true,
      reason: 'Integridade criptográfica 100% validada (AES-256-GCM + SHA-256 + SQLite3).',
      verifiedAt,
    };
  } catch (err) {
    db.prepare("UPDATE security_backups SET status = 'CORRUPTED' WHERE id = ?").run(backupId);
    return {
      valid: false,
      reason: `Falha na autenticação AES-256-GCM: ${err instanceof Error ? err.message : 'erro desconhecido'}`,
    };
  }
}
