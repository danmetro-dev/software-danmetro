import type { Permission, Role } from '@/lib/rbac';

export interface RoleMeta {
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export const ROLE_META: Record<Role, RoleMeta> = {
  ADMIN: {
    label: 'Administrador',
    shortLabel: 'Admin',
    description: 'Acesso total ao sistema, usuários, empresas e governança.',
    badgeClass: 'bg-slate-900 text-white border-slate-700',
    dotClass: 'bg-slate-900',
  },
  GESTOR: {
    label: 'Gestor Operacional',
    shortLabel: 'Gestor',
    description: 'Supervisão de O.S., cotações, laboratório, agenda e equipe.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  COMERCIAL: {
    label: 'Comercial',
    shortLabel: 'Comercial',
    description: 'Cotações, propostas, clientes, chamados e conversão em O.S.',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    dotClass: 'bg-blue-500',
  },
  TECNICO: {
    label: 'Técnico de Metrologia',
    shortLabel: 'Técnico',
    description: 'Execução de O.S., calibrações, equipamentos e reserva de padrões.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  FINANCEIRO: {
    label: 'Financeiro',
    shortLabel: 'Financeiro',
    description: 'Faturamento de O.S., cotações, clientes e conferência comercial.',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    dotClass: 'bg-violet-500',
  },
  QUALIDADE: {
    label: 'Qualidade & Auditoria',
    shortLabel: 'Qualidade',
    description: 'Padrões RBC, protocolos, rastreabilidade e trilha de auditoria.',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    dotClass: 'bg-teal-500',
  },
};

export function getRoleMeta(role: string): RoleMeta {
  if (role in ROLE_META) {
    return ROLE_META[role as Role];
  }
  return {
    label: role || 'Usuário',
    shortLabel: role || 'Usuário',
    description: 'Perfil de acesso personalizado.',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
  };
}

export const PERMISSION_LABELS: Record<Permission, string> = {
  'dashboard:view': 'Visualizar Painel Executivo',
  'search:use': 'Usar Busca Global (Ctrl+K)',
  'audit:log': 'Registrar eventos na auditoria',
  'os:view': 'Visualizar Ordens de Serviço',
  'os:create': 'Criar Ordens de Serviço',
  'os:edit': 'Editar e executar Ordens de Serviço',
  'os:billing': 'Gerenciar faturamento de O.S.',
  'quotes:view': 'Visualizar Cotações e Propostas',
  'quotes:write': 'Criar e editar Cotações',
  'quotes:convert': 'Aprovar e converter Cotação em O.S.',
  'customers:view': 'Visualizar Clientes e Fornecedores',
  'customers:write': 'Cadastrar e editar Clientes',
  'equipment:view': 'Visualizar Equipamentos e QR Codes',
  'equipment:write': 'Cadastrar e editar Equipamentos',
  'catalog:view': 'Visualizar Tabela de Serviços',
  'catalog:write': 'Editar Tabela de Serviços',
  'protocols:view': 'Visualizar Protocolos de Entrada',
  'protocols:write': 'Registrar e editar Protocolos',
  'standards:view': 'Visualizar Padrões RBC',
  'standards:reserve': 'Reservar Padrões na Matriz',
  'standards:write': 'Cadastrar e editar Padrões RBC',
  'tickets:view': 'Visualizar Chamados',
  'tickets:write': 'Abrir e editar Chamados',
  'tickets:convert': 'Converter Chamado em O.S.',
  'competence:view': 'Visualizar Matriz de Competência (§6.2)',
  'competence:manage': 'Gerenciar Autorizações e Treinamentos (§6.2)',
  'documents:view': 'Visualizar Lista Mestra e Métodos (§8.3 / §7.2)',
  'documents:manage': 'Controlar, Aprovar e Revisar Documentos (§8.3)',
  'providers:view': 'Visualizar Provedores Externos (§6.6)',
  'providers:manage': 'Qualificar e Avaliar Provedores Externos (§6.6)',
  'validity:view': 'Visualizar Garantia da Validade e EP (§7.7)',
  'validity:manage': 'Registrar Cartas de Controle e EP (§7.7)',
  'audit:view': 'Visualizar Trilha de Auditoria',
  'security:view': 'Visualizar Central de Cibersegurança (§7.11 / LGPD)',
  'security:manage': 'Gerenciar Políticas, Sessões e Backups Criptografados',
  'users:view': 'Visualizar Usuários e Equipe',
  'users:manage': 'Gerenciar Usuários e Perfis',
  'companies:view': 'Visualizar Empresas',
  'companies:manage': 'Gerenciar Empresas',
};

export interface PermissionGroup {
  id: string;
  title: string;
  permissions: Permission[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'overview',
    title: 'Visão Geral',
    permissions: ['dashboard:view', 'search:use', 'audit:log'],
  },
  {
    id: 'os',
    title: 'Ordens de Serviço',
    permissions: ['os:view', 'os:create', 'os:edit', 'os:billing'],
  },
  {
    id: 'commercial',
    title: 'Comercial',
    permissions: [
      'quotes:view',
      'quotes:write',
      'quotes:convert',
      'tickets:view',
      'tickets:write',
      'tickets:convert',
    ],
  },
  {
    id: 'registry',
    title: 'Cadastros',
    permissions: [
      'customers:view',
      'customers:write',
      'equipment:view',
      'equipment:write',
      'catalog:view',
      'catalog:write',
    ],
  },
  {
    id: 'lab',
    title: 'Operação & Laboratório',
    permissions: [
      'protocols:view',
      'protocols:write',
      'standards:view',
      'standards:reserve',
      'standards:write',
    ],
  },
  {
    id: 'quality',
    title: 'Qualidade & ISO/IEC 17025 (Fase 3)',
    permissions: [
      'competence:view',
      'competence:manage',
      'documents:view',
      'documents:manage',
      'providers:view',
      'providers:manage',
      'validity:view',
      'validity:manage',
    ],
  },
  {
    id: 'governance',
    title: 'Governança',
    permissions: [
      'audit:view',
      'security:view',
      'security:manage',
      'users:view',
      'users:manage',
      'companies:view',
      'companies:manage',
    ],
  },
];

export interface DemoAccount {
  name: string;
  email: string;
  role: Role;
  sector: string;
  passwordHint: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    name: 'Admin Danmetro',
    email: 'admin@danmetro.com.br',
    role: 'ADMIN',
    sector: 'Diretoria / Administração',
    passwordHint: 'Danmetro@2026',
  },
  {
    name: 'Gestor Operacional',
    email: 'gestor@danmetro.com.br',
    role: 'GESTOR',
    sector: 'Operações',
    passwordHint: 'Danmetro@2026',
  },
  {
    name: 'Equipe Comercial (Exemplo)',
    email: 'comercial@danmetro.com.br',
    role: 'COMERCIAL',
    sector: 'Comercial',
    passwordHint: 'Danmetro@2026',
  },
  {
    name: 'Técnico Temperatura & Pressão',
    email: 'tecnico@danmetro.com.br',
    role: 'TECNICO',
    sector: 'Temperatura e Umidade',
    passwordHint: 'Danmetro@2026',
  },
  {
    name: 'Analista Financeiro (Exemplo)',
    email: 'financeiro@danmetro.com.br',
    role: 'FINANCEIRO',
    sector: 'Financeiro',
    passwordHint: 'Danmetro@2026',
  },
  {
    name: 'Coordenação da Qualidade',
    email: 'qualidade@danmetro.com.br',
    role: 'QUALIDADE',
    sector: 'Qualidade / ISO 17025',
    passwordHint: 'Danmetro@2026',
  },
];
