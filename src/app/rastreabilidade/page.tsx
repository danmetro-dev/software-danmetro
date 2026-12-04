'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, Search, RefreshCw } from 'lucide-react';
import { formatDateTimeBR } from '@/lib/utils';

const ENTITY_TYPES = [
  { value: '', label: 'Todas as entidades' },
  { value: 'OS', label: 'Ordens de Serviço (O.S.)' },
  { value: 'QUOTE', label: 'Cotações' },
  { value: 'CERTIFICATE', label: 'Certificados de Calibração' },
  { value: 'WORKSHEET', label: 'Folhas de Coleta (§7.5 / GUM)' },
  { value: 'ENVIRONMENT', label: 'Condições Ambientais (§6.3)' },
  { value: 'EQUIPMENT', label: 'Equipamentos' },
  { value: 'STANDARD', label: 'Padrões Lab (RBC)' },
  { value: 'PROTOCOL', label: 'Protocolos Recebimento (PR)' },
  { value: 'RETURN_PROTOCOL', label: 'Protocolos Devolução (PD)' },
  { value: 'EXECUTION_ORDER', label: 'Ordens de Execução (OE)' },
  { value: 'FNC', label: 'Não Conformidades (FNC §7.10)' },
  { value: 'ATTACHMENT', label: 'Fotos & Anexos' },
  { value: 'CUSTOMER', label: 'Clientes' },
  { value: 'TICKET', label: 'Chamados' },
  { value: 'USER', label: 'Usuários' },
  { value: 'COMPANY', label: 'Empresas' },
  { value: 'AUTH', label: 'Autenticação / Acessos' },
];

const ACTION_COLORS: Record<string, string> = {
  CREATED: 'bg-sky-50 text-sky-700 border-sky-200',
  STATUS_CHANGED: 'bg-amber-50 text-amber-800 border-amber-200',
  SIGNED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  STANDARD_USED: 'bg-violet-50 text-violet-700 border-violet-200',
  CONVERTED: 'bg-blue-50 text-blue-700 border-blue-200',
  AMENDED: 'bg-rose-50 text-rose-700 border-rose-200',
  DELETED: 'bg-rose-50 text-rose-700 border-rose-200',
  PDF_EXPORTED: 'bg-slate-100 text-slate-700 border-slate-200',
  UPDATED: 'bg-slate-50 text-slate-600 border-slate-200',
};

export default function RastreabilidadePage() {
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [entityType, setEntityType] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (entityType) sp.set('entityType', entityType);
      if (q.trim()) sp.set('q', q.trim());
      sp.set('limit', '200');
      const res = await fetch(`/api/audit?${sp.toString()}`);
      const data = await res.json();
      setLogs(data.logs || []);
    } finally {
      setLoading(false);
    }
  }, [entityType, q]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#cf8415]" />
            Trilha de Auditoria & Rastreabilidade Global
          </h1>
          <p className="text-sm text-slate-500">
            Registro cronológico imutável de todas as criações, mudanças de status, vínculos de padrões, assinaturas e conversões.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Atualizar
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filtrar por código (OS26..., COT26..., DM-...), usuário ou descrição..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#cf8415]"
        >
          {ENTITY_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Data / Hora</th>
                <th className="px-4 py-3">Entidade</th>
                <th className="px-4 py-3">Ação</th>
                <th className="px-4 py-3">Responsável</th>
                <th className="px-4 py-3">Detalhe / Evidência</th>
                <th className="px-4 py-3">Alteração</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr><td colSpan={6} className="p-8 text-center text-slate-400">Carregando trilha de auditoria...</td></tr>
              )}
              {!loading && logs.length === 0 && (
                <tr><td colSpan={6} className="p-8 text-center text-slate-400">Nenhum evento registrado para este filtro.</td></tr>
              )}
              {logs.map((log) => (
                <tr key={String(log.id)} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 whitespace-nowrap text-slate-500 font-mono text-[11px]">
                    {formatDateTimeBR(String(log.created_at))}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="font-bold text-slate-900">{String(log.entity_code)}</span>
                    <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                      {String(log.entity_type)}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${ACTION_COLORS[String(log.action)] || ACTION_COLORS.UPDATED}`}>
                      {String(log.action)}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-700">
                    {String(log.actor_name)}
                  </td>
                  <td className="px-4 py-3 text-slate-700 max-w-md">
                    {String(log.summary)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-500">
                    {log.old_value || log.new_value ? (
                      <span>
                        <span className="line-through text-slate-400">{String(log.old_value || '—')}</span>
                        {' → '}
                        <strong className="text-slate-800">{String(log.new_value || '—')}</strong>
                      </span>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
