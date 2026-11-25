'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { PackageCheck, Plus, X, CheckCircle2, Printer } from 'lucide-react';
import { formatDateBR } from '@/lib/utils';

export default function ProtocolosPage() {
  const [protocols, setProtocols] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<Array<{ id: number; code: string; legal_name: string; trade_name: string | null }>>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    customer_id: '',
    nfe_entry_number: '',
    entry_date: new Date().toISOString().slice(0, 10),
    due_date: '',
    delivered_by: '',
    items_summary: '',
    notes: '',
  });

  const load = useCallback(async () => {
    const res = await fetch('/api/protocols');
    const data = await res.json();
    setProtocols(data.protocols || []);
  }, []);

  useEffect(() => {
    load();
    fetch('/api/meta').then((r) => r.json()).then((m) => setCustomers(m.customers || []));
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id) return;
    await fetch('/api/protocols', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, customer_id: Number(form.customer_id) }),
    });
    setModalOpen(false);
    setForm({ customer_id: '', nfe_entry_number: '', entry_date: new Date().toISOString().slice(0, 10), due_date: '', delivered_by: '', items_summary: '', notes: '' });
    load();
  };

  const toggleStatus = async (id: number, current: string) => {
    await fetch('/api/protocols', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: current === 'ABERTO' ? 'FINALIZADO' : 'ABERTO' }),
    });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <PackageCheck className="w-6 h-6 text-[#cf8415]" />
            Protocolos de Entrada
          </h1>
          <p className="text-sm text-slate-500">
            Registro rastreável de recebimento de instrumentos, NF-e de remessa e vínculo às Ordens de Serviço.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Protocolo
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Protocolo</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">NF-e Entrada</th>
                <th className="px-4 py-3">Itens Recebidos</th>
                <th className="px-4 py-3">Entrada / Prazo</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {protocols.map((p) => (
                <tr key={String(p.id)} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                    {String(p.number)}
                    <div className="text-[10px] font-normal text-slate-400">{String(p.linked_os_count || 0)} O.S. vinculada(s)</div>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{String(p.customer_trade_name || p.customer_name)}</td>
                  <td className="px-4 py-3 text-slate-600">{String(p.nfe_entry_number || '—')}</td>
                  <td className="px-4 py-3 text-slate-700 max-w-xs">
                    <div className="line-clamp-2">{String(p.items_summary || '—')}</div>
                    {Boolean(p.delivered_by) && <div className="text-[10px] text-slate-400">Entregue por: {String(p.delivered_by)}</div>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                    <div>Entrada: {formatDateBR(String(p.entry_date))}</div>
                    <div>Prazo: {formatDateBR(p.due_date as string | null)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                      p.status === 'ABERTO' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}>
                      {String(p.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      onClick={() => toggleStatus(Number(p.id), String(p.status))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      {p.status === 'ABERTO' ? 'Finalizar' : 'Reabrir'}
                    </button>
                    <button
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Registrar Protocolo de Entrada</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                <select required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  <option value="">Selecione...</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.trade_name || c.legal_name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Número NF-e de Entrada</label>
                  <input value={form.nfe_entry_number} onChange={(e) => setForm({ ...form, nfe_entry_number: e.target.value })} placeholder="Ex.: NF-e 004891" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Entregue por (Portador / Transp.)</label>
                  <input value={form.delivered_by} onChange={(e) => setForm({ ...form, delivered_by: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data de Entrada</label>
                  <input type="date" value={form.entry_date} onChange={(e) => setForm({ ...form, entry_date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prazo Previsto</label>
                  <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Resumo dos Instrumentos & Acessórios Recebidos *</label>
                <textarea required rows={3} value={form.items_summary} onChange={(e) => setForm({ ...form, items_summary: e.target.value })} placeholder="Ex.: 2x Paquímetros em estojo + 1x Balança com fonte..." className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Condições Físicas / Observações</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Registrar Protocolo</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
