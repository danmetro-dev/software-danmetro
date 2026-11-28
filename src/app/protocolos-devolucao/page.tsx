'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PackageOpen, Plus, Search, X, ArrowRight } from 'lucide-react';
import { DELIVERY_METHODS, DELIVERY_DOC_TYPES } from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';

export default function ProtocolosDevolucaoPage() {
  const router = useRouter();
  const [list, setList] = useState<Array<Record<string, unknown>>>([]);
  const [meta, setMeta] = useState<{
    customers: Array<{ id: number; code: string; legal_name: string; trade_name: string | null }>;
    protocols: Array<{ id: number; number: string; customer_id: number; customer_name: string }>;
  } | null>(null);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    entry_protocol_id: '',
    customer_id: '',
    delivery_method: 'Entrega Empresa',
    delivery_doc_type: 'Recibo de Devolução',
    delivery_doc_number: '',
    carrier_name: '',
    tracking_code: '',
    packaging_description: '',
    return_date: new Date().toISOString().slice(0, 10),
    items_summary: '',
    notes: '',
  });

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    const res = await fetch(`/api/return-protocols?${sp.toString()}`);
    const data = await res.json();
    setList(data.returnProtocols || []);
  }, [q]);

  useEffect(() => {
    load();
    fetch('/api/meta').then((r) => r.json()).then(setMeta);
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/return-protocols', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        entry_protocol_id: form.entry_protocol_id ? Number(form.entry_protocol_id) : null,
        customer_id: form.customer_id ? Number(form.customer_id) : null,
      }),
    });
    const data = await res.json();
    if (res.ok && data.returnProtocol?.id) {
      setModalOpen(false);
      router.push(`/protocolos-devolucao/${data.returnProtocol.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <PackageOpen className="w-6 h-6 text-[#cf8415]" />
              Protocolos de Devolução
            </h1>
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">PD-AA-NNNN</span>
          </div>
          <p className="text-sm text-slate-500">
            Saída e entrega de instrumentos ao cliente com herança automática do recebimento, CPF, assinatura digital e PDF.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Nova Devolução (PD)
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por número PD, protocolo de entrada, cliente ou recebedor..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Nº Devolução</th>
                <th className="px-4 py-3">Origem (Entrada)</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Forma de Saída / Transportador</th>
                <th className="px-4 py-3">Data Saída</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Abrir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((rp) => (
                <tr key={String(rp.id)} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">
                    <Link href={`/protocolos-devolucao/${rp.id}`} className="hover:text-[#cf8415] hover:underline">
                      {String(rp.number)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                    {rp.entry_protocol_number ? String(rp.entry_protocol_number) : 'Avulso'}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{String(rp.customer_trade_name || rp.customer_name)}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>{String(rp.delivery_method)}</div>
                    {Boolean(rp.carrier_name || rp.tracking_code) && (
                      <div className="text-[11px] text-slate-400">
                        {String(rp.carrier_name || '')} {rp.tracking_code ? `• ${rp.tracking_code}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDateBR(String(rp.return_date))}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                      rp.status === 'DEVOLVIDO'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}>
                      {rp.status === 'DEVOLVIDO' ? 'Devolvido & Assinado' : 'Pendente Assinatura'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/protocolos-devolucao/${rp.id}`} className="inline-flex items-center gap-1 text-[#cf8415] font-semibold hover:underline">
                      Detalhes / PDF <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Novo Protocolo de Devolução (PD)</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Vincular Protocolo de Recebimento (herda cliente, entrada e O.S.)</label>
                <select
                  value={form.entry_protocol_id}
                  onChange={(e) => {
                    const pr = meta?.protocols.find((p) => String(p.id) === e.target.value);
                    setForm({
                      ...form,
                      entry_protocol_id: e.target.value,
                      customer_id: pr ? String(pr.customer_id) : form.customer_id,
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Sem vínculo (devolução avulsa)</option>
                  {meta?.protocols.map((p) => (
                    <option key={p.id} value={p.id}>{p.number} — {p.customer_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                <select required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  <option value="">Selecione...</option>
                  {meta?.customers.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.trade_name || c.legal_name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Forma de Saída</label>
                  <select value={form.delivery_method} onChange={(e) => setForm({ ...form, delivery_method: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {DELIVERY_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Documento de Entrega</label>
                  <select value={form.delivery_doc_type} onChange={(e) => setForm({ ...form, delivery_doc_type: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {DELIVERY_DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transportador</label>
                  <input value={form.carrier_name} onChange={(e) => setForm({ ...form, carrier_name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Localizador / Rastreio</label>
                  <input value={form.tracking_code} onChange={(e) => setForm({ ...form, tracking_code: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data de Devolução</label>
                  <input type="date" value={form.return_date} onChange={(e) => setForm({ ...form, return_date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nº Doc. Entrega</label>
                  <input value={form.delivery_doc_number} onChange={(e) => setForm({ ...form, delivery_doc_number: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Descrição da Embalagem de Saída</label>
                <input value={form.packaging_description} onChange={(e) => setForm({ ...form, packaging_description: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações da Devolução</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Emitir Devolução PD</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
