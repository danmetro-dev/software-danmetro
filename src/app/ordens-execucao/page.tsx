'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileCheck2, Plus, Search, X, ArrowRight } from 'lucide-react';
import { EXECUTION_ORDER_STATUSES } from '@/lib/constants';
import { formatBRL, formatDateBR } from '@/lib/utils';

export default function OrdensExecucaoPage() {
  const router = useRouter();
  const [list, setList] = useState<Array<Record<string, unknown>>>([]);
  const [quotes, setQuotes] = useState<Array<Record<string, unknown>>>([]);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedQuoteId, setSelectedQuoteId] = useState('');
  const [executionDate, setExecutionDate] = useState(new Date().toISOString().slice(0, 10));
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    const res = await fetch(`/api/execution-orders?${sp.toString()}`);
    const data = await res.json();
    setList(data.executionOrders || []);
  }, [q]);

  useEffect(() => {
    load();
    fetch('/api/quotes').then((r) => r.json()).then((d) => setQuotes(d.quotes || []));
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQuoteId) return;
    setCreating(true);
    try {
      const res = await fetch('/api/execution-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quote_id: Number(selectedQuoteId), execution_date: executionDate }),
      });
      const data = await res.json();
      if (res.ok && data.executionOrder?.id) {
        setModalOpen(false);
        router.push(`/ordens-execucao/${data.executionOrder.id}`);
      }
    } finally {
      setCreating(false);
    }
  };

  const getSt = (code: string) =>
    EXECUTION_ORDER_STATUSES.find((s) => s.code === code) || EXECUTION_ORDER_STATUSES[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <FileCheck2 className="w-6 h-6 text-[#cf8415]" />
              Ordens de Execução (O.E.)
            </h1>
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">OE-AA-NNNN</span>
          </div>
          <p className="text-sm text-slate-500">
            Layout oficial Danmetro que unifica Cotação + Ordens de Serviço + Acompanhamento de Faturamento/Boleto/Pesquisa.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Gerar Ordem de Execução
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por número OE, Cotação, cliente ou Nota Fiscal..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Nº O.E.</th>
                <th className="px-4 py-3">Cotação Base</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Prazo / Execução</th>
                <th className="px-4 py-3">Valor Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Abrir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((oe) => {
                const st = getSt(String(oe.status));
                return (
                  <tr key={String(oe.id)} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">
                      <Link href={`/ordens-execucao/${oe.id}`} className="hover:text-[#cf8415] hover:underline">
                        {String(oe.number)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {oe.quote_number ? (
                        <Link href={`/cotacoes/${oe.quote_id}`} className="hover:underline">{String(oe.quote_number)}</Link>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{String(oe.customer_trade_name || oe.customer_name)}</td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{String(oe.delivery_term || '—')}</div>
                      {Boolean(oe.execution_date) && <div className="text-[11px] text-slate-400">Data: {formatDateBR(String(oe.execution_date))}</div>}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">{formatBRL(Number(oe.total_value))}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${st.color}`}>{st.label}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/ordens-execucao/${oe.id}`} className="inline-flex items-center gap-1 text-[#cf8415] font-semibold hover:underline">
                        Abrir / PDF <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Gerar Ordem de Execução (Cotação + O.S.)</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3.5 text-xs">
              <p className="text-slate-500">
                Selecione a Cotação base: o sistema puxa automaticamente o cliente, endereço, planejamento, itens e todas as Ordens de Serviço vinculadas.
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cotação *</label>
                <select
                  required
                  value={selectedQuoteId}
                  onChange={(e) => setSelectedQuoteId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecione a cotação...</option>
                  {quotes.map((qt) => (
                    <option key={String(qt.id)} value={String(qt.id)}>
                      {String(qt.number)} — {String(qt.customer_trade_name || qt.customer_name)} ({formatBRL(Number(qt.total_value))})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Data Prevista de Execução</label>
                <input type="date" value={executionDate} onChange={(e) => setExecutionDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" disabled={creating} className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  {creating ? 'Gerando...' : 'Gerar Ordem de Execução'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
