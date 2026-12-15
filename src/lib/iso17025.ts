import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface StandardUsabilityResult {
  usable: boolean;
  reason?: string;
  code?: 'NOT_FOUND' | 'OUT_OF_SERVICE' | 'EXTERNAL_CAL' | 'EXPIRED';
  standard?: Record<string, unknown>;
}

/**
 * ISO/IEC 17025:2017 §6.4.6 & §6.4.9
 * Valida se um padrão de referência está apto para uso em calibração ou reserva.
 * Bloqueia padrões vencidos, fora de serviço ou em calibração externa.
 */
export function validateStandardForUse(
  db: DatabaseSync,
  standardId: number,
  referenceDateIso?: string
): StandardUsabilityResult {
  const std = db
    .prepare('SELECT * FROM standard_resources WHERE id = ?')
    .get(standardId) as Record<string, unknown> | undefined;

  if (!std) {
    return {
      usable: false,
      code: 'NOT_FOUND',
      reason: 'Padrão de referência não encontrado no cadastro.',
    };
  }

  const status = String(std.status || 'DISPONIVEL');
  if (status === 'FORA_DE_SERVICO') {
    return {
      usable: false,
      code: 'OUT_OF_SERVICE',
      standard: std,
      reason: `Bloqueio ISO 17025 (§6.4.9): o padrão ${std.tag} está FORA DE SERVIÇO / em quarentena${std.out_of_service_reason ? ` (${std.out_of_service_reason})` : ''}.`,
    };
  }

  if (status === 'CALIBRACAO_EXTERNA') {
    return {
      usable: false,
      code: 'EXTERNAL_CAL',
      standard: std,
      reason: `Bloqueio ISO 17025 (§6.4.6): o padrão ${std.tag} está em CALIBRAÇÃO EXTERNA e indisponível para uso.`,
    };
  }

  const refDate = (referenceDateIso || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const validUntil = std.valid_until ? String(std.valid_until).slice(0, 10) : null;
  if (validUntil && validUntil < refDate) {
    return {
      usable: false,
      code: 'EXPIRED',
      standard: std,
      reason: `Bloqueio ISO 17025 (§6.4.6): o certificado do padrão ${std.tag} venceu em ${validUntil}. Regularize a calibração antes de vinculá-lo.`,
    };
  }

  return { usable: true, standard: std };
}

/**
 * ISO/IEC 17025:2017 §6.4.9 / §7.10
 * Calcula todas as O.S. e Certificados impactados pelo uso de um padrão
 * desde uma data de referência (por padrão, última checagem intermediária conforme).
 */
export function computeStandardImpact(
  db: DatabaseSync,
  standardId: number,
  sinceDate?: string | null
) {
  const std = db
    .prepare('SELECT * FROM standard_resources WHERE id = ?')
    .get(standardId) as Record<string, unknown> | undefined;

  const lastGoodCheck = db
    .prepare(
      `SELECT check_date FROM standard_intermediate_checks
       WHERE standard_id = ? AND result = 'CONFORME'
       ORDER BY check_date DESC, id DESC LIMIT 1`
    )
    .get(standardId) as { check_date?: string } | undefined;

  const effectiveSince = sinceDate || lastGoodCheck?.check_date || null;

  const affectedOrders = (effectiveSince
    ? db
        .prepare(
          `SELECT so.id, so.number, so.status, so.opened_at, so.completed_at, so.certificate_number,
                  c.legal_name as customer_name, c.trade_name as customer_trade_name,
                  e.name as equipment_name, e.tag as equipment_tag, sos.used_at
           FROM service_order_standards sos
           JOIN service_orders so ON so.id = sos.service_order_id
           JOIN customers c ON c.id = so.customer_id
           LEFT JOIN equipment e ON e.id = so.equipment_id
           WHERE sos.standard_id = ? AND COALESCE(so.completed_at, so.opened_at, substr(sos.used_at, 1, 10)) >= ?
           ORDER BY so.id DESC`
        )
        .all(standardId, effectiveSince)
    : db
        .prepare(
          `SELECT so.id, so.number, so.status, so.opened_at, so.completed_at, so.certificate_number,
                  c.legal_name as customer_name, c.trade_name as customer_trade_name,
                  e.name as equipment_name, e.tag as equipment_tag, sos.used_at
           FROM service_order_standards sos
           JOIN service_orders so ON so.id = sos.service_order_id
           JOIN customers c ON c.id = so.customer_id
           LEFT JOIN equipment e ON e.id = so.equipment_id
           WHERE sos.standard_id = ?
           ORDER BY so.id DESC`
        )
        .all(standardId)) as Array<Record<string, unknown>>;

  const tag = std?.tag ? String(std.tag) : '';
  const affectedCertificates = (effectiveSince
    ? db
        .prepare(
          `SELECT cc.id, cc.number, cc.revision, cc.status, cc.calibration_date,
                  c.legal_name as customer_name, c.trade_name as customer_trade_name,
                  e.name as equipment_name, e.tag as equipment_tag, so.number as os_number
           FROM calibration_certificates cc
           JOIN customers c ON c.id = cc.customer_id
           LEFT JOIN equipment e ON e.id = cc.equipment_id
           LEFT JOIN service_orders so ON so.id = cc.service_order_id
           WHERE (cc.service_order_id IN (SELECT service_order_id FROM service_order_standards WHERE standard_id = ?)
                  OR (cc.standards_json LIKE ?))
             AND COALESCE(cc.calibration_date, substr(cc.created_at, 1, 10)) >= ?
           ORDER BY cc.id DESC`
        )
        .all(standardId, tag ? `%"${tag}"%` : '__NONE__', effectiveSince)
    : db
        .prepare(
          `SELECT cc.id, cc.number, cc.revision, cc.status, cc.calibration_date,
                  c.legal_name as customer_name, c.trade_name as customer_trade_name,
                  e.name as equipment_name, e.tag as equipment_tag, so.number as os_number
           FROM calibration_certificates cc
           JOIN customers c ON c.id = cc.customer_id
           LEFT JOIN equipment e ON e.id = cc.equipment_id
           LEFT JOIN service_orders so ON so.id = cc.service_order_id
           WHERE cc.service_order_id IN (SELECT service_order_id FROM service_order_standards WHERE standard_id = ?)
              OR (cc.standards_json LIKE ?)
           ORDER BY cc.id DESC`
        )
        .all(standardId, tag ? `%"${tag}"%` : '__NONE__')) as Array<Record<string, unknown>>;

  return {
    standard: std || null,
    sinceDate: effectiveSince,
    affectedOrders,
    affectedCertificates,
  };
}

/**
 * ISO/IEC 17025:2017 §7.8.4.3
 * Calcula data de validade SOMENTE quando o cliente formalmente acordou o intervalo.
 */
export function computeAgreedValidUntil(
  baseDateIso: string | null | undefined,
  agreed: boolean | number | null | undefined,
  intervalMonths?: number | null,
  periodicityDays?: number | null
): string | null {
  if (!agreed || Number(agreed) === 0) return null;
  const baseStr = (baseDateIso || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const d = new Date(`${baseStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;

  if (intervalMonths && Number(intervalMonths) > 0) {
    d.setMonth(d.getMonth() + Number(intervalMonths));
  } else {
    d.setDate(d.getDate() + Number(periodicityDays || 365));
  }
  return d.toISOString().slice(0, 10);
}

/**
 * ISO/IEC 17025:2017 §7.4.3
 * Monta o texto padrão de ressalva automática para o certificado quando
 * o cliente autorizou prosseguir apesar de desvio no recebimento.
 */
export function buildDeviationDisclaimer(
  condition: string | null | undefined,
  deviations: string | null | undefined,
  clientDecision: string | null | undefined,
  customDisclaimer?: string | null
): string | null {
  if (customDisclaimer && customDisclaimer.trim()) {
    return customDisclaimer.trim();
  }
  if (condition === 'COM_DESVIO' && clientDecision === 'PROSSEGUIR_COM_RESSALVA') {
    const devText = (deviations || 'desvio físico/funcional registrado na entrada').trim();
    return `RESSALVA (§7.4.3): Item recebido com desvio (${devText}). Após consulta formal, o cliente autorizou o prosseguimento da calibração assumindo ciência de que o desvio pode influenciar os resultados relatados.`;
  }
  return null;
}

/**
 * ISO/IEC 17025:2017 §7.5.2 / §7.8.8
 * Gera hash SHA-256 determinístico para congelamento e integridade de certificados emitidos.
 */
export function computeCertificateHash(cert: Record<string, unknown>): string {
  const canonical = JSON.stringify({
    number: cert.number,
    revision: cert.revision,
    service_order_id: cert.service_order_id,
    customer_id: cert.customer_id,
    equipment_id: cert.equipment_id,
    template_code: cert.template_code,
    sector: cert.sector,
    calibration_type: cert.calibration_type,
    calibration_date: cert.calibration_date,
    calibration_interval_agreed: cert.calibration_interval_agreed,
    valid_until: cert.valid_until,
    decision_rule: cert.decision_rule,
    certificate_disclaimer: cert.certificate_disclaimer,
    ambient_temp: cert.ambient_temp,
    ambient_humidity: cert.ambient_humidity,
    ambient_pressure: cert.ambient_pressure,
    standards_json: cert.standards_json,
    measurements_json: cert.measurements_json,
    executor_name: cert.executor_name,
    verifier_name: cert.verifier_name,
    supersedes_cert_number: cert.supersedes_cert_number,
    amendment_reason: cert.amendment_reason,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export type PersonnelCapability =
  | 'execute'
  | 'develop_validate'
  | 'analyze_conformity'
  | 'opinions'
  | 'authorize_results';

export interface PersonnelAuthorizationResult {
  authorized: boolean;
  reason?: string;
  code?: 'NO_USER' | 'NO_AUTH_FOR_SECTOR' | 'EXPIRED' | 'MISSING_CAPABILITY';
  authorization?: Record<string, unknown>;
  user?: Record<string, unknown>;
}

const CAPABILITY_COLUMN: Record<PersonnelCapability, string> = {
  execute: 'can_execute',
  develop_validate: 'can_develop_validate',
  analyze_conformity: 'can_analyze_conformity',
  opinions: 'can_opinions',
  authorize_results: 'can_authorize_results',
};

const CAPABILITY_LABEL: Record<PersonnelCapability, string> = {
  execute: 'executar calibrações/ensaios',
  develop_validate: 'desenvolver/verificar/validar métodos (§6.2.6 a)',
  analyze_conformity: 'analisar resultados e declarar conformidade (§6.2.6 b)',
  opinions: 'emitir opiniões e interpretações (§6.2.6 b / §7.8.7.1)',
  authorize_results: 'analisar criticamente e autorizar/emitir certificados (§6.2.6 c)',
};

/**
 * ISO/IEC 17025:2017 §6.2.6 / §7.8.1.1 / §7.8.7.1
 * Verifica na Matriz de Competência se o colaborador possui autorização ATIVA e NÃO VENCIDA
 * para o setor (ou escopo global 'TODOS') e para a capacidade específica exigida.
 */
export function validatePersonnelAuthorization(
  db: DatabaseSync,
  params: {
    userId?: number | null;
    userName?: string | null;
    sector?: string | null;
    procedureCode?: string | null;
    capability: PersonnelCapability;
    referenceDateIso?: string;
  }
): PersonnelAuthorizationResult {
  let user: Record<string, unknown> | undefined;
  if (params.userId) {
    user = db
      .prepare('SELECT id, name, email, role, job_title, sector, active FROM users WHERE id = ?')
      .get(params.userId) as Record<string, unknown> | undefined;
  } else if (params.userName && params.userName.trim() && params.userName !== 'Não atribuído') {
    user = db
      .prepare('SELECT id, name, email, role, job_title, sector, active FROM users WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(params.userName.trim()) as Record<string, unknown> | undefined;
  }

  if (!user) {
    return {
      authorized: false,
      code: 'NO_USER',
      reason: `Colaborador "${params.userName || params.userId || 'não definido'}" não localizado no cadastro de pessoal (§6.2).`,
    };
  }

  const refDate = (params.referenceDateIso || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const sector = (params.sector || '').trim();
  const proc = (params.procedureCode || '').trim();

  const authRows = db
    .prepare(
      `SELECT * FROM personnel_authorizations
       WHERE user_id = ? AND status = 'ATIVA'
       ORDER BY CASE WHEN LOWER(sector) = LOWER(?) THEN 0 WHEN UPPER(sector) = 'TODOS' THEN 1 ELSE 2 END, id DESC`
    )
    .all(Number(user.id), sector) as Array<Record<string, unknown>>;

  const matchingScope = authRows.filter((row) => {
    const rowSector = String(row.sector || '').trim();
    const sectorMatch =
      !sector ||
      rowSector.toUpperCase() === 'TODOS' ||
      rowSector.toLowerCase() === sector.toLowerCase() ||
      sector.toLowerCase().includes(rowSector.toLowerCase()) ||
      rowSector.toLowerCase().includes(sector.toLowerCase());
    if (!sectorMatch) return false;

    const rowProc = String(row.procedure_code || '').trim();
    if (proc && rowProc) {
      return rowProc.toLowerCase() === proc.toLowerCase();
    }
    return true;
  });

  if (matchingScope.length === 0) {
    return {
      authorized: false,
      code: 'NO_AUTH_FOR_SECTOR',
      user,
      reason: `Bloqueio ISO 17025 (§6.2.6): ${user.name} não possui autorização ativa na Matriz de Competência para o setor "${sector || 'Geral'}"${proc ? ` (${proc})` : ''}.`,
    };
  }

  const col = CAPABILITY_COLUMN[params.capability];
  const withCap = matchingScope.filter((r) => Number(r[col] || 0) === 1);
  if (withCap.length === 0) {
    return {
      authorized: false,
      code: 'MISSING_CAPABILITY',
      user,
      authorization: matchingScope[0],
      reason: `Bloqueio ISO 17025 (§6.2.6): ${user.name} não está autorizado(a) a ${CAPABILITY_LABEL[params.capability]} no setor "${sector || 'Geral'}".`,
    };
  }

  const nonExpired = withCap.find((r) => {
    const vu = r.valid_until ? String(r.valid_until).slice(0, 10) : null;
    return !vu || vu >= refDate;
  });

  if (!nonExpired) {
    const expiredRow = withCap[0];
    return {
      authorized: false,
      code: 'EXPIRED',
      user,
      authorization: expiredRow,
      reason: `Bloqueio ISO 17025 (§6.2.5 / §6.2.6): a autorização de ${user.name} para ${CAPABILITY_LABEL[params.capability]} venceu em ${expiredRow.valid_until}.`,
    };
  }

  return {
    authorized: true,
    user,
    authorization: nonExpired,
  };
}

/**
 * ISO/IEC 17025:2017 §7.7.2 — Erro Normalizado (En) para Ensaios de Proficiência e Comparações Interlaboratoriais.
 * En = (x_lab - x_ref) / sqrt(U_lab^2 + U_ref^2)
 * Critério normativo: |En| <= 1,0 => SATISFATORIO; |En| > 1,0 => INSATISFATORIO.
 */
export function calculateNormalizedErrorEn(
  labValue: number,
  labUncertainty: number,
  refValue: number,
  refUncertainty: number
): { en: number; result: 'SATISFATORIO' | 'INSATISFATORIO'; warning: boolean } {
  const denom = Math.sqrt(Math.max(0, labUncertainty) ** 2 + Math.max(0, refUncertainty) ** 2);
  const enRaw = denom > 0 ? (labValue - refValue) / denom : labValue === refValue ? 0 : 99.99;
  const en = Math.round(enRaw * 100) / 100;
  const absEn = Math.abs(en);
  return {
    en,
    result: absEn <= 1.0 ? 'SATISFATORIO' : 'INSATISFATORIO',
    warning: absEn >= 0.8 && absEn <= 1.0,
  };
}

/**
 * ISO/IEC 17025:2017 §8.3.2 d / §7.2.1.2 — Localiza o procedimento controlado vigente para uma grandeza ou código PTD.
 */
export function findActiveProcedureForContext(
  db: DatabaseSync,
  params: { procedureCode?: string | null; sector?: string | null; summary?: string | null }
): Record<string, unknown> | null {
  let code = (params.procedureCode || '').trim();
  if (!code && params.summary) {
    const m = params.summary.match(/\b(PTD-\d+|POP-\d+|FCA\.\d+|CCD\d+[A-Z]?|DM-[A-Z]+)\b/i);
    if (m) code = m[1].toUpperCase();
  }

  if (code) {
    const exact = db
      .prepare(
        `SELECT * FROM controlled_documents
         WHERE LOWER(code) = LOWER(?)
         ORDER BY CASE WHEN status = 'VIGENTE' THEN 0 ELSE 1 END, revision DESC LIMIT 1`
      )
      .get(code) as Record<string, unknown> | undefined;
    if (exact) return exact;
  }

  if (params.sector) {
    const bySector = db
      .prepare(
        `SELECT * FROM controlled_documents
         WHERE doc_category = 'PTD' AND status = 'VIGENTE' AND LOWER(sector) = LOWER(?)
         ORDER BY revision DESC, id ASC LIMIT 1`
      )
      .get(params.sector.trim()) as Record<string, unknown> | undefined;
    if (bySector) return bySector;
  }

  return null;
}
