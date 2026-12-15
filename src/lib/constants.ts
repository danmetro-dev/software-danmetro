export const DANMETRO_COMPANY = {
  tradeName: 'DANMETRO',
  tagline: 'Soluções em Metrologia e Qualidade',
  legalName: 'DANIELLI NEVES DE ALENCAR VIDAL PRESTAÇÃO DE SERVIÇOS DE CONSULTORIA',
  cnpj: '24.876.779/0001-71',
  ie: 'ISENTO',
  address: 'Rua Conselheiro Theodoro, 228B, Zumbi, Recife - PE, 50711-030',
  city: 'Recife - PE',
  phone: '(81) 3037-2266',
  email: 'contato@danmetro.com.br',
  website: 'www.danmetro.com.br',
  supportHours: '08:30 às 12:00 | 13:15 às 17:30',
};

export interface StatusConfig {
  code: string;
  label: string;
  kanbanColumn: string;
  color: string;
  dotColor: string;
  order: number;
}

export const OS_STATUSES: StatusConfig[] = [
  { code: 'ABT', label: 'Aberta', kanbanColumn: 'ENTRADA', color: 'bg-sky-50 text-sky-700 border-sky-200', dotColor: 'bg-sky-500', order: 10 },
  { code: 'REC', label: 'Aguardando recebimento', kanbanColumn: 'ENTRADA', color: 'bg-cyan-50 text-cyan-700 border-cyan-200', dotColor: 'bg-cyan-500', order: 15 },
  { code: 'AGI', label: 'Aguardando informação', kanbanColumn: 'ENTRADA', color: 'bg-amber-50 text-amber-700 border-amber-200', dotColor: 'bg-amber-500', order: 20 },
  { code: 'COM', label: 'Elaborar proposta', kanbanColumn: 'COMERCIAL', color: 'bg-violet-50 text-violet-700 border-violet-200', dotColor: 'bg-violet-500', order: 25 },
  { code: 'TPC', label: 'Transferência p/ Cotação', kanbanColumn: 'COMERCIAL', color: 'bg-purple-50 text-purple-700 border-purple-200', dotColor: 'bg-purple-500', order: 28 },
  { code: 'CAL', label: 'Para calibração', kanbanColumn: 'EXECUCAO', color: 'bg-blue-50 text-blue-700 border-blue-200', dotColor: 'bg-blue-600', order: 30 },
  { code: 'MAN', label: 'Manutenção', kanbanColumn: 'EXECUCAO', color: 'bg-orange-50 text-orange-700 border-orange-200', dotColor: 'bg-orange-500', order: 35 },
  { code: 'TER', label: 'Terceirizado', kanbanColumn: 'EXECUCAO', color: 'bg-indigo-50 text-indigo-700 border-indigo-200', dotColor: 'bg-indigo-500', order: 40 },
  { code: 'DIG', label: 'Digitação / Conferência', kanbanColumn: 'CONFERENCIA', color: 'bg-yellow-50 text-yellow-800 border-yellow-300', dotColor: 'bg-yellow-500', order: 50 },
  { code: 'DEV', label: 'Para devolução', kanbanColumn: 'ENTREGA', color: 'bg-teal-50 text-teal-700 border-teal-200', dotColor: 'bg-teal-500', order: 60 },
  { code: 'AFT', label: 'A Faturar', kanbanColumn: 'FATURAMENTO', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotColor: 'bg-emerald-500', order: 70 },
  { code: 'FAT', label: 'Faturamento', kanbanColumn: 'FATURAMENTO', color: 'bg-lime-50 text-lime-700 border-lime-200', dotColor: 'bg-lime-600', order: 75 },
  { code: 'APG', label: 'Aguardando Pagamento', kanbanColumn: 'FATURAMENTO', color: 'bg-amber-50 text-amber-800 border-amber-300', dotColor: 'bg-amber-600', order: 80 },
  { code: 'FIN', label: 'Finalizado', kanbanColumn: 'FINALIZADO', color: 'bg-green-50 text-green-800 border-green-300', dotColor: 'bg-green-600', order: 100 },
  { code: 'SCC', label: 'Sem Condições de Calibração', kanbanColumn: 'ENCERRADO', color: 'bg-rose-50 text-rose-700 border-rose-200', dotColor: 'bg-rose-500', order: 110 },
  { code: 'CAN', label: 'Cancelado', kanbanColumn: 'ENCERRADO', color: 'bg-slate-100 text-slate-600 border-slate-300', dotColor: 'bg-slate-500', order: 120 },
  { code: 'EXC', label: 'Excluído', kanbanColumn: 'ENCERRADO', color: 'bg-red-50 text-red-700 border-red-200', dotColor: 'bg-red-500', order: 130 },
];

