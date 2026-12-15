import crypto from 'node:crypto';

export interface ValidatedFileInfo {
  valid: boolean;
  detectedMime?: string;
  canonicalExt?: string;
  sha256?: string;
  reason?: string;
}

/**
 * Inspeção rigorosa de Magic Bytes (assinatura binária real) — OWASP File Upload Cheat Sheet.
 * Impede spoofing de Content-Type ou arquivos HTML/SVG/executáveis disfarçados de imagem/PDF.
 */
export function inspectFileMagicBytes(bytes: Buffer, claimedMime: string): ValidatedFileInfo {
  if (!bytes || bytes.length < 8) {
    return { valid: false, reason: 'Arquivo vazio ou muito pequeno para ser válido.' };
  }

  // Bloqueio explícito de payloads HTML/SVG/Script disfarçados
  const headAscii = bytes.subarray(0, Math.min(bytes.length, 512)).toString('utf8').toLowerCase();
  if (
    headAscii.includes('<svg') ||
    headAscii.includes('<html') ||
    headAscii.includes('<script') ||
    headAscii.includes('<!doctype html')
  ) {
    return {
      valid: false,
      reason: 'Bloqueio de segurança: conteúdo HTML/SVG/Script detectado no arquivo enviado.',
    };
  }

  let detectedMime: string | null = null;
  let canonicalExt: string | null = null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedMime = 'image/jpeg';
    canonicalExt = '.jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detectedMime = 'image/png';
    canonicalExt = '.png';
  }
  // GIF: GIF87a or GIF89a
  else if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    detectedMime = 'image/gif';
    canonicalExt = '.gif';
  }
  // WEBP: RIFF....WEBP
  else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x50 &&
    bytes[11] === 0x42
  ) {
    detectedMime = 'image/webp';
    canonicalExt = '.webp';
  }
  // PDF: %PDF-
  else if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    detectedMime = 'application/pdf';
    canonicalExt = '.pdf';
  }

  if (!detectedMime || !canonicalExt) {
    return {
      valid: false,
      reason:
        'Assinatura binária (Magic Bytes) não reconhecida. Envie apenas arquivos autênticos JPG, PNG, WEBP, GIF ou PDF.',
    };
  }

  const normalizedClaimed = String(claimedMime || '').toLowerCase().trim();
  if (
    normalizedClaimed &&
    normalizedClaimed !== 'application/octet-stream' &&
    normalizedClaimed !== detectedMime &&
    !(normalizedClaimed === 'image/jpg' && detectedMime === 'image/jpeg')
  ) {
    return {
      valid: false,
      reason: `Divergência entre o tipo declarado (${normalizedClaimed}) e o conteúdo real (${detectedMime}). Envio bloqueado.`,
    };
  }

  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  return {
    valid: true,
    detectedMime,
    canonicalExt,
    sha256,
  };
}

/**
 * Sanitiza nome de arquivo para cabeçalho Content-Disposition (previne HTTP Header Injection e path traversal).
 */
export function sanitizeDownloadFilename(rawName: string): string {
  const base = rawName.replace(/^.*[\\/]/, '');
  const clean = base
    .replace(/[\r\n\0"<>|:*?]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return clean || 'anexo-danmetro';
}
