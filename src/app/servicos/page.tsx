'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, Plus, X } from 'lucide-react';
import { SECTORS, SERVICE_TYPES } from '@/lib/constants';
import { formatBRL } from '@/lib/utils';

export default function ServicosPage() {
  const [catalog, setCatalog] = useState<Array<Record<string, unknown>>>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    code: '',
    name: '',
    sector: 'Massa',
    procedure_code: '',
    default_type: 'Calibração rastreável',
    base_price: '',
    estimated_minutes: '45',
    description: '',
  });

  const load = useCallback(async () => {
    const res = await fetch('/api/catalog');
    const data = await res.json();
    setCatalog(data.catalog || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code.trim() || !form.name.trim()) return;
    await fetch('/api/catalog', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, base_price: Number(form.base_price || 0), estimated_minutes: Number(form.estimated_minutes || 45) }),
    });
    setModalOpen(false);
    setForm({ code: '', name: '', sector: 'Massa', procedure_code: '', default_type: 'Calibração rastreável', base_price: '', estimated_minutes: '45', description: '' });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-[#cf8415]" />
            Tabela de Serviços Metrológicos
          </h1>
          <p className="text-sm text-slate-500">
            Serviços padronizados com código, procedimento técnico (PTD) e valor base para agilizar cotações e O.S.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Serviço
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
            <tr>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Serviço / Escopo</th>
              <th className="px-4 py-3">Setor</th>
              <th className="px-4 py-3">Procedimento</th>
              <th className="px-4 py-3">Tipo Padrão</th>
              <th className="px-4 py-3 text-right">Valor Base</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {catalog.map((s) => (
              <tr key={String(s.id)} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-mono font-bold text-slate-900">{String(s.code)}</td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{String(s.name)}</div>
                  {Boolean(s.description) && <div className="text-[11px] text-slate-500">{String(s.description)}</div>}
                </td>
                <td className="px-4 py-3">{String(s.sector)}</td>
                <td className="px-4 py-3 font-mono text-[#b06510] font-semibold">{String(s.procedure_code || '—')}</td>
                <td className="px-4 py-3">{String(s.default_type)}</td>
                <td className="px-4 py-3 text-right font-bold text-slate-900">{formatBRL(Number(s.base_price))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Adicionar Serviço ao Catálogo</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Código *</label>
                  <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Ex.: SRV-TEMP-01" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Procedimento (PTD)</label>
                  <input value={form.procedure_code} onChange={(e) => setForm({ ...form, procedure_code: e.target.value })} placeholder="Ex.: PTD-030" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nome do Serviço *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Setor</label>
                  <select value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo Padrão</label>
                  <select value={form.default_type} onChange={(e) => setForm({ ...form, default_type: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Valor Base (R$)</label>
                  <input type="number" step="0.01" value={form.base_price} onChange={(e) => setForm({ ...form, base_price: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tempo Estimado (min)</label>
                  <input type="number" value={form.estimated_minutes} onChange={(e) => setForm({ ...form, estimated_minutes: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Escopo / Detalhes</label>
                <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Salvar Serviço</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
