export const ROLES = [
  'ADMIN',
  'GESTOR',
  'COMERCIAL',
  'TECNICO',
  'FINANCEIRO',
  'QUALIDADE',
] as const;

export type Role = (typeof ROLES)[number];

export const ALL_PERMISSIONS = [
  'dashboard:view',
  'search:use',
  'audit:log',
  'os:view',
  'os:create',
  'os:edit',
  'os:billing',
  'quotes:view',
  'quotes:write',
  'quotes:convert',
  'customers:view',
  'customers:write',
  'equipment:view',
  'equipment:write',
  'catalog:view',
  'catalog:write',
  'protocols:view',
  'protocols:write',
  'standards:view',
  'standards:reserve',
  'standards:write',
  'tickets:view',
  'tickets:write',
  'tickets:convert',
  'competence:view',
  'competence:manage',
  'documents:view',
  'documents:manage',
  'providers:view',
  'providers:manage',
  'validity:view',
  'validity:manage',
  'audit:view',
  'security:view',
  'security:manage',
  'users:view',
  'users:manage',
  'companies:view',
  'companies:manage',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const BILLING_OS_STATUSES = ['AFT', 'FAT', 'APG', 'FIN'] as const;

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: [...ALL_PERMISSIONS],
  GESTOR: ALL_PERMISSIONS.filter((p) => p !== 'companies:manage' && p !== 'security:manage'),
  COMERCIAL: [
    'dashboard:view',
    'search:use',
    'audit:log',
    'os:view',
    'os:create',
    'quotes:view',
    'quotes:write',
    'quotes:convert',
    'customers:view',
    'customers:write',
    'equipment:view',
    'equipment:write',
    'catalog:view',
    'catalog:write',
    'protocols:view',
    'protocols:write',
    'standards:view',
    'tickets:view',
    'tickets:write',
    'tickets:convert',
    'documents:view',
    'providers:view',
  ],
  TECNICO: [
    'dashboard:view',
    'search:use',
    'audit:log',
    'os:view',
    'os:edit',
    'customers:view',
    'equipment:view',
    'equipment:write',
    'catalog:view',
    'protocols:view',
    'protocols:write',
    'standards:view',
    'standards:reserve',
    'tickets:view',
    'tickets:write',
    'tickets:convert',
    'competence:view',
    'documents:view',
    'providers:view',
    'validity:view',
    'validity:manage',
  ],
  FINANCEIRO: [
    'dashboard:view',
    'search:use',
    'audit:log',
    'os:view',
    'os:billing',
    'quotes:view',
    'customers:view',
    'customers:write',
    'catalog:view',
    'catalog:write',
    'protocols:view',
    'documents:view',
    'providers:view',
    'audit:view',
    'security:view',
    'companies:view',
  ],
  QUALIDADE: [
    'dashboard:view',
    'search:use',
    'audit:log',
    'os:view',
    'os:edit',
    'customers:view',
    'equipment:view',
    'equipment:write',
    'catalog:view',
    'catalog:write',
    'protocols:view',
    'standards:view',
    'standards:reserve',
    'standards:write',
    'tickets:view',
    'competence:view',
    'competence:manage',
    'documents:view',
    'documents:manage',
    'providers:view',
    'providers:manage',
    'validity:view',
    'validity:manage',
    'audit:view',
    'security:view',
    'companies:view',
  ],
};

export interface PageAccessRule {
  prefix: string;
  exact?: boolean;
  permission: Permission;
}

export const PAGE_ACCESS_RULES: readonly PageAccessRule[] = [
  { prefix: '/', exact: true, permission: 'dashboard:view' },
  { prefix: '/ordens-servico', permission: 'os:view' },
  { prefix: '/ordens-execucao', permission: 'os:view' },
  { prefix: '/certificados', permission: 'os:view' },
  { prefix: '/cotacoes', permission: 'quotes:view' },
  { prefix: '/clientes', permission: 'customers:view' },
  { prefix: '/equipamentos', permission: 'equipment:view' },
  { prefix: '/servicos', permission: 'catalog:view' },
  { prefix: '/protocolos', permission: 'protocols:view' },
  { prefix: '/protocolos-devolucao', permission: 'protocols:view' },
  { prefix: '/agendamento', permission: 'standards:view' },
  { prefix: '/ambiente', permission: 'standards:view' },
  { prefix: '/competencia', permission: 'competence:view' },
  { prefix: '/documentos', permission: 'documents:view' },
  { prefix: '/provedores', permission: 'providers:view' },
  { prefix: '/validade', permission: 'validity:view' },
  { prefix: '/chamados', permission: 'tickets:view' },
  { prefix: '/rastreabilidade', permission: 'audit:view' },
  { prefix: '/seguranca', permission: 'security:view' },
  { prefix: '/usuarios', permission: 'users:view' },
];

export function isValidRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export function getRolePermissions(role: Role): Permission[] {
  return [...(ROLE_PERMISSIONS[role] || [])];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role];
  return Array.isArray(perms) ? perms.includes(permission) : false;
}

export function hasAnyPermission(
  role: Role,
  permissions: readonly Permission[]
): boolean {
  return permissions.some((p) => hasPermission(role, p));
}

export function getRequiredPermissionForPath(pathname: string): Permission | null {
  const normalized = pathname !== '/' && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname;

  for (const rule of PAGE_ACCESS_RULES) {
    if (rule.exact) {
      if (normalized === rule.prefix) return rule.permission;
    } else if (
      normalized === rule.prefix ||
      normalized.startsWith(`${rule.prefix}/`)
    ) {
      return rule.permission;
    }
  }
  return null;
}

export function canAccessPath(role: Role, pathname: string): boolean {
  const required = getRequiredPermissionForPath(pathname);
  if (!required) return true;
  return hasPermission(role, required);
}
