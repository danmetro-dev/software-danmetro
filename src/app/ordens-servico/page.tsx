'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Kanban,
  List,
  Plus,
  Search,
  X,
  Calendar,
  User,
  Gauge,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import {
  OS_STATUSES,
  KANBAN_OS_COLUMNS,
  SECTORS,
  SERVICE_TYPES,
  EXECUTION_LOCATIONS,
  getOsStatusConfig,
} from '@/lib/constants';
import { formatDateBR, getDueStatus } from '@/lib/utils';

interface MetaData {
  users: Array<{ id: number; name: string; role: string }>;
  customers: Array<{ id: number; code: string; legal_name: string; trade_name: string | null }>;
  protocols: Array<{ id: number; number: string; customer_id: number }>;
  catalog: Array<{ id: number; code: string; name: string; sector: string; procedure_code: string | null; base_price: number; default_type: string }>;
}

function OrdensServicoContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [q, setQ] = useState('');
  const [sector, setSector] = useState('');
  const [technician, setTechnician] = useState('');
  const [status, setStatus] = useState('');

  // Drag state
  const [dragId, setDragId] = useState<number | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  // New OS modal
  const [modalOpen, setModalOpen] = useState(searchParams.get('nova') === '1');
  const [customerEquipment, setCustomerEquipment] = useState<Array<Record<string, unknown>>>([]);
  const [form, setForm] = useState({
    customer_id: '',
    equipment_id: '',
    protocol_id: '',
    service_type: 'Calibração rastreável',
    sector: 'Temperatura e Umidade',
    execution_location: 'Laboratório DANMETRO',
    technician_name: 'Everton Marques',
    due_date: '',
    scheduled_date: '',
    estimated_value: '',
    summary: '',
    problem_description: '',
  });
  const [saving, setSaving] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set('q', q.trim());
      if (sector) sp.set('sector', sector);
      if (technician) sp.set('technician', technician);
      if (status) sp.set('status', status);
      const res = await fetch(`/api/service-orders?${sp.toString()}`);
      const data = await res.json();
      setOrders(data.orders || []);
    } finally {
      setLoading(false);
    }
  }, [q, sector, technician, status]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    fetch('/api/meta').then((r) => r.json()).then(setMeta);
  }, []);

  useEffect(() => {
    if (searchParams.get('nova') === '1') {
      setModalOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!form.customer_id) {
      setCustomerEquipment([]);
      return;
    }
    fetch(`/api/equipment?customerId=${form.customer_id}`)
      .then((r) => r.json())
      .then((d) => setCustomerEquipment(d.equipment || []));
  }, [form.customer_id]);

  const handleDropOnColumn = async (columnDefaultStatus: string) => {
    if (!dragId) return;
    const osId = dragId;
    setDragId(null);
    setDragOverCol(null);

    // Optimistic update
    setOrders((prev) =>
      prev.map((o) => (Number(o.id) === osId ? { ...o, status: columnDefaultStatus } : o))
    );

    await fetch(`/api/service-orders/${osId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: columnDefaultStatus }),
    });
    loadOrders();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id) return;
    setSaving(true);
    try {
      const res = await fetch('/api/service-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          customer_id: Number(form.customer_id),
          equipment_id: form.equipment_id ? Number(form.equipment_id) : null,
          protocol_id: form.protocol_id ? Number(form.protocol_id) : null,
          estimated_value: Number(form.estimated_value || 0),
        }),
      });
      const data = await res.json();
      if (res.ok && data.order?.id) {
        setModalOpen(false);
        router.push(`/ordens-servico/${data.order.id}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const technicians = meta?.users.filter((u) => u.role === 'TECNICO' || u.role === 'ADMIN') || [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Ordens de Serviço</h1>
          <p className="text-sm text-slate-500">
            Arraste os cards no Kanban para atualizar o status com registro automático na trilha de auditoria.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                view === 'kanban' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              Kanban
            </button>
            <button
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                view === 'list' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Lista
            </button>
          </div>

          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white shadow-xs"
          >
            <Plus className="w-4 h-4 text-[#edb94f]" />
            Nova O.S.
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar O.S., cliente, TAG, série..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Todos os setores</option>
          {SECTORS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          value={technician}
          onChange={(e) => setTechnician(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Todos os técnicos</option>
          {technicians.map((t) => (
            <option key={t.id} value={t.name}>{t.name}</option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Todos os status (17)</option>
          {OS_STATUSES.map((s) => (
            <option key={s.code} value={s.code}>{s.code} — {s.label}</option>
          ))}
        </select>
      </div>

      {/* KANBAN VIEW */}
      {view === 'kanban' ? (
        <div className="flex gap-3.5 overflow-x-auto pb-4">
          {KANBAN_OS_COLUMNS.map((col) => {
            const colOrders = orders.filter((o) => getOsStatusConfig(String(o.status)).kanbanColumn === col.id);
            const isOver = dragOverCol === col.id;
            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverCol(col.id);
                }}
                onDragLeave={() => setDragOverCol(null)}
                onDrop={() => handleDropOnColumn(col.defaultStatus)}
                className={`w-[295px] shrink-0 rounded-xl border border-t-4 ${col.accent} transition-colors flex flex-col max-h-[72vh] ${
                  isOver ? 'bg-amber-50/70 border-amber-300' : 'bg-slate-100/70 border-slate-200/90'
                }`}
              >
                <div className="px-3.5 py-3 border-b border-slate-200/70 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{col.title}</div>
                    <div className="text-[10px] text-slate-400">{col.description}</div>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                    {colOrders.length}
                  </span>
                </div>

                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {colOrders.length === 0 && (
                    <div className="py-8 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-lg">
                      Arraste uma O.S. aqui
                    </div>
                  )}
                  {colOrders.map((os) => {
                    const st = getOsStatusConfig(String(os.status));
                    const due = getDueStatus(os.due_date as string | null, String(os.status));
                    return (
                      <div
                        key={String(os.id)}
                        draggable
                        onDragStart={() => setDragId(Number(os.id))}
                        onDragEnd={() => {
                          setDragId(null);
                          setDragOverCol(null);
                        }}
                        className="bg-white rounded-lg border border-slate-200 p-3 shadow-2xs hover:border-[#cf8415]/60 hover:shadow-sm cursor-grab active:cursor-grabbing transition-all space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/ordens-servico/${os.id}`}
                            className="text-xs font-bold text-slate-900 hover:text-[#cf8415] hover:underline"
                          >
                            {String(os.number)}
                          </Link>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${st.color}`}>
                            {st.code}
                          </span>
                        </div>

                        <div>
                          <div className="text-xs font-semibold text-slate-800 line-clamp-1">
                            {String(os.customer_trade_name || os.customer_name)}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 line-clamp-1">
                            <Gauge className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>
                              {String(os.equipment_name || os.sector)}
                              {os.equipment_tag ? ` • ${os.equipment_tag}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                            {String(os.sector)}
                          </span>
                          {Boolean(os.quote_number) && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-0.5">
                              <Link2 className="w-2.5 h-2.5" />
                              {String(os.quote_number)}
                            </span>
                          )}
                          {Boolean(os.protocol_number) && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
                              {String(os.protocol_number)}
                            </span>
                          )}
                          {Number(os.standards_count || 0) > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 inline-flex items-center gap-0.5">
                              <ShieldCheck className="w-2.5 h-2.5" />
                              {String(os.standards_count)} padrão(ões)
                            </span>
                          )}
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 flex items-center gap-1 truncate max-w-[140px]">
                            <User className="w-3 h-3 shrink-0" />
                            {String(os.technician_name || 'N/A')}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-medium flex items-center gap-1 ${due.badgeClass}`}>
                            <Calendar className="w-2.5 h-2.5" />
                            {os.due_date ? formatDateBR(String(os.due_date)) : 'S/ prazo'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* LIST VIEW */
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">O.S.</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Equipamento / TAG</th>
                  <th className="px-4 py-3">Setor / Tipo</th>
                  <th className="px-4 py-3">Técnico</th>
                  <th className="px-4 py-3">Vínculos</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Prazo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr><td colSpan={8} className="p-8 text-center text-slate-400">Carregando ordens de serviço...</td></tr>
                )}
                {!loading && orders.map((os) => {
                  const st = getOsStatusConfig(String(os.status));
                  const due = getDueStatus(os.due_date as string | null, String(os.status));
                  return (
                    <tr key={String(os.id)} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-bold">
                        <Link href={`/ordens-servico/${os.id}`} className="text-slate-900 hover:text-[#cf8415] hover:underline">
                          {String(os.number)}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{String(os.customer_trade_name || os.customer_name)}</div>
                        <div className="text-[11px] text-slate-400">{String(os.customer_city || '')}/{String(os.customer_state || '')}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{String(os.equipment_name || '—')}</div>
                        {Boolean(os.equipment_tag) && <div className="text-[11px] text-slate-500">TAG: {String(os.equipment_tag)}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">{String(os.sector)}</div>
                        <div className="text-[11px] text-slate-400">{String(os.service_type)}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{String(os.technician_name || '—')}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {Boolean(os.quote_number) && <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-50 text-amber-800 border border-amber-200">{String(os.quote_number)}</span>}
                          {Boolean(os.protocol_number) && <span className="px-1.5 py-0.5 text-[10px] rounded bg-teal-50 text-teal-700 border border-teal-200">{String(os.protocol_number)}</span>}
                          {Boolean(os.certificate_number) && <span className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-50 text-emerald-700 border border-emerald-200">{String(os.certificate_number)}</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${st.color}`}>
                          {st.code} — {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-medium ${due.badgeClass}`}>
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
      )}

      {/* Modal Nova O.S. */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h3 className="text-base font-bold text-slate-900">Abrir Nova Ordem de Serviço</h3>
                <p className="text-xs text-slate-500">Vincule cliente, equipamento e protocolo para rastreabilidade completa.</p>
              </div>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                  <select
                    required
                    value={form.customer_id}
                    onChange={(e) => setForm({ ...form, customer_id: e.target.value, equipment_id: '' })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecione o cliente...</option>
                    {meta?.customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.trade_name || c.legal_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Equipamento do Cliente</label>
                  <select
                    value={form.equipment_id}
                    onChange={(e) => {
                      const eq = customerEquipment.find((x) => String(x.id) === e.target.value);
                      setForm({
                        ...form,
                        equipment_id: e.target.value,
                        sector: eq?.sector ? String(eq.sector) : form.sector,
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecione (opcional)...</option>
                    {customerEquipment.map((eq) => (
                      <option key={String(eq.id)} value={String(eq.id)}>
                        {String(eq.name)} {eq.tag ? `(${eq.tag})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Protocolo de Entrada</label>
                  <select
                    value={form.protocol_id}
                    onChange={(e) => setForm({ ...form, protocol_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Sem protocolo vinculado</option>
                    {meta?.protocols
                      .filter((p) => !form.customer_id || String(p.customer_id) === form.customer_id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>{p.number}</option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo de Serviço</label>
                  <select
                    value={form.service_type}
                    onChange={(e) => setForm({ ...form, service_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Setor / Grandeza</label>
                  <select
                    value={form.sector}
                    onChange={(e) => setForm({ ...form, sector: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Local de Execução</label>
                  <select
                    value={form.execution_location}
                    onChange={(e) => setForm({ ...form, execution_location: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {EXECUTION_LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Técnico Responsável</label>
                  <select
                    value={form.technician_name}
                    onChange={(e) => setForm({ ...form, technician_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Não atribuído">Não atribuído</option>
                    {technicians.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prazo de Entrega</label>
                  <input
                    type="date"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Valor Estimado (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.estimated_value}
                    onChange={(e) => setForm({ ...form, estimated_value: e.target.value })}
                    placeholder="0,00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Resumo / Procedimento (ex.: PTD-001)</label>
                  <input
                    value={form.summary}
                    onChange={(e) => setForm({ ...form, summary: e.target.value })}
                    placeholder="Ex.: Calibração em 5 pontos conforme PTD-001"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Solicitação / Observação de Abertura</label>
                  <textarea
                    rows={2}
                    value={form.problem_description}
                    onChange={(e) => setForm({ ...form, problem_description: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  {saving ? 'Abrindo...' : 'Abrir Ordem de Serviço'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrdensServicoPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Carregando...</div>}>
      <OrdensServicoContent />
    </Suspense>
  );
}
