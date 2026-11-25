'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Plus, Search, X, Building2, Gauge, ClipboardList, FileSpreadsheet } from 'lucide-react';
import { formatBRL } from '@/lib/utils';
import { getOsStatusConfig } from '@/lib/constants';

function ClientesContent() {
  const searchParams = useSearchParams();
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<{
    customer: Record<string, unknown>;
    contacts: Array<Record<string, unknown>>;
    equipment: Array<Record<string, unknown>>;
    serviceOrders: Array<Record<string, unknown>>;
    quotes: Array<Record<string, unknown>>;
  } | null>(null);

  const [form, setForm] = useState({
    legal_name: '',
    trade_name: '',
    cnpj: '',
    ie: '',
    category: 'Serviço',
    phone: '',
    email: '',
    address: '',
    city: 'Recife',
    state: 'PE',
    contact_name: '',
    contact_department: '',
  });

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    const res = await fetch(`/api/customers?${sp.toString()}`);
    const data = await res.json();
    setCustomers(data.customers || []);
  }, [q]);

  const openDetail = useCallback(async (id: number) => {
    const res = await fetch(`/api/customers/${id}`);
    if (res.ok) setDetail(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const hl = searchParams.get('highlight');
    if (hl) openDetail(Number(hl));
  }, [searchParams, openDetail]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.legal_name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setModalOpen(false);
        setForm({ legal_name: '', trade_name: '', cnpj: '', ie: '', category: 'Serviço', phone: '', email: '', address: '', city: 'Recife', state: 'PE', contact_name: '', contact_department: '' });
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Clientes & Fornecedores</h1>
          <p className="text-sm text-slate-500">Visão 360° de equipamentos, cotações, protocolos e ordens de serviço de cada empresa.</p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Cliente
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por código, razão social, fantasia, CNPJ ou cidade..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {customers.map((c) => (
          <div
            key={String(c.id)}
            onClick={() => openDetail(Number(c.id))}
            className="bg-white rounded-xl border border-slate-200 p-4 hover:border-[#cf8415]/70 hover:shadow-sm cursor-pointer transition-all space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">#{String(c.code)}</span>
                <h3 className="text-sm font-bold text-slate-900 mt-1 truncate">{String(c.trade_name || c.legal_name)}</h3>
                <div className="text-[11px] text-slate-500 truncate">{String(c.legal_name)}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                c.status === 'ATIVO' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}>
                {String(c.status)}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 space-y-0.5">
              <div>CNPJ: {String(c.cnpj || '—')}</div>
              <div>{String(c.city || '—')}/{String(c.state || '—')} • {String(c.phone || '—')}</div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="p-1.5 rounded bg-slate-50">
                <div className="font-bold text-slate-900">{String(c.equipment_count || 0)}</div>
                <div className="text-slate-400">Equip.</div>
              </div>
              <div className="p-1.5 rounded bg-slate-50">
                <div className="font-bold text-slate-900">{String(c.os_count || 0)}</div>
                <div className="text-slate-400">O.S.</div>
              </div>
              <div className="p-1.5 rounded bg-slate-50">
                <div className="font-bold text-slate-900">{String(c.quotes_count || 0)}</div>
                <div className="text-slate-400">Cotações</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Customer 360 Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setDetail(null)}>
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-[#edb94f] flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    #{String(detail.customer.code)} — {String(detail.customer.legal_name)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    CNPJ: {String(detail.customer.cnpj || '—')} • {String(detail.customer.address || '')} — {String(detail.customer.city || '')}/{String(detail.customer.state || '')}
                  </p>
                </div>
              </div>
              <button onClick={() => setDetail(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              {/* Equipment */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-[#cf8415]" /> Equipamentos ({detail.equipment.length})
                </div>
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {detail.equipment.map((e) => (
                    <Link key={String(e.id)} href={`/equipamentos?highlight=${e.id}`} className="block p-2 rounded-lg bg-white border border-slate-200 hover:border-[#cf8415]">
                      <div className="font-semibold text-slate-900">{String(e.name)}</div>
                      <div className="text-[10px] text-slate-500">TAG: {String(e.tag || '—')} • QR: {String(e.qr_token)}</div>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Service Orders */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ClipboardList className="w-4 h-4 text-[#cf8415]" /> Ordens de Serviço ({detail.serviceOrders.length})
                </div>
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {detail.serviceOrders.map((os) => {
                    const st = getOsStatusConfig(String(os.status));
                    return (
                      <Link key={String(os.id)} href={`/ordens-servico/${os.id}`} className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200 hover:border-[#cf8415]">
                        <div>
                          <div className="font-bold text-slate-900">{String(os.number)}</div>
                          <div className="text-[10px] text-slate-500">{String(os.equipment_name || os.sector)}</div>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${st.color}`}>{st.code}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Quotes */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-[#cf8415]" /> Cotações ({detail.quotes.length})
                </div>
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {detail.quotes.map((qt) => (
                    <Link key={String(qt.id)} href={`/cotacoes/${qt.id}`} className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200 hover:border-[#cf8415]">
                      <div>
                        <div className="font-bold text-slate-900">{String(qt.number)}</div>
                        <div className="text-[10px] text-slate-500">{String(qt.status)}</div>
                      </div>
                      <span className="font-bold text-emerald-700">{formatBRL(Number(qt.total_value))}</span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal New Customer */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Cadastrar Novo Cliente</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <form onSubmit={handleCreate} className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Razão Social *</label>
                <input required value={form.legal_name} onChange={(e) => setForm({ ...form, legal_name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nome Fantasia</label>
                <input value={form.trade_name} onChange={(e) => setForm({ ...form, trade_name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">CNPJ / CPF</label>
                <input value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Telefone</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">E-mail</label>
                <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Endereço</label>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cidade</label>
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">UF</label>
                <input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Contato Principal</label>
                <input value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Departamento</label>
                <input value={form.contact_department} onChange={(e) => setForm({ ...form, contact_department: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  {saving ? 'Salvando...' : 'Salvar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClientesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Carregando...</div>}>
      <ClientesContent />
    </Suspense>
  );
}
