'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ClipboardList,
  FileSpreadsheet,
  Gauge,
  Users,
  CalendarClock,
  PackageCheck,
  PackageOpen,
  FileCheck2,
  Award,
  Headphones,
  BookOpen,
  ShieldCheck,
  Search,
  Menu,
  X,
  Plus,
  ChevronRight,
  Building2,
  UserCog,
  UserCircle2,
  LogOut,
  ChevronDown,
  Thermometer,
  UserCheck,
  FileText,
  Truck,
  TrendingUp,
  Lock,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DANMETRO_COMPANY } from '@/lib/constants';
import type { Permission } from '@/lib/rbac';
import { getRoleMeta } from '@/lib/rbac-labels';
import { getInitials, useAuth } from '@/components/AuthProvider';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permission: Permission;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Visão Geral',
    items: [
      { href: '/', label: 'Painel Executivo', icon: LayoutDashboard, permission: 'dashboard:view' },
    ],
  },
  {
    label: 'Documentos Principais',
    items: [
      { href: '/protocolos', label: 'Protocolo Recebimento', icon: PackageCheck, permission: 'protocols:view' },
      { href: '/protocolos-devolucao', label: 'Protocolo Devolução', icon: PackageOpen, permission: 'protocols:view' },
      { href: '/cotacoes', label: 'Cotações', icon: FileSpreadsheet, permission: 'quotes:view' },
      { href: '/ordens-servico', label: 'Ordens de Serviço', icon: ClipboardList, permission: 'os:view' },
      { href: '/ordens-execucao', label: 'Ordem de Execução', icon: FileCheck2, permission: 'os:view' },
      { href: '/certificados', label: 'Certificados Calibração', icon: Award, permission: 'os:view' },
    ],
  },
  {
    label: 'Operação & Cadastros',
    items: [
      { href: '/equipamentos', label: 'Equipamentos & QR', icon: Gauge, permission: 'equipment:view' },
      { href: '/agendamento', label: 'Agenda & Padrões', icon: CalendarClock, permission: 'standards:view' },
      { href: '/ambiente', label: 'Ambiente (§6.3)', icon: Thermometer, permission: 'standards:view' },
      { href: '/chamados', label: 'Chamados', icon: Headphones, permission: 'tickets:view' },
      { href: '/clientes', label: 'Clientes & Fornecedores', icon: Users, permission: 'customers:view' },
      { href: '/servicos', label: 'Tabela de Serviços', icon: BookOpen, permission: 'catalog:view' },
    ],
  },
  {
    label: 'Qualidade & ISO 17025',
    items: [
      { href: '/competencia', label: 'Competência (§6.2)', icon: UserCheck, permission: 'competence:view' },
      { href: '/documentos', label: 'Documentos & Métodos (§8.3)', icon: FileText, permission: 'documents:view' },
      { href: '/provedores', label: 'Provedores Externos (§6.6)', icon: Truck, permission: 'providers:view' },
      { href: '/validade', label: 'Validade & EP (§7.7)', icon: TrendingUp, permission: 'validity:view' },
    ],
  },
  {
    label: 'Governança',
    items: [
      { href: '/rastreabilidade', label: 'Trilha de Auditoria', icon: ShieldCheck, permission: 'audit:view' },
      { href: '/seguranca', label: 'Cibersegurança (§7.11)', icon: Lock, permission: 'security:view' },
      { href: '/usuarios', label: 'Usuários & Empresas', icon: UserCog, permission: 'users:view' },
    ],
  },
];