export const KANBAN_OS_COLUMNS = [
  { id: 'ENTRADA', title: 'Entrada & Triagem', defaultStatus: 'ABT', accent: 'border-t-sky-500', description: 'ABT, REC, AGI' },
  { id: 'COMERCIAL', title: 'Análise Comercial', defaultStatus: 'COM', accent: 'border-t-violet-500', description: 'COM, TPC' },
  { id: 'EXECUCAO', title: 'Em Execução', defaultStatus: 'CAL', accent: 'border-t-blue-600', description: 'CAL, MAN, TER' },
  { id: 'CONFERENCIA', title: 'Digitação / Conf.', defaultStatus: 'DIG', accent: 'border-t-amber-500', description: 'DIG' },
  { id: 'ENTREGA', title: 'Para Devolução', defaultStatus: 'DEV', accent: 'border-t-teal-500', description: 'DEV' },
  { id: 'FATURAMENTO', title: 'Faturamento', defaultStatus: 'AFT', accent: 'border-t-emerald-500', description: 'AFT, FAT, APG' },
  { id: 'FINALIZADO', title: 'Finalizado', defaultStatus: 'FIN', accent: 'border-t-green-600', description: 'FIN' },
];

export const QUOTE_STATUSES = [
  { code: 'ABERTO', label: 'Aberto', color: 'bg-slate-100 text-slate-700 border-slate-200', accent: 'border-t-slate-400' },
  { code: 'AGUARDANDO_APROVACAO', label: 'Aguardando Aprovação', color: 'bg-amber-50 text-amber-800 border-amber-200', accent: 'border-t-amber-500' },
  { code: 'APROVADO', label: 'Aprovado', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', accent: 'border-t-emerald-500' },
  { code: 'OS_EMITIDA', label: 'O.S. Emitida', color: 'bg-blue-50 text-blue-700 border-blue-200', accent: 'border-t-blue-600' },
  { code: 'FINALIZADO', label: 'Finalizado', color: 'bg-green-50 text-green-800 border-green-300', accent: 'border-t-green-600' },
  { code: 'REPROVADO', label: 'Reprovado', color: 'bg-rose-50 text-rose-700 border-rose-200', accent: 'border-t-rose-500' },
];

export const SECTORS = [
  'Dimensional',
  'Massa',
  'Pressão',
  'Temperatura e Umidade',
  'Volume',
  'Força',
  'Tempo e Frequência',
  'Ensaios Térmicos',
  'Físico-químico',
  'Assistência Técnica',
  'Calibrações diversas',
  'Temperatura e Umidade / Tempo e Frequência',
];

export const SERVICE_TYPES = [
  'Calibração rastreável',
  'Calibração RBC',
  'Calibração RBC + Rastreável',
  'Manutenção corretiva',
  'Manutenção corretiva + Calibração Rastreável',
  'Manutenção preventiva',
  'Manutenção preventiva + Calibração Rastreável',
  'Mapeamento térmico',
  'Qualificação térmica',
  'Consultoria',
  'Deslocamento técnico',
  'Diária técnica',
  'Serviço',
];

export const EXECUTION_LOCATIONS = [
  'Laboratório DANMETRO',
  'No cliente',
  'Terceirizado',
  'DANMETRO + Cliente',
  'DANMETRO + Terceirizado',
  'Cliente + Terceirizado',
  'CLIENTE + DANMETRO + TERCEIRIZADO',
  'Não definido',
];

export const PAYMENT_CONDITIONS = [
  'PIX',
  'Boleto 10 dias',
  'Boleto 15 dias',
  'Boleto 20 dias',
  'Boleto 21 dias',
  'Boleto 28 dias',
  'Boleto 30 dias',
  'Boleto 15/30 dias',
  'Boleto 30/45 dias',
  'Boleto 30/60 dias',
  'Boleto 30/45/60 dias',
  'Boleto 45 dias',
  'Boleto 60 dias',
  'Pagamento Antecipado',
  'Cartão de crédito',
  'Transferência bancária',
  'Depósito',
  'Cortesia',
];

export const DELIVERY_TERMS = [
  '24 horas',
  '48 horas',
  '72 horas',
  '96 horas',
  '120 horas',
  '7 dias úteis',
  '9 dias úteis',
  '10 dias úteis',
  'Depende da avaliação',
];

export const VALIDITY_TERMS = ['15 dias', '30 dias', '60 dias'];

export const TRANSPORT_OPTIONS = [
  'Por conta do cliente',
  'Por conta da DANMETRO',
  'Transportadora',
  'Correios',
];

export const COMMERCIAL_SECTORS = ['Comercial', 'Administrativo', 'Assistência Técnica'];

export const DEFAULT_CHECKLIST_QUESTIONS = [
  { key: 'limpeza', label: 'Limpeza realizada?', type: 'select', options: ['Sim', 'Não', 'N.A'] },
  { key: 'testes', label: 'Testes funcionais realizados?', type: 'select', options: ['Sim', 'Não', 'N.A'] },
  { key: 'etiqueta', label: 'Etiqueta de calibração/QR trocada?', type: 'select', options: ['Sim', 'Não', 'N.A'] },
  { key: 'lacre', label: 'Lacre de segurança íntegro/aplicado?', type: 'select', options: ['Sim', 'Não', 'N.A'] },
  { key: 'problemas', label: 'Problemas ou anomalias detectadas?', type: 'text' },
];

export function getOsStatusConfig(code: string): StatusConfig {
  return OS_STATUSES.find((s) => s.code === code) || OS_STATUSES[0];
}

export function getQuoteStatusConfig(code: string) {
  return QUOTE_STATUSES.find((s) => s.code === code) || QUOTE_STATUSES[0];
}

export const RECEIPT_METHODS = [
  'Cliente (Presencial)',
  'Coleta DANMETRO',
  'Transportadora',
  'Correios',
  'Portador Próprio',
];

export const RECEIPT_DOC_TYPES = ['NF-e', 'Declaração de Remessa', 'Recibo', 'Outros'];

export const DELIVERY_METHODS = [
  'Entrega Empresa',
  'Retirada pelo Cliente',
  'Devolvido In Loco',
  'Transportadora',
  'Correios',
];

export const DELIVERY_DOC_TYPES = ['Recibo de Devolução', 'NF-e Retorno', 'Outros'];

export const EXECUTION_ORDER_STATUSES = [
  { code: 'ABERTA', label: 'Aberta', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  { code: 'EM_EXECUCAO', label: 'Em Execução', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { code: 'CONCLUIDA', label: 'Concluída', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { code: 'FATURADA', label: 'Faturada', color: 'bg-green-50 text-green-800 border-green-300' },
];

export const CERTIFICATE_STATUSES = [
  { code: 'RASCUNHO', label: 'Rascunho', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  { code: 'DIGITACAO', label: 'Em Digitação', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { code: 'VERIFICACAO', label: 'Em Verificação', color: 'bg-violet-50 text-violet-700 border-violet-200' },
  { code: 'EMITIDO', label: 'Emitido', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { code: 'ENVIADO', label: 'Enviado ao Cliente', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
];

export const DOCUMENT_NUMBERING_OVERVIEW = [
  { type: 'PR', name: 'Protocolo de Recebimento', format: 'PR-AA-NNNN', example: 'PR-26-0001' },
  { type: 'PD', name: 'Protocolo de Devolução', format: 'PD-AA-NNNN', example: 'PD-26-0001' },
  { type: 'COT', name: 'Cotação Comercial', format: 'COT-AA-NNNN', example: 'COT-26-0001' },
  { type: 'OS', name: 'Ordem de Serviço', format: 'OS-AA-NNNNN', example: 'OS-26-00001' },
  { type: 'OE', name: 'Ordem de Execução', format: 'OE-AA-NNNN', example: 'OE-26-0001' },
  { type: 'CERT', name: 'Certificado de Calibração', format: 'CERT-AA-NNNNN', example: 'CERT-26-00001' },
  { type: 'FNC', name: 'Não Conformidade (TNC)', format: 'FNC-AA-NNNN', example: 'FNC-26-0001' },
];

export const DECISION_RULES = [
  {
    code: 'NAO_APLICAVEL',
    label: 'Não aplicável (sem declaração de conformidade)',
    short: 'Sem declaração',
    formula: 'Relata apenas resultados e incerteza U',
  },
  {
    code: 'ACEITACAO_SIMPLES',
    label: 'Aceitação simples (|E| ≤ EMA)',
    short: '|E| ≤ EMA',
    formula: '|E| ≤ EMA (risco compartilhado — sem banda de guarda)',
  },
  {
    code: 'BANDA_GUARDA_U',
    label: 'Banda de guarda conservadora (|E| + U ≤ EMA)',
    short: '|E| + U ≤ EMA',
    formula: '|E| + U ≤ EMA (ILAC-G8 — máxima segurança)',
  },
  {
    code: 'APENAS_INCERTEZA',
    label: 'Critério por incerteza (U ≤ EMA)',
    short: 'U ≤ EMA',
    formula: 'U ≤ EMA',
  },
  {
    code: 'CONFORME_CLIENTE',
    label: 'Regra específica acordada com o cliente',
    short: 'Acordada c/ cliente',
    formula: 'Conforme especificação documentada na análise crítica (§7.1.3)',
  },
] as const;

export const READING_TYPES = ['Digital', 'Analógico'] as const;

export const STANDARD_STATUSES = [
  { code: 'DISPONIVEL', label: 'Disponível', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { code: 'EM_USO', label: 'Em Uso', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { code: 'CALIBRACAO_EXTERNA', label: 'Calibração Externa', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { code: 'FORA_DE_SERVICO', label: 'Fora de Serviço (§6.4.9)', color: 'bg-rose-50 text-rose-700 border-rose-300' },
] as const;

export const RECEIPT_CONDITIONS = [
  { code: 'CONFORME', label: 'Conforme — Apto para calibração', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { code: 'COM_DESVIO', label: 'Com desvio — Requer consulta ao cliente (§7.4.3)', color: 'bg-amber-50 text-amber-800 border-amber-300' },
  { code: 'SEM_CONDICOES', label: 'Sem condições de calibração (SCC)', color: 'bg-rose-50 text-rose-700 border-rose-300' },
] as const;

export const CLIENT_DEVIATION_DECISIONS = [
  { code: 'PENDENTE_RETORNO', label: 'Aguardando retorno do cliente' },
  { code: 'PROSSEGUIR_COM_RESSALVA', label: 'Cliente autorizou prosseguir com ressalva no certificado' },
  { code: 'AGUARDAR_REPARO', label: 'Aguardar manutenção / envio de acessório' },
  { code: 'DEVOLVER_SEM_CALIBRAR', label: 'Devolver sem calibrar (SCC)' },
] as const;

export const DANMETRO_REAL_TEMPLATES = [
  { code: 'DM-GERAL', label: 'DM-GERAL — Modelo Geral / Pressão / Temp. / Diversos', sector: 'Calibrações diversas' },
  { code: 'CCD92', label: 'CCD92 — Balança RBC e Rastreável (FCA.021)', sector: 'Massa' },
  { code: 'DM-FORCA', label: 'DM-FORCA — Máquina de Ensaio e Força Geral (FCA.001)', sector: 'Força' },
  { code: 'CCD95', label: 'CCD95 — Anel Dinamométrico RBC/Rastreável (FCA.003)', sector: 'Força' },
  { code: 'CCD04', label: 'CCD04 — Paquímetro (FCA.008)', sector: 'Dimensional' },
  { code: 'CCD05', label: 'CCD05 — Trena e Régua (FCA.004)', sector: 'Dimensional' },
  { code: 'CCD12', label: 'CCD12 — Micrômetro (FCA.009)', sector: 'Dimensional' },
  { code: 'CCD03B', label: 'CCD03B — Relógio Comparador (FCA.007)', sector: 'Dimensional' },
  { code: 'CCD08', label: 'CCD08 — Vidraria (FCA.018)', sector: 'Volume' },
  { code: 'CCD27', label: 'CCD27 — pHmetro com Parte Elétrica', sector: 'Físico-químico' },
  { code: 'CCD60', label: 'CCD60 — Válvula de Segurança (FCA.025)', sector: 'Pressão' },
  { code: 'FCA.023', label: 'FCA.023 — Temperatura e Umidade', sector: 'Temperatura e Umidade' },
] as const;

export function getDecisionRuleConfig(code: string | null | undefined) {
  return DECISION_RULES.find((r) => r.code === code) || DECISION_RULES[0];
}

export function getStandardStatusConfig(code: string | null | undefined) {
  return STANDARD_STATUSES.find((s) => s.code === code) || STANDARD_STATUSES[0];
}

export function getReceiptConditionConfig(code: string | null | undefined) {
  return RECEIPT_CONDITIONS.find((c) => c.code === code) || RECEIPT_CONDITIONS[0];
}

// =========================================================================
// ISO/IEC 17025:2017 — Fase 3 (Competência §6.2, Documentos §8.3, Provedores §6.6, Validade §7.7)
// =========================================================================

export const TRAINING_RECORD_TYPES = [
  { code: 'FORMACAO', label: 'Formação / Qualificação' },
  { code: 'TREINAMENTO', label: 'Treinamento Técnico / SGQ' },
  { code: 'SUPERVISAO', label: 'Supervisão Prática (§6.2.5 d)' },
  { code: 'MONITORAMENTO', label: 'Monitoramento de Competência (§6.2.5 f)' },
] as const;

export const EFFICACY_STATUSES = [
  { code: 'EFICAZ', label: 'Eficaz', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { code: 'PENDENTE', label: 'Pendente de avaliação', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { code: 'NAO_EFICAZ', label: 'Não eficaz (retreinar)', color: 'bg-rose-50 text-rose-700 border-rose-200' },
] as const;

export const CONTROLLED_DOC_CATEGORIES = [
  { code: 'PTD', label: 'Procedimento Técnico (PTD)' },
  { code: 'POP', label: 'Procedimento Operacional (POP)' },
  { code: 'MANUAL', label: 'Manual da Qualidade (MQ)' },
  { code: 'FORMULARIO', label: 'Formulário / Ficha (FCA / CCD)' },
  { code: 'INSTRUCAO', label: 'Instrução de Trabalho (IT)' },
  { code: 'NORMA_EXTERNA', label: 'Norma / Documento Externo' },
] as const;

export const CONTROLLED_DOC_STATUSES = [
  { code: 'ELABORACAO', label: 'Em Elaboração', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { code: 'VIGENTE', label: 'Vigente', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { code: 'OBSOLETO', label: 'Obsoleto (§8.3.2 f)', color: 'bg-rose-50 text-rose-700 border-rose-200' },
] as const;

export const PROVIDER_TYPES = [
  { code: 'LAB_CALIBRACAO_RBC', label: 'Lab. Calibração RBC (Padrões)' },
  { code: 'LAB_TERCEIRIZADO', label: 'Lab. Parceiro / Terceirizado' },
  { code: 'PROVEDOR_EP', label: 'Provedor de Ensaio de Proficiência (ISO 17043)' },
  { code: 'PRODUTOR_MRC', label: 'Produtor de MRC (ISO 17034)' },
  { code: 'MANUTENCAO', label: 'Manutenção / Assistência Técnica' },
  { code: 'FORNECEDOR_CRITICO', label: 'Fornecedor de Consumíveis / Insumos' },
] as const;

export const PROVIDER_QUALIFICATION_STATUSES = [
  { code: 'QUALIFICADO', label: 'Qualificado', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { code: 'EM_AVALIACAO', label: 'Em Avaliação', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { code: 'CONDICIONAL', label: 'Condicional (Monitorar)', color: 'bg-orange-50 text-orange-800 border-orange-200' },
  { code: 'BLOQUEADO', label: 'Bloqueado / Reprovado', color: 'bg-rose-50 text-rose-700 border-rose-200' },
] as const;

export const PROVIDER_EVAL_TYPES = [
  { code: 'RECEBIMENTO_CERTIFICADO', label: 'Análise Crítica de Certificado RBC (§6.6.2 c)' },
  { code: 'RECEBIMENTO_PRODUTO', label: 'Inspeção de Recebimento de Produto/Serviço' },
  { code: 'SELECAO', label: 'Avaliação Inicial / Seleção' },
  { code: 'REAVALIACAO_PERIODICA', label: 'Reavaliação Periódica Anual' },
] as const;

export const VALIDITY_METHOD_TYPES = [
  { code: 'CARTA_CONTROLE', label: 'Carta de Controle de Padrão (§7.7.1 d)' },
  { code: 'CHECAGEM_INTERMEDIARIA', label: 'Checagem Intermediária (§7.7.1 e)' },
  { code: 'ENSAIO_PROFICIENCIA', label: 'Ensaio de Proficiência / EP (§7.7.2 a)' },
  { code: 'COMPARACAO_INTRALAB', label: 'Comparação Intralaboratorial (§7.7.1 j)' },
  { code: 'REPLICATA', label: 'Calibração / Ensaio Replicado (§7.7.1 f)' },
  { code: 'RECALIBRACAO_RETIDO', label: 'Recalibração de Item Retido (§7.7.1 g)' },
  { code: 'CORRELACAO', label: 'Correlação de Características (§7.7.1 h)' },
] as const;
