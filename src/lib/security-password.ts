export interface PasswordPolicyResult {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  errors: string[];
}

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

const COMMON_BLOCKLIST = new Set([
  'danmetro@2026',
  'danmetro2026',
  'danmetro@2025',
  'danmetro123',
  'danmetro@123',
  '1234567890',
  '123456789012',
  'password123',
  'password@123',
  'admin@12345',
  'admin123456',
  'qwerty12345',
  'mudar@12345',
  'senha@12345',
  'iso17025@2026',
]);

export function validatePasswordPolicy(
  password: string,
  context?: { email?: string | null; name?: string | null }
): PasswordPolicyResult {
  const pwd = String(password || '');
  const errors: string[] = [];

  if (pwd.length < MIN_PASSWORD_LENGTH) {
    errors.push(`Mínimo de ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  if (pwd.length > MAX_PASSWORD_LENGTH) {
    errors.push(`Máximo de ${MAX_PASSWORD_LENGTH} caracteres.`);
  }

  const hasUpper = /[A-Z]/.test(pwd);
  const hasLower = /[a-z]/.test(pwd);
  const hasDigit = /\d/.test(pwd);
  const hasSymbol = /[^A-Za-z0-9]/.test(pwd);

  if (!hasUpper) errors.push('Inclua ao menos 1 letra maiúscula (A–Z).');
  if (!hasLower) errors.push('Inclua ao menos 1 letra minúscula (a–z).');
  if (!hasDigit) errors.push('Inclua ao menos 1 número (0–9).');
  if (!hasSymbol) errors.push('Inclua ao menos 1 caractere especial (!@#$%*&...).');

  const lower = pwd.toLowerCase();
  if (COMMON_BLOCKLIST.has(lower)) {
    errors.push('Senha muito comum ou senha padrão do sistema. Escolha outra.');
  }

  if (context?.email) {
    const localPart = context.email.split('@')[0]?.trim().toLowerCase() || '';
    if (localPart.length >= 4 && lower.includes(localPart)) {
      errors.push('A senha não pode conter seu e-mail de login.');
    }
  }
  if (context?.name) {
    const firstName = context.name.trim().split(/\s+/)[0]?.toLowerCase() || '';
    if (firstName.length >= 4 && lower.includes(firstName)) {
      errors.push('A senha não pode conter seu próprio nome.');
    }
  }

  let points = 0;
  if (pwd.length >= MIN_PASSWORD_LENGTH) points++;
  if (hasUpper && hasLower) points++;
  if (hasDigit && hasSymbol) points++;
  if (pwd.length >= 14 && errors.length === 0) points++;

  const score = Math.min(4, Math.max(0, errors.length > 0 ? Math.min(points, 2) : points)) as
    | 0
    | 1
    | 2
    | 3
    | 4;

  const labels: Record<0 | 1 | 2 | 3 | 4, string> = {
    0: 'Muito fraca',
    1: 'Fraca',
    2: 'Insuficiente',
    3: 'Forte',
    4: 'Excelente',
  };

  return {
    valid: errors.length === 0,
    score,
    label: labels[score],
    errors,
  };
}
