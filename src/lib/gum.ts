/**
 * Motor de Cálculo de Incerteza de Medição — ISO/IEC Guide 98-3 (GUM) & ILAC-G8
 * Software Danmetro — ABNT NBR ISO/IEC 17025:2017 (§7.6 & §7.8.6)
 */

export type DecisionRuleCode =
  | 'NAO_APLICAVEL'
  | 'ACEITACAO_SIMPLES'
  | 'BANDA_GUARDA_U'
  | 'APENAS_INCERTEZA'
  | 'CONFORME_CLIENTE';

export type ConformityVerdict =
  | 'SEM_DECLARACAO'
  | 'CONFORME'
  | 'NAO_CONFORME'
  | 'INDETERMINADO';

// Distribuição t de Student bicaudal para probabilidade de abrangência p = 95,45% (ISO GUM Tabela G.2)
const T_TABLE_9545: Array<[df: number, t: number]> = [
  [1, 13.97],
  [2, 4.53],
  [3, 3.31],
  [4, 2.87],
  [5, 2.65],
  [6, 2.52],
  [7, 2.43],
  [8, 2.37],
  [9, 2.32],
  [10, 2.28],
  [11, 2.25],
  [12, 2.23],
  [13, 2.21],
  [14, 2.2],
  [15, 2.18],
  [16, 2.17],
  [17, 2.16],
  [18, 2.15],
  [19, 2.14],
  [20, 2.13],
  [25, 2.11],
  [30, 2.09],
  [35, 2.07],
  [40, 2.06],
  [50, 2.05],
  [60, 2.04],
  [80, 2.03],
  [100, 2.02],
  [200, 2.01],
];

export function studentT9545(vEff: number): number {
  if (!Number.isFinite(vEff) || vEff >= 200) return 2.0;
  if (vEff <= 1) return 13.97;

  for (let i = 0; i < T_TABLE_9545.length - 1; i++) {
    const [df1, t1] = T_TABLE_9545[i];
    const [df2, t2] = T_TABLE_9545[i + 1];
    if (vEff >= df1 && vEff <= df2) {
      const ratio = (vEff - df1) / (df2 - df1);
      return Number((t1 + ratio * (t2 - t1)).toFixed(2));
    }
  }
  return 2.0;
}

export function parsePtNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined) return null;
  const cleaned = String(value).trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  // Support both "1.234,56" and "1234.56"
  const normalized =
    cleaned.includes(',') && cleaned.includes('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export interface CalibrationPointInput {
  id?: string;
  label?: string;
  unit: string;
  nominal: number; // Valor de referência / SMP ou VN
  readings_before: number[]; // Leituras L1, L2, L3... antes de ajuste (SMC / VI)
  readings_after?: number[]; // Leituras pós-ajuste (§7.8.4.1 d), opcional
  resolution: number; // Resolução do instrumento calibrado
  reading_type?: 'Digital' | 'Analógico';
  std_uncertainty_U?: number; // Incerteza expandida do padrão (U_p)
  std_k?: number; // Fator k do padrão (padrão 2.0)
  std_correction?: number; // Fator de correção do padrão a somar no nominal/SMP
  other_u_b?: number; // Outras contribuições Tipo B já como incerteza padrão (deriva, ambiente, histerese)
  ema?: number | null; // Erro Máximo Admissível (±EMA)
  decision_rule?: DecisionRuleCode;
  decimal_places?: number;
}

export interface CalibrationPointResult {
  id: string;
  label: string;
  unit: string;
  nominal: number;
  corrected_reference: number;
  readings_before: number[];
  readings_after: number[];
  n_before: number;
  mean_before: number | null;
  error_before: number | null;
  std_dev_before: number;
  mean_after: number | null;
  error_after: number | null;
  std_dev_after: number | null;
  u_a: number;
  u_res: number;
  u_std: number;
  u_other: number;
  u_c: number;
  v_eff: number | null; // null representa infinito
  k: number;
  U: number;
  ema: number | null;
  decision_rule: DecisionRuleCode;
  conformity_before: ConformityVerdict;
  conformity_after: ConformityVerdict | null;
  decimal_places: number;
}

function stats(values: number[]): { mean: number | null; stdDev: number } {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return { mean: null, stdDev: 0 };
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  if (valid.length === 1) return { mean, stdDev: 0 };
  const variance = valid.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (valid.length - 1);
  return { mean, stdDev: Math.sqrt(variance) };
}

