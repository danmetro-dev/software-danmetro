'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Headphones, Plus, X, Wand2 } from 'lucide-react';
import { SECTORS } from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';

export default function ChamadosPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<Array<{ id: number; code: string; legal_name: string; trade_name: string | null }>>([]);
  const [users, setUsers] = useState<Array<{ id: number; name: string }>>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    customer_id: '',
    requester_name: '',
    responsible_name: '',
    title: '',
    description: '',
    sector: 'Temperatura e Umidade',
    category: 'Atendimento ao cliente',
    origin: 'Cliente',
    priority: 'Normal',
  });

  const load = useCallback(async () => {
    const res = await fetch('/api/tickets');
    const data = await res.json();
    setTickets(data.tickets || []);
  }, []);

  useEffect(() => {
    load();
    fetch('/api/meta').then((r) => r.json()).then((m) => {
      setCustomers(m.customers || []);
      setUsers(m.users || []);
    });
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id || !form.title.trim()) return;
    await fetch('/api/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, customer_id: Number(form.customer_id) }),
    });
    setModalOpen(false);
    setForm({ customer_id: '', requester_name: '', responsible_name: '', title: '', description: '', sector: 'Temperatura e Umidade', category: 'Atendimento ao cliente', origin: 'Cliente', priority: 'Normal' });
    load();
  };

  const convertToOs = async (ticketId: number) => {
    const res = await fetch('/api/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'convert_to_os', ticket_id: ticketId }),
    });
    const data = await res.json();
    if (res.ok && data.osId) {
      router.push(`/ordens-servico/${data.osId}`);
    }
  };

  const priorityColor = (p: string) =>
    p === 'Alta'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : p === 'Baixa'
      ? 'bg-slate-100 text-slate-600 border-slate-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Headphones className="w-6 h-6 text-[#cf8415]" />
            Chamados de Atendimento
          </h1>
          <p className="text-sm text-slate-500">
            Solicitações de clientes e ocorrências internas com conversão direta em Ordem de Serviço.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Chamado
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {tickets.map((t) => (
          <div key={String(t.id)} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-2xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500">{String(t.number)}</span>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${priorityColor(String(t.priority))}`}>
                    Prioridade {String(t.priority)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                    {String(t.status)}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-1">{String(t.title)}</h3>
                <div className="text-xs text-slate-500">
                  {String(t.customer_trade_name || t.customer_name)}
                  {t.equipment_name ? ` • ${t.equipment_name} (${t.equipment_tag || ''})` : ''}
                </div>
              </div>
            </div>

            {Boolean(t.description) && (
              <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100">
                {String(t.description)}
              </p>
            )}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
              <div className="text-[11px] text-slate-500">
                Resp.: <strong>{String(t.responsible_name || '—')}</strong> • {formatDateBR(String(t.created_at))}
              </div>
              {t.service_order_id ? (
                <Link href={`/ordens-servico/${t.service_order_id}`} className="text-xs font-bold text-[#cf8415] hover:underline">
                  Ver O.S. {String(t.linked_os_number)} →
                </Link>
              ) : (
                <button
                  onClick={() => convertToOs(Number(t.id))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#cf8415] hover:bg-[#b06510] text-white text-xs font-semibold"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Converter em O.S.
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Abrir Novo Chamado</h3>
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
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Título do Chamado *</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Solicitante</label>
                  <input value={form.requester_name} onChange={(e) => setForm({ ...form, requester_name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Responsável</label>
                  <select value={form.responsible_name} onChange={(e) => setForm({ ...form, responsible_name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    <option value="">Selecionar responsável...</option>
                    {users.map((u) => <option key={u.id} value={u.name}>{u.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Setor</label>
                  <select value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prioridade</label>
                  <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    <option value="Baixa">Baixa</option>
                    <option value="Normal">Normal</option>
                    <option value="Alta">Alta</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Descrição</label>
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Abrir Chamado</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
