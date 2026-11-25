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
  Headphones,
  BookOpen,
  ShieldCheck,
  Search,
  Menu,
  X,
  Plus,
  ChevronRight,
  Building2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DANMETRO_COMPANY } from '@/lib/constants';

const NAV_GROUPS = [
  {
    label: 'Visão Geral',
    items: [
      { href: '/', label: 'Painel Executivo', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Operação & Metrologia',
    items: [
      { href: '/ordens-servico', label: 'Ordens de Serviço', icon: ClipboardList },
      { href: '/equipamentos', label: 'Equipamentos & QR', icon: Gauge },
      { href: '/agendamento', label: 'Agenda & Padrões', icon: CalendarClock },
      { href: '/protocolos', label: 'Protocolos de Entrada', icon: PackageCheck },
      { href: '/chamados', label: 'Chamados', icon: Headphones },
    ],
  },
  {
    label: 'Comercial & Cadastros',
    items: [
      { href: '/cotacoes', label: 'Cotações & Propostas', icon: FileSpreadsheet },
      { href: '/clientes', label: 'Clientes & Fornecedores', icon: Users },
      { href: '/servicos', label: 'Tabela de Serviços', icon: BookOpen },
    ],
  },
  {
    label: 'Governança',
    items: [
      { href: '/rastreabilidade', label: 'Trilha de Auditoria', icon: ShieldCheck },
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isPublicTrace = pathname?.startsWith('/rastreio/');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        const data = await res.json();
        setResults(data.results || []);
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  if (isPublicTrace) {
    return <>{children}</>;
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
          {NAV_GROUPS.map((group) => (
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
          ))}
        </nav>

        {/* Company Footer */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/70">
          <div className="flex items-start gap-2.5 px-2 py-1.5">
            <Building2 className="w-4 h-4 text-[#cf8415] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 truncate">
                {DANMETRO_COMPANY.tradeName} • {DANMETRO_COMPANY.city}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                CNPJ: {DANMETRO_COMPANY.cnpj}
              </div>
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

            <button
              onClick={() => setSearchOpen(true)}
              className="w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg bg-slate-100/80 hover:bg-slate-100 border border-slate-200/80 text-sm text-slate-500 transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">
                  Buscar O.S., Cotação, Cliente, TAG, QR ou Padrão...
                </span>
              </span>
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-medium text-slate-500 bg-white border border-slate-200 rounded">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/cotacoes?nova=1"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#cf8415]" />
              Nova Cotação
            </Link>
            <Link
              href="/ordens-servico?nova=1"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white shadow-xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#edb94f]" />
              Nova O.S.
            </Link>
            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-[#fdf8eb] border border-[#f4d68c] text-[#8c4911] font-bold text-xs flex items-center justify-center">
                MT
              </div>
              <div className="leading-tight">
                <div className="text-xs font-semibold text-slate-800">Mayara Tamires</div>
                <div className="text-[11px] text-slate-500">Comercial / Gestão</div>
              </div>
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Global Search Modal (Ctrl+K) */}
      {searchOpen && (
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
                placeholder="Digite número da O.S., Cotação, CNPJ, TAG, Patrimônio, QR Token ou Padrão..."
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
