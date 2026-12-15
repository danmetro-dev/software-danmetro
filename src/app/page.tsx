'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ClipboardList,
  AlertTriangle,
  FileSpreadsheet,
  Gauge,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Clock,
  Headphones,
  PackageCheck,
  Sparkles,
  Award,
  Lock,
} from 'lucide-react';
import { getOsStatusConfig, getQuoteStatusConfig } from '@/lib/constants';
import { formatBRL, formatDateBR, formatDateTimeBR, getDueStatus } from '@/lib/utils';

interface DashboardData {
  kpis: {
    osTotal: number;
    osOpen: number;
    osOverdue: number;
    osDone: number;
    quotesPending: number;
    quotesApprovedValue: number;
    equipmentTotal: number;
    customersTotal: number;
    ticketsOpen: number;
    protocolsOpen: number;
  };
  charts: {
    bySector: Array<{ name: string; count: number }>;
    byTechnician: Array<{ name: string; count: number }>;
    byStatus: Array<{ code: string; count: number }>;
    quoteFunnel: Array<{ status: string; count: number; total_value: number }>;
  };
  upcomingOrders: Array<Record<string, unknown>>;
  expiringEquipment: Array<Record<string, unknown>>;
  recentAudit: Array<Record<string, unknown>>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);

  useEffect(() => {
    fetch('/api/dashboard')
      .then((r) => r.json())
      .then(setData);
  }, []);

  if (!data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-64 bg-slate-200 rounded-lg" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white rounded-xl border border-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  const maxSector = Math.max(...data.charts.bySector.map((s) => s.count), 1);
  const maxTech = Math.max(...data.charts.byTechnician.map((t) => t.count), 1);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Painel Executivo Danmetro
          </h1>
          <p className="text-sm text-slate-500">
            Visão em tempo real das operações de metrologia, cotações, prazos e rastreabilidade.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/ordens-servico"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            Ver Kanban de O.S.
            <ArrowRight className="w-3.5 h-3.5 text-[#cf8415]" />
          </Link>
        </div>
      </div>

      {/* Guia Rápido Interativo: Como Usar o Software Danmetro (5 Passos) */}
      <div className="bg-white rounded-xl border border-amber-200/90 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#edb94f] shrink-0" />
            <div>
              <h2 className="text-sm font-bold leading-tight">
                Guia Rápido: Como Usar o Software Danmetro (Fluxo Didático Ponta a Ponta)
              </h2>
              <p className="text-[11px] text-slate-300">
                Os registros marcados com <span className="font-mono text-[#edb94f]">[EXEMPLO]</span> são 100% fictícios para você explorar cada etapa sem retrabalho.
              </p>
            </div>
          </div>
          <Link
            href="/usuarios"
            className="text-[11px] font-semibold text-[#edb94f] hover:underline shrink-0"
          >
            Gerenciar equipe &amp; contas →
          </Link>
        </div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <Link
            href="/protocolos"
            className="group p-3 rounded-lg bg-slate-50 hover:bg-[#fdf8eb] border border-slate-200 hover:border-[#cf8415]/60 transition-all flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                PASSO 1
              </span>
              <PackageCheck className="w-4 h-4 text-slate-400 group-hover:text-[#cf8415]" />
            </div>
            <div>
              <div className="font-bold text-slate-900">Recebimento (§7.4)</div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Veja <strong className="font-mono text-slate-700">PR-26-0001</strong>, confira desvios (§7.4.3) ou gere devolução em 1 clique.
              </p>
            </div>
          </Link>

          <Link
            href="/cotacoes"
            className="group p-3 rounded-lg bg-slate-50 hover:bg-[#fdf8eb] border border-slate-200 hover:border-[#cf8415]/60 transition-all flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                PASSO 2
              </span>
              <FileSpreadsheet className="w-4 h-4 text-slate-400 group-hover:text-[#cf8415]" />
            </div>
            <div>
              <div className="font-bold text-slate-900">Cotação → O.S. (§7.1)</div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Abra <strong className="font-mono text-slate-700">COT-26-0002</strong> e clique em &ldquo;Aprovar e Gerar O.S.&rdquo;.
              </p>
            </div>
          </Link>

          <Link
            href="/ordens-servico"
            className="group p-3 rounded-lg bg-slate-50 hover:bg-[#fdf8eb] border border-slate-200 hover:border-[#cf8415]/60 transition-all flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                PASSO 3
              </span>
              <ClipboardList className="w-4 h-4 text-slate-400 group-hover:text-[#cf8415]" />
            </div>
            <div>
              <div className="font-bold text-slate-900">Bancada &amp; GUM (§7.5)</div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Abra <strong className="font-mono text-slate-700">OS-26-00002</strong>, leia o PTD na bancada e lance a Folha GUM.
              </p>
            </div>
          </Link>

          <Link
            href="/certificados"
            className="group p-3 rounded-lg bg-slate-50 hover:bg-[#fdf8eb] border border-slate-200 hover:border-[#cf8415]/60 transition-all flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                PASSO 4
              </span>
              <Award className="w-4 h-4 text-slate-400 group-hover:text-[#cf8415]" />
            </div>
            <div>
              <div className="font-bold text-slate-900">Certificado (§7.8)</div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Emita <strong className="font-mono text-slate-700">CERT-26-00001</strong> com SHA-256 ou teste Emenda em <strong className="font-mono text-slate-700">CERT-26-00002</strong>.
              </p>
            </div>
          </Link>

          <Link
            href="/seguranca"
            className="group p-3 rounded-lg bg-slate-50 hover:bg-[#fdf8eb] border border-slate-200 hover:border-[#cf8415]/60 transition-all flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                PASSO 5
              </span>
              <Lock className="w-4 h-4 text-slate-400 group-hover:text-[#cf8415]" />
            </div>
            <div>
              <div className="font-bold text-slate-900">Qualidade &amp; Segurança</div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Ative 2FA no perfil, gere backup AES-256-GCM e explore Cartas §7.7 e Matriz §6.2.
              </p>
            </div>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link
          href="/ordens-servico"
          className="bg-white rounded-xl border border-slate-200/90 p-5 hover:border-slate-300 transition-all shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              O.S. em Andamento
            </span>
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <ClipboardList className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">{data.kpis.osOpen}</span>
            <span className="text-xs text-slate-500">de {data.kpis.osTotal} ativas</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            {data.kpis.osOverdue > 0 ? (
              <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" />
                {data.kpis.osOverdue} em atraso
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Todos os prazos em dia
              </span>
            )}
          </div>
        </Link>

        <Link
          href="/cotacoes"
          className="bg-white rounded-xl border border-slate-200/90 p-5 hover:border-slate-300 transition-all shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Comercial Aprovado
            </span>
            <div className="w-9 h-9 rounded-lg bg-[#fdf8eb] text-[#cf8415] flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900">
            {formatBRL(data.kpis.quotesApprovedValue)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            <strong className="text-amber-700">{data.kpis.quotesPending}</strong> cotações aguardando resposta
          </div>
        </Link>

        <Link
          href="/equipamentos"
          className="bg-white rounded-xl border border-slate-200/90 p-5 hover:border-slate-300 transition-all shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Equipamentos Rastreados
            </span>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Gauge className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">{data.kpis.equipmentTotal}</span>
            <span className="text-xs text-slate-500">com Etiqueta QR</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Em <strong>{data.kpis.customersTotal}</strong> clientes ativos
          </div>
        </Link>

        <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Recepção & Suporte
            </span>
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <PackageCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Link href="/protocolos" className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors">
              <div className="text-xl font-bold text-slate-900">{data.kpis.protocolsOpen}</div>
              <div className="text-[11px] text-slate-500">Protocolos abertos</div>
            </Link>
            <Link href="/chamados" className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors">
              <div className="text-xl font-bold text-slate-900 flex items-center gap-1">
                {data.kpis.ticketsOpen}
                <Headphones className="w-3.5 h-3.5 text-[#cf8415]" />
              </div>
              <div className="text-[11px] text-slate-500">Chamados ativos</div>
            </Link>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* O.S. por Setor */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-900 mb-4">O.S. por Setor / Grandeza</h2>
          <div className="space-y-3">
            {data.charts.bySector.map((s) => (
              <div key={s.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 truncate">{s.name}</span>
                  <span className="font-bold text-slate-900">{s.count}</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-900 rounded-full"
                    style={{ width: `${Math.max((s.count / maxSector) * 100, 8)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Carga por Técnico */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-900 mb-4">O.S. Abertas por Técnico</h2>
          <div className="space-y-3">
            {data.charts.byTechnician.map((t) => (
              <div key={t.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 truncate">{t.name}</span>
                  <span className="font-bold text-slate-900">{t.count}</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#cf8415] rounded-full"
                    style={{ width: `${Math.max((t.count / maxTech) * 100, 10)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Funil Comercial */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900">Funil de Cotações</h2>
            <Link href="/cotacoes" className="text-xs font-semibold text-[#cf8415] hover:underline">
              Ver todas
            </Link>
          </div>
          <div className="space-y-2.5">
            {data.charts.quoteFunnel.map((f) => {
              const cfg = getQuoteStatusConfig(f.status);
              return (
                <div
                  key={f.status}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100"
                >
                  <div className="flex items-center gap-2">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${cfg.color}`}>
                      {cfg.label}
                    </span>
                    <span className="text-xs text-slate-500">{f.count}x</span>
                  </div>
                  <span className="text-xs font-bold text-slate-900">{formatBRL(f.total_value)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Operational Lists + Live Audit Trail */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Priority O.S. */}
        <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#cf8415]" />
              <h2 className="text-sm font-bold text-slate-900">Ordens de Serviço Prioritárias</h2>
            </div>
            <Link href="/ordens-servico" className="text-xs font-semibold text-[#cf8415] hover:underline">
              Abrir todas
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-100">
                <tr>
                  <th className="px-4 py-2.5">O.S.</th>
                  <th className="px-4 py-2.5">Cliente / Equipamento</th>
                  <th className="px-4 py-2.5">Técnico</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Prazo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.upcomingOrders.map((os) => {
                  const st = getOsStatusConfig(String(os.status));
                  const due = getDueStatus(os.due_date as string | null, String(os.status));
                  return (
                    <tr key={String(os.id)} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                        <Link href={`/ordens-servico/${os.id}`} className="hover:text-[#cf8415] underline-offset-2 hover:underline">
                          {String(os.number)}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800 truncate max-w-[260px]">
                          {String(os.customer_trade_name || os.customer_name)}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                          {String(os.equipment_name || os.sector)}
                          {os.equipment_tag ? ` • TAG: ${os.equipment_tag}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {String(os.technician_name || 'Não atribuído')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${st.color}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dotColor}`} />
                          {st.code}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-medium ${due.badgeClass}`}>
                          {os.due_date ? formatDateBR(String(os.due_date)) : 'Sem prazo'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Audit Trail */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#cf8415]" />
              <h2 className="text-sm font-bold text-slate-900">Trilha de Rastreabilidade</h2>
            </div>
            <Link href="/rastreabilidade" className="text-xs font-semibold text-[#cf8415] hover:underline">
              Auditoria completa
            </Link>
          </div>
          <div className="p-4 space-y-3 overflow-y-auto max-h-[380px]">
            {data.recentAudit.map((log) => (
              <div key={String(log.id)} className="flex gap-3 text-xs border-l-2 border-slate-200 pl-3 py-0.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">{String(log.entity_code)}</span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {formatDateTimeBR(String(log.created_at))}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-0.5 leading-snug">{String(log.summary)}</p>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Por {String(log.actor_name)} • {String(log.action)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
