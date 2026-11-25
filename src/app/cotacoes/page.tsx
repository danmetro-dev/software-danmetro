'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Kanban, List, Plus, Search, X, Trash2, ArrowRight, Calendar } from 'lucide-react';
import {
  QUOTE_STATUSES,
  SERVICE_TYPES,
  PAYMENT_CONDITIONS,
  DELIVERY_TERMS,
  VALIDITY_TERMS,
  TRANSPORT_OPTIONS,
  SECTORS,
  EXECUTION_LOCATIONS,
  getQuoteStatusConfig,
} from '@/lib/constants';
import { formatBRL, formatDateBR } from '@/lib/utils';

interface MetaData {
  customers: Array<{ id: number; code: string; legal_name: string; trade_name: string | null; phone: string | null; email: string | null }>;
  catalog: Array<{ id: number; code: string; name: string; sector: string; base_price: number; default_type: string }>;
}

function CotacoesContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [quotes, setQuotes] = useState<Array<Record<string, unknown>>>([]);
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [q, setQ] = useState('');
  const [dragId, setDragId] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(searchParams.get('nova') === '1');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    customer_id: '',
    contact_name: '',
    contact_phone: '',
    contact_email: '',
    service_type: 'Calibração rastreável',
    transport: 'Por conta do cliente',
    payment_condition: 'Boleto 30 dias',
    delivery_term: '7 dias úteis',
    validity_term: '15 dias',
    next_contact_date: '',
    notes: '',
  });
  const [items, setItems] = useState([
    {
      service_catalog_id: '',
      description: '',
      sector: 'Massa',
      execution_location: 'Laboratório DANMETRO',
      calibration_kind: 'Rastreável',
      quantity: 1,
      unit_price: 0,
    },
  ]);

  const loadQuotes = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    const res = await fetch(`/api/quotes?${sp.toString()}`);
    const data = await res.json();
    setQuotes(data.quotes || []);
  }, [q]);

  useEffect(() => {
    loadQuotes();
  }, [loadQuotes]);

  useEffect(() => {
    fetch('/api/meta').then((r) => r.json()).then(setMeta);
  }, []);

  useEffect(() => {
    if (searchParams.get('nova') === '1') setModalOpen(true);
  }, [searchParams]);

  const handleDrop = async (targetStatus: string) => {
    if (!dragId) return;
    const id = dragId;
    setDragId(null);
    setDragOver(null);
    setQuotes((prev) => prev.map((qt) => (Number(qt.id) === id ? { ...qt, status: targetStatus } : qt)));
    await fetch(`/api/quotes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: targetStatus }),
    });
    loadQuotes();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id) return;
    setSaving(true);
    try {
      const res = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          customer_id: Number(form.customer_id),
          items: items.filter((i) => i.description.trim()),
        }),
      });
      const data = await res.json();
      if (res.ok && data.quote?.id) {
        setModalOpen(false);
        router.push(`/cotacoes/${data.quote.id}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const totalDraft = items.reduce((acc, i) => acc + Number(i.quantity || 0) * Number(i.unit_price || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Cotações & Propostas Comerciais</h1>
          <p className="text-sm text-slate-500">
            Gerencie o funil comercial, gere propostas em PDF e converta aprovações em O.S. com 1 clique.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                view === 'kanban' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" /> Kanban
            </button>
            <button
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                view === 'list' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Lista
            </button>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Plus className="w-4 h-4 text-[#edb94f]" /> Nova Cotação
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por número, cliente ou vendedor..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="flex gap-3.5 overflow-x-auto pb-4">
          {QUOTE_STATUSES.map((col) => {
            const colQuotes = quotes.filter((qt) => qt.status === col.code);
            const colTotal = colQuotes.reduce((acc, qt) => acc + Number(qt.total_value || 0), 0);
            return (
              <div
                key={col.code}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(col.code);
                }}
                onDragLeave={() => setDragOver(null)}
                onDrop={() => handleDrop(col.code)}
                className={`w-[285px] shrink-0 rounded-xl border border-t-4 ${col.accent} flex flex-col max-h-[72vh] ${
                  dragOver === col.code ? 'bg-amber-50/70 border-amber-300' : 'bg-slate-100/70 border-slate-200'
                }`}
              >
                <div className="px-3.5 py-3 border-b border-slate-200/70">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{col.label}</span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200">
                      {colQuotes.length}
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-0.5">{formatBRL(colTotal)}</div>
                </div>

                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {colQuotes.map((qt) => (
                    <div
                      key={String(qt.id)}
                      draggable
                      onDragStart={() => setDragId(Number(qt.id))}
                      className="bg-white rounded-lg border border-slate-200 p-3 shadow-2xs hover:border-[#cf8415]/60 cursor-grab space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <Link href={`/cotacoes/${qt.id}`} className="text-xs font-bold text-slate-900 hover:text-[#cf8415] hover:underline">
                          {String(qt.number)} {Number(qt.revision || 0) > 0 ? `Rev.${qt.revision}` : ''}
                        </Link>
                        <span className="text-xs font-bold text-emerald-700">{formatBRL(Number(qt.total_value))}</span>
                      </div>
                      <div className="text-xs font-semibold text-slate-800 line-clamp-1">
                        {String(qt.customer_trade_name || qt.customer_name)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {String(qt.service_type)} • {String(qt.items_count)} item(ns)
                      </div>
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {qt.next_contact_date ? `Retorno ${formatDateBR(String(qt.next_contact_date))}` : formatDateBR(String(qt.created_at))}
                        </span>
                        <Link href={`/cotacoes/${qt.id}`} className="text-[#cf8415] font-semibold inline-flex items-center gap-0.5">
                          Abrir <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Cotação</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Tipo / Pagamento</th>
                <th className="px-4 py-3">Valor</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">O.S. Vinculadas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {quotes.map((qt) => {
                const st = getQuoteStatusConfig(String(qt.status));
                return (
                  <tr key={String(qt.id)} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-bold">
                      <Link href={`/cotacoes/${qt.id}`} className="text-slate-900 hover:text-[#cf8415] hover:underline">
                        {String(qt.number)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{String(qt.customer_trade_name || qt.customer_name)}</td>
                    <td className="px-4 py-3 text-slate-600">{String(qt.service_type)} • {String(qt.payment_condition)}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{formatBRL(Number(qt.total_value))}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${st.color}`}>{st.label}</span>
                    </td>
                    <td className="px-4 py-3">{Number(qt.linked_os_count || 0)} O.S.</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Nova Cotação */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <h3 className="text-base font-bold text-slate-900">Nova Cotação Comercial</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                  <select
                    required
                    value={form.customer_id}
                    onChange={(e) => {
                      const c = meta?.customers.find((x) => String(x.id) === e.target.value);
                      setForm({
                        ...form,
                        customer_id: e.target.value,
                        contact_phone: c?.phone || '',
                        contact_email: c?.email || '',
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecione o cliente...</option>
                    {meta?.customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.code} — {c.trade_name || c.legal_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Contato no Cliente</label>
                  <input
                    value={form.contact_name}
                    onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                    placeholder="Nome do solicitante"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo de Serviço</label>
                  <select value={form.service_type} onChange={(e) => setForm({ ...form, service_type: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Condição de Pagamento</label>
                  <select value={form.payment_condition} onChange={(e) => setForm({ ...form, payment_condition: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {PAYMENT_CONDITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prazo de Entrega</label>
                  <select value={form.delivery_term} onChange={(e) => setForm({ ...form, delivery_term: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {DELIVERY_TERMS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transporte</label>
                  <select value={form.transport} onChange={(e) => setForm({ ...form, transport: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {TRANSPORT_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Validade da Proposta</label>
                  <select value={form.validity_term} onChange={(e) => setForm({ ...form, validity_term: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {VALIDITY_TERMS.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Próximo Contato (Follow-up)</label>
                  <input type="date" value={form.next_contact_date} onChange={(e) => setForm({ ...form, next_contact_date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>

              {/* Items */}
              <div className="space-y-2.5 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 text-sm">Itens de Serviço</span>
                  <button
                    type="button"
                    onClick={() =>
                      setItems([
                        ...items,
                        { service_catalog_id: '', description: '', sector: 'Massa', execution_location: 'Laboratório DANMETRO', calibration_kind: 'Rastreável', quantity: 1, unit_price: 0 },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar Item
                  </button>
                </div>

                {items.map((it, idx) => (
                  <div key={idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Catálogo (opcional)</label>
                      <select
                        value={it.service_catalog_id}
                        onChange={(e) => {
                          const cat = meta?.catalog.find((c) => String(c.id) === e.target.value);
                          const copy = [...items];
                          copy[idx] = {
                            ...copy[idx],
                            service_catalog_id: e.target.value,
                            description: cat ? `${cat.code} — ${cat.name}` : copy[idx].description,
                            sector: cat ? cat.sector : copy[idx].sector,
                            unit_price: cat ? cat.base_price : copy[idx].unit_price,
                          };
                          setItems(copy);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                      >
                        <option value="">Personalizado...</option>
                        {meta?.catalog.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Descrição *</label>
                      <input
                        required
                        value={it.description}
                        onChange={(e) => {
                          const copy = [...items];
                          copy[idx].description = e.target.value;
                          setItems(copy);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Setor</label>
                      <select
                        value={it.sector}
                        onChange={(e) => {
                          const copy = [...items];
                          copy[idx].sector = e.target.value;
                          setItems(copy);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                      >
                        {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Local</label>
                      <select
                        value={it.execution_location}
                        onChange={(e) => {
                          const copy = [...items];
                          copy[idx].execution_location = e.target.value;
                          setItems(copy);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                      >
                        {EXECUTION_LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Qtd</label>
                      <input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) => {
                          const copy = [...items];
                          copy[idx].quantity = Number(e.target.value);
                          setItems(copy);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Valor Unit. (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={it.unit_price}
                        onChange={(e) => {
                          const copy = [...items];
                          copy[idx].unit_price = Number(e.target.value);
                          setItems(copy);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                      />
                    </div>
                    <div className="sm:col-span-5 text-right font-bold text-slate-800 pb-1.5">
                      Subtotal: {formatBRL(it.quantity * it.unit_price)}
                    </div>
                    <div className="sm:col-span-2 text-right">
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setItems(items.filter((_, i) => i !== idx))}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <div className="text-right text-base font-extrabold text-slate-900 pt-2">
                  Total da Proposta: {formatBRL(totalDraft)}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações Comerciais (aparecem no PDF)</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">
                  Cancelar
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  {saving ? 'Salvando...' : 'Criar Proposta Comercial'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CotacoesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Carregando...</div>}>
      <CotacoesContent />
    </Suspense>
  );
}
