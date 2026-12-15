import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getDb, getSecuritySettings, logAudit, logSecurityEvent } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { decryptText, encryptText } from '@/lib/crypto-vault';
import {
  buildOtpAuthUri,
  consumeRecoveryCode,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from '@/lib/totp';
import { getClientIp, requireAuth, revokeAllUserSessions } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  const db = getDb();
  const row = db
    .prepare('SELECT mfa_enabled, mfa_recovery_hashes_json FROM users WHERE id = ?')
    .get(auth.user.id) as
    | { mfa_enabled: number | null; mfa_recovery_hashes_json: string | null }
    | undefined;
  const settings = getSecuritySettings(db);

  let recoveryCodesRemaining = 0;
  if (row?.mfa_recovery_hashes_json) {
    try {
      const parsed = JSON.parse(row.mfa_recovery_hashes_json);
      if (Array.isArray(parsed)) recoveryCodesRemaining = parsed.length;
    } catch {
      recoveryCodesRemaining = 0;
    }
  }

  return NextResponse.json({
    enabled: Number(row?.mfa_enabled || 0) === 1,
    recoveryCodesRemaining,
    requireMfaAdmin: Number(settings.require_mfa_admin || 0) === 1,
  });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req);
  if (error) return error;

  let body: { action?: unknown; secret?: unknown; code?: unknown; currentPassword?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const action = String(body.action || 'setup');
  const db = getDb();
  const ip = getClientIp(req);

  if (action === 'setup') {
    const secret = generateTotpSecret();
    const otpauthUri = buildOtpAuthUri(auth.user.email, secret, 'DANMETRO');
    const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });
    return NextResponse.json({ secret, otpauthUri, qrDataUrl });
  }

  const userRow = db
    .prepare(
      'SELECT password_hash, mfa_enabled, mfa_secret_enc, mfa_recovery_hashes_json, mfa_last_step FROM users WHERE id = ?'
    )
    .get(auth.user.id) as
    | {
        password_hash: string | null;
        mfa_enabled: number | null;
        mfa_secret_enc: string | null;
        mfa_recovery_hashes_json: string | null;
        mfa_last_step: number | null;
      }
    | undefined;

  if (!userRow) {
    return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  }

  const currentPassword = String(body.currentPassword || '');
  if (!verifyPassword(currentPassword, userRow.password_hash)) {
    return NextResponse.json(
      { error: 'Senha atual incorreta. Confirme sua senha para alterar o 2FA.' },
      { status: 400 }
    );
  }

  if (action === 'enable') {
    const secret = String(body.secret || '').trim().toUpperCase();
    const code = String(body.code || '').trim();
    if (secret.length < 16) {
      return NextResponse.json({ error: 'Segredo TOTP inválido. Gere um novo QR Code.' }, { status: 400 });
    }
    const check = verifyTotpCode(secret, code, { window: 1 });
    if (!check.valid || check.step === undefined) {
      return NextResponse.json(
        { error: 'Código de 6 dígitos incorreto. Confira o horário do celular e tente novamente.' },
        { status: 400 }
      );
    }

    const encryptedSecret = encryptText(secret, 'mfa-secret');
    const { plainCodes, hashedCodes } = generateRecoveryCodes(8);

    db.prepare(
      `UPDATE users SET
         mfa_enabled = 1,
         mfa_secret_enc = ?,
         mfa_recovery_hashes_json = ?,
         mfa_last_step = ?,
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(encryptedSecret, JSON.stringify(hashedCodes), check.step, auth.user.id);

    logAudit(db, {
      entityType: 'SECURITY',
      entityId: auth.user.id,
      entityCode: auth.user.email,
      action: 'MFA_ENABLED',
      actorName: auth.user.name,
      ipAddress: ip,
      summary: `${auth.user.name} ativou a autenticação em dois fatores (2FA TOTP) com 8 códigos de recuperação.`,
    });

    logSecurityEvent(db, {
      eventType: 'MFA_ENABLED',
      severity: 'INFO',
      actorName: auth.user.name,
      targetEmail: auth.user.email,
      ipAddress: ip,
      summary: `2FA TOTP ativado para ${auth.user.email} (segredo protegido em AES-256-GCM).`,
    });

    return NextResponse.json({ ok: true, recoveryCodes: plainCodes });
  }

  if (action === 'disable') {
    if (Number(userRow.mfa_enabled || 0) !== 1 || !userRow.mfa_secret_enc) {
      return NextResponse.json({ error: 'O 2FA já está desativado nesta conta.' }, { status: 400 });
    }
    const code = String(body.code || '').trim();
    let validCode = false;
    try {
      const secret = decryptText(userRow.mfa_secret_enc, 'mfa-secret');
      validCode = verifyTotpCode(secret, code, { window: 1 }).valid;
    } catch {
      validCode = false;
    }
    if (!validCode && userRow.mfa_recovery_hashes_json) {
      try {
        const hashes = JSON.parse(userRow.mfa_recovery_hashes_json) as string[];
        validCode = consumeRecoveryCode(code, hashes).valid;
      } catch {
        validCode = false;
      }
    }
    if (!validCode) {
      return NextResponse.json(
        { error: 'Informe um código 2FA (ou código de recuperação) válido para desativar.' },
        { status: 400 }
      );
    }

    db.prepare(
      `UPDATE users SET
         mfa_enabled = 0,
         mfa_secret_enc = NULL,
         mfa_recovery_hashes_json = NULL,
         mfa_last_step = NULL,
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(auth.user.id);

    revokeAllUserSessions(db, auth.user.id, auth.user.name, auth.payload.jti);

    logAudit(db, {
      entityType: 'SECURITY',
      entityId: auth.user.id,
      entityCode: auth.user.email,
      action: 'MFA_DISABLED',
      actorName: auth.user.name,
      ipAddress: ip,
      severity: 'HIGH',
      summary: `${auth.user.name} desativou a autenticação em dois fatores (2FA).`,
    });

    logSecurityEvent(db, {
      eventType: 'MFA_DISABLED',
      severity: 'HIGH',
      actorName: auth.user.name,
      targetEmail: auth.user.email,
      ipAddress: ip,
      summary: `2FA TOTP desativado na conta ${auth.user.email}.`,
    });

    return NextResponse.json({ ok: true });
  }

  if (action === 'regenerate_recovery') {
    if (Number(userRow.mfa_enabled || 0) !== 1 || !userRow.mfa_secret_enc) {
      return NextResponse.json({ error: 'Ative o 2FA antes de gerar novos códigos de recuperação.' }, { status: 400 });
    }
    const { plainCodes, hashedCodes } = generateRecoveryCodes(8);
    db.prepare("UPDATE users SET mfa_recovery_hashes_json = ?, updated_at = datetime('now') WHERE id = ?").run(
      JSON.stringify(hashedCodes),
      auth.user.id
    );
    logSecurityEvent(db, {
      eventType: 'MFA_ENABLED',
      severity: 'INFO',
      actorName: auth.user.name,
      targetEmail: auth.user.email,
      ipAddress: ip,
      summary: `${auth.user.name} regenerou 8 novos códigos de recuperação 2FA.`,
    });
    return NextResponse.json({ ok: true, recoveryCodes: plainCodes });
  }

  return NextResponse.json({ error: 'Ação 2FA inválida.' }, { status: 400 });
}