export function evaluateConformity(
  error: number | null,
  U: number,
  ema: number | null | undefined,
  rule: DecisionRuleCode
): ConformityVerdict {
  if (rule === 'NAO_APLICAVEL' || error === null || ema === null || ema === undefined || ema <= 0) {
    return 'SEM_DECLARACAO';
  }
  const absE = Math.abs(error);
  switch (rule) {
    case 'ACEITACAO_SIMPLES':
      return absE <= ema ? 'CONFORME' : 'NAO_CONFORME';
    case 'BANDA_GUARDA_U':
      if (absE + U <= ema) return 'CONFORME';
      if (absE - U > ema) return 'NAO_CONFORME';
      return 'INDETERMINADO';
    case 'APENAS_INCERTEZA':
      return U <= ema ? 'CONFORME' : 'NAO_CONFORME';
    case 'CONFORME_CLIENTE':
      return absE + U <= ema ? 'CONFORME' : absE <= ema ? 'INDETERMINADO' : 'NAO_CONFORME';
    default:
      return 'SEM_DECLARACAO';
  }
}

export function roundTo(val: number, decimals: number): number {
  const factor = 10 ** Math.max(0, Math.min(8, decimals));
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

export function calculateGumPoint(input: CalibrationPointInput, idx = 0): CalibrationPointResult {
  const decimals = input.decimal_places ?? 2;
  const before = (input.readings_before || []).filter((v) => Number.isFinite(v));
  const after = (input.readings_after || []).filter((v) => Number.isFinite(v));
  const corr = Number.isFinite(input.std_correction) ? Number(input.std_correction) : 0;
  const correctedRef = input.nominal + corr;

  const sBefore = stats(before);
  const sAfter = after.length > 0 ? stats(after) : { mean: null, stdDev: 0 };

  const errorBefore = sBefore.mean !== null ? sBefore.mean - correctedRef : null;
  const errorAfter = sAfter.mean !== null ? sAfter.mean - correctedRef : null;

  // Use post-adjustment repeatability if post-adjustment readings exist, else before
  const activeStdDev = after.length > 1 ? sAfter.stdDev : sBefore.stdDev;
  const activeN = after.length > 1 ? after.length : before.length;

  // Tipo A: u_A = s / sqrt(n)
  const u_a = activeN > 1 ? activeStdDev / Math.sqrt(activeN) : 0;
  const v_a = activeN > 1 ? activeN - 1 : Infinity;

  // Tipo B1: Resolução do instrumento calibrado
  const res = Math.max(0, Number(input.resolution || 0));
  const divisor = input.reading_type === 'Analógico' ? 2 * Math.sqrt(6) : 2 * Math.sqrt(3);
  const u_res = res > 0 ? res / divisor : 0;

  // Tipo B2: Padrão de referência (U_p / k_p)
  const stdU = Math.max(0, Number(input.std_uncertainty_U || 0));
  const stdK = Number(input.std_k || 2.0) > 0 ? Number(input.std_k || 2.0) : 2.0;
  const u_std = stdU > 0 ? stdU / stdK : 0;

  // Tipo B3: Outras influências (deriva, estabilidade térmica, etc.)
  const u_other = Math.max(0, Number(input.other_u_b || 0));

  // Incerteza padrão combinada u_c
  const u_c = Math.sqrt(u_a ** 2 + u_res ** 2 + u_std ** 2 + u_other ** 2);

  // Welch-Satterthwaite (v_eff)
  let vEff: number | null = null;
  if (u_a > 0 && Number.isFinite(v_a) && v_a > 0 && u_c > 0) {
    const rawVeff = u_c ** 4 / (u_a ** 4 / v_a);
    vEff = rawVeff >= 200 ? null : Math.max(1, Math.floor(rawVeff));
  }

  const k = vEff === null ? 2.0 : studentT9545(vEff);
  const rawU = k * u_c;
  // Garante no mínimo a resolução arredondada para cima ou 2 casas se > 0
  const U = rawU > 0 ? roundTo(rawU, Math.max(decimals, 2)) : 0;

  const rule: DecisionRuleCode = input.decision_rule || 'NAO_APLICAVEL';
  const ema = input.ema !== undefined && input.ema !== null && input.ema > 0 ? input.ema : null;

  const conformityBefore = evaluateConformity(errorBefore, U, ema, rule);
  const conformityAfter =
    errorAfter !== null ? evaluateConformity(errorAfter, U, ema, rule) : null;

  return {
    id: input.id || `P${idx + 1}`,
    label: input.label || `P${idx + 1}`,
    unit: input.unit || '',
    nominal: roundTo(input.nominal, decimals),
    corrected_reference: roundTo(correctedRef, decimals),
    readings_before: before,
    readings_after: after,
    n_before: before.length,
    mean_before: sBefore.mean !== null ? roundTo(sBefore.mean, decimals) : null,
    error_before: errorBefore !== null ? roundTo(errorBefore, decimals) : null,
    std_dev_before: roundTo(sBefore.stdDev, Math.max(decimals + 1, 4)),
    mean_after: sAfter.mean !== null ? roundTo(sAfter.mean, decimals) : null,
    error_after: errorAfter !== null ? roundTo(errorAfter, decimals) : null,
    std_dev_after: after.length > 0 ? roundTo(sAfter.stdDev, Math.max(decimals + 1, 4)) : null,
    u_a: roundTo(u_a, Math.max(decimals + 2, 5)),
    u_res: roundTo(u_res, Math.max(decimals + 2, 5)),
    u_std: roundTo(u_std, Math.max(decimals + 2, 5)),
    u_other: roundTo(u_other, Math.max(decimals + 2, 5)),
    u_c: roundTo(u_c, Math.max(decimals + 2, 5)),
    v_eff: vEff,
    k: roundTo(k, 2),
    U,
    ema,
    decision_rule: rule,
    conformity_before: conformityBefore,
    conformity_after: conformityAfter,
    decimal_places: decimals,
  };
}

/**
 * Cálculos auxiliares para Balanças (FCA.021 / CCD92): Excentricidade e Repetibilidade
 */
export interface BalanceExtraTests {
  eccentricity_load?: number | null;
  eccentricity_positions?: Array<{ pos: string; value: number | null }>;
  eccentricity_max_diff?: number | null;
  repeatability_load?: number | null;
  repeatability_readings?: number[];
  repeatability_std_dev?: number | null;
}

export function calculateBalanceExtraTests(raw: BalanceExtraTests): BalanceExtraTests {
  const positions = Array.isArray(raw.eccentricity_positions) ? raw.eccentricity_positions : [];
  const centerVal = positions[0]?.value ?? null;
  let maxDiff: number | null = null;
  if (centerVal !== null && Number.isFinite(centerVal)) {
    const diffs = positions
      .map((p) => (p.value !== null && Number.isFinite(p.value) ? Math.abs(p.value - centerVal) : null))
      .filter((d): d is number => d !== null);
    if (diffs.length > 0) maxDiff = roundTo(Math.max(...diffs), 4);
  }

  const rep = (raw.repeatability_readings || []).filter((v) => Number.isFinite(v));
  const repStats = stats(rep);

  return {
    eccentricity_load: raw.eccentricity_load ?? null,
    eccentricity_positions: positions,
    eccentricity_max_diff: maxDiff,
    repeatability_load: raw.repeatability_load ?? null,
    repeatability_readings: rep,
    repeatability_std_dev: rep.length > 1 ? roundTo(repStats.stdDev, 5) : null,
  };
}

/**
 * Cálculos auxiliares para Pressão (SIVS001 / FCA.025): Erro Fiducial %, Histerese %, Repetitividade %
 */
export interface PressureExtraTests {
  full_scale?: number | null;
  cycles?: Array<{
    nominal: number;
    up1: number | null;
    down1: number | null;
    up2: number | null;
    down2: number | null;
  }>;
  fiducial_error_pct?: number | null;
  hysteresis_pct?: number | null;
  repeatability_pct?: number | null;
}

export function calculatePressureExtraTests(raw: PressureExtraTests): PressureExtraTests {
  const cycles = Array.isArray(raw.cycles) ? raw.cycles : [];
  const fs = raw.full_scale && raw.full_scale > 0 ? raw.full_scale : null;
  if (!fs || cycles.length === 0) {
    return { ...raw, fiducial_error_pct: null, hysteresis_pct: null, repeatability_pct: null };
  }

  let maxErr = 0;
  let maxHyst = 0;
  let maxRep = 0;

  for (const c of cycles) {
    const vals = [c.up1, c.down1, c.up2, c.down2].filter((v): v is number => v !== null && Number.isFinite(v));
    for (const v of vals) {
      maxErr = Math.max(maxErr, Math.abs(v - c.nominal));
    }
    if (c.up1 !== null && c.down1 !== null) maxHyst = Math.max(maxHyst, Math.abs(c.down1 - c.up1));
    if (c.up2 !== null && c.down2 !== null) maxHyst = Math.max(maxHyst, Math.abs(c.down2 - c.up2));
    if (c.up1 !== null && c.up2 !== null) maxRep = Math.max(maxRep, Math.abs(c.up2 - c.up1));
    if (c.down1 !== null && c.down2 !== null) maxRep = Math.max(maxRep, Math.abs(c.down2 - c.down1));
  }

  return {
    full_scale: fs,
    cycles,
    fiducial_error_pct: roundTo((maxErr / fs) * 100, 2),
    hysteresis_pct: roundTo((maxHyst / fs) * 100, 2),
    repeatability_pct: roundTo((maxRep / fs) * 100, 2),
  };
}

export function formatPtNum(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