interface SearchResult {
  type: string;
  id: number;
  title: string;
  subtitle: string;
  badge: string;
  href: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, company, loading, can, logout } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const isStandalone =
    pathname?.startsWith('/rastreio') ||
    pathname === '/login' ||
    pathname?.startsWith('/login/') ||
    pathname === '/acesso-negado' ||
    pathname?.startsWith('/acesso-negado/');

  const canSearch = can('search:use');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && canSearch && !isStandalone) {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canSearch, isStandalone]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [searchOpen]);

  useEffect(() => {
    if (!query.trim() || !canSearch) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (!res.ok) {
          setResults([]);
          return;
        }
        const data = await res.json();
        setResults(data.results || []);
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, canSearch]);

  if (isStandalone) {
    return <>{children}</>;
  }

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => can(item.permission)),
  })).filter((group) => group.items.length > 0);

  const roleMeta = user ? getRoleMeta(user.role) : null;
  const companyTrade = company?.trade_name || DANMETRO_COMPANY.tradeName;
  const companyCity =
    company?.city && company?.state
      ? `${company.city}/${company.state}`
      : company?.city || DANMETRO_COMPANY.city;
  const companyCnpj = company?.cnpj || DANMETRO_COMPANY.cnpj;

  async function handleLogout() {
    setLoggingOut(true);
    setUserMenuOpen(false);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-[#f6f7f9]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-40 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-white border-r border-slate-200/90 flex flex-col transition-transform duration-200 no-print',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Brand Header */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-slate-900 flex items-center justify-center shadow-xs relative overflow-hidden">
              <div className="absolute inset-x-0 bottom-0 h-1 bg-[#cf8415]" />
              <span className="text-white font-bold text-sm tracking-tight">DM</span>
            </div>
            <div className="leading-tight">
              <div className="font-bold text-slate-900 tracking-tight text-base flex items-center gap-1">
                DANMETRO
                <span className="w-1.5 h-1.5 rounded-full bg-[#cf8415]" />
              </div>
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                Metrologia & Qualidade
              </div>
            </div>
          </Link>
          <button
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
            onClick={() => setMobileOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {loading && visibleGroups.length === 0 ? (
            <div className="space-y-3 px-2 pt-2">
              <div className="h-3 w-20 bg-slate-100 rounded animate-pulse" />
              <div className="h-8 w-full bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-8 w-full bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-8 w-4/5 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : (
            visibleGroups.map((group) => (
              <div key={group.label}>
                <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active =
                      item.href === '/'
                        ? pathname === '/'
                        : pathname?.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all',
                          active
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        )}
                      >
                        <Icon
                          className={cn(
                            'w-4 h-4 shrink-0',
                            active ? 'text-[#edb94f]' : 'text-slate-400'
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </nav>

        {/* Company Footer */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/70">
          <div className="flex items-start gap-2.5 px-2 py-1.5">
            <Building2 className="w-4 h-4 text-[#cf8415] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 truncate">
                {companyTrade} • {companyCity}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                CNPJ: {companyCnpj}
              </div>
              {company?.code && (
                <div className="text-[10px] font-medium text-slate-400 truncate mt-0.5">
                  Unidade: {company.code}
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur border-b border-slate-200/80 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>

            {canSearch && (
              <button
                onClick={() => setSearchOpen(true)}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg bg-slate-100/80 hover:bg-slate-100 border border-slate-200/80 text-sm text-slate-500 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate">
                    Buscar O.S., Cotação, Cliente, TAG, Padrão, PTD ou Provedor...
                  </span>
                </span>
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-medium text-slate-500 bg-white border border-slate-200 rounded">
                  Ctrl K
                </kbd>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {can('quotes:write') && (
              <Link
                href="/cotacoes?nova=1"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[#cf8415]" />
                Nova Cotação
              </Link>
            )}
            {can('os:create') && (
              <Link
                href="/ordens-servico?nova=1"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[#edb94f]" />
                Nova O.S.
              </Link>
            )}

            {/* User Menu */}
            {user && roleMeta ? (
              <div className="relative pl-2 border-l border-slate-200" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100 transition-colors cursor-pointer"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                >
                  <div className="w-8 h-8 rounded-full bg-[#fdf8eb] border border-[#f4d68c] text-[#8c4911] font-bold text-xs flex items-center justify-center shrink-0">
                    {getInitials(user.name)}
                  </div>
                  <div className="hidden md:block text-left leading-tight">
                    <div className="text-xs font-semibold text-slate-800 max-w-[140px] truncate">
                      {user.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1">
                      <span
                        className={cn(
                          'inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-semibold border',
                          roleMeta.badgeClass
                        )}
                      >
                        {roleMeta.shortLabel}
                      </span>
                    </div>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden md:block" />
                </button>

                {userMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 rounded-xl bg-white border border-slate-200 shadow-lg py-1.5 z-50"
                  >
                    <div className="px-3.5 py-2.5 border-b border-slate-100">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {user.name}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{user.email}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                            roleMeta.badgeClass
                          )}
                        >
                          {roleMeta.label}
                        </span>
                        {user.company_code && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                            {user.company_code}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="py-1">
                      <Link
                        href="/perfil"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <UserCircle2 className="w-4 h-4 text-slate-400" />
                        Meu Perfil & Senha
                      </Link>
                      {can('users:view') && (
                        <Link
                          href="/usuarios"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <UserCog className="w-4 h-4 text-slate-400" />
                          Usuários & Empresas
                        </Link>
                      )}
                    </div>

                    <div className="border-t border-slate-100 pt-1">
                      <button
                        type="button"
                        onClick={handleLogout}
                        disabled={loggingOut}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        {loggingOut ? 'Saindo...' : 'Sair do Sistema'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : loading ? (
              <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200">
                <div className="w-8 h-8 rounded-full bg-slate-100 animate-pulse" />
                <div className="space-y-1">
                  <div className="h-3 w-20 bg-slate-100 rounded animate-pulse" />
                  <div className="h-2.5 w-14 bg-slate-100 rounded animate-pulse" />
                </div>
              </div>
            ) : null}
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Global Search Modal (Ctrl+K) */}
      {searchOpen && canSearch && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-start justify-center pt-16 px-4 no-print"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
              <Search className="w-5 h-5 text-[#cf8415]" />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Digite O.S., Cotação, CNPJ, TAG, QR, Padrão, PTD/Documento ou Provedor..."
                className="flex-1 text-sm text-slate-900 outline-none placeholder:text-slate-400"
              />
              <button
                onClick={() => setSearchOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-600 px-1.5 py-0.5 border border-slate-200 rounded"
              >
                ESC
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto p-2">
              {!query.trim() && (
                <div className="p-6 text-center text-xs text-slate-500">
                  Pesquisa global instantânea em toda a base rastreável da Danmetro.
                </div>
              )}
              {query.trim() && searching && (
                <div className="p-6 text-center text-xs text-slate-500">Pesquisando...</div>
              )}
              {query.trim() && !searching && results.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">
                  Nenhum registro encontrado para &ldquo;{query}&rdquo;.
                </div>
              )}
              {results.map((r, i) => (
                <button
                  key={`${r.type}-${r.id}-${i}`}
                  onClick={() => {
                    setSearchOpen(false);
                    router.push(r.href);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-slate-50 text-left transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-800 truncate">{r.title}</div>
                    <div className="text-xs text-slate-500 truncate">{r.subtitle}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                      {r.badge}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
