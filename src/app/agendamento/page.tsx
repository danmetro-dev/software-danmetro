'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { CalendarClock, Check, Plus, X, ShieldCheck } from 'lucide-react';
import { SECTORS, getOsStatusConfig } from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';

export default function AgendamentoPage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [tab, setTab] = useState<'padroes' | 'fila'>('padroes');
  const [data, setData] = useState<{
    standards: Array<Record<string, unknown>>;
    reservations: Array<Record<string, unknown>>;
    scheduledOrders: Array<Record<string, unknown>>;
  } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [newStd, setNewStd] = useState({ tag: '', name: '', sector: 'Dimensional', range_text: '', certificate_number: '', valid_until: '' });

  const load = useCallback(async () => {
    const res = await fetch(`/api/standards?month=${month}`);
    if (res.ok) setData(await res.json());
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  const [yearNum, monthNum] = month.split('-').map(Number);
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const toggleDay = async (stdId: number, day: number, alreadyReserved: boolean) => {
    const dateStr = `${month}-${String(day).padStart(2, '0')}`;
    await fetch('/api/standards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        standard_id: stdId,
        reservation_date: dateStr,
        remove: alreadyReserved,
        technician_name: 'Everton Marques',
      }),
    });
    load();
  };

  const handleCreateStandard = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch('/api/standards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create_standard', ...newStd }),
    });
    setModalOpen(false);
    setNewStd({ tag: '', name: '', sector: 'Dimensional', range_text: '', certificate_number: '', valid_until: '' });
    load();
  };

  const resMap = new Map<string, Record<string, unknown>>();
  for (const r of data?.reservations || []) {
    resMap.set(`${r.standard_id}-${r.reservation_date}`, r);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <CalendarClock className="w-6 h-6 text-[#cf8415]" />
            Agenda Técnica & Matriz de Padrões RBC
          </h1>
          <p className="text-sm text-slate-500">
            Controle de disponibilidade diária dos padrões do laboratório e fila de agendamento das O.S.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
          />
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white"
          >
            <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Padrão
          </button>
        </div>
      </div>

      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        <button
          onClick={() => setTab('padroes')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'padroes' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
        >
          Matriz de Padrões ({data?.standards.length || 0})
        </button>
        <button
          onClick={() => setTab('fila')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'fila' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
        >
          Fila de Agendamento de O.S. ({data?.scheduledOrders.length || 0})
        </button>
      </div>

      {tab === 'padroes' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 text-xs text-slate-600 flex items-center justify-between flex-wrap gap-2">
            <span>Clique em qualquer dia para <strong>reservar</strong> ou <strong>liberar</strong> um padrão (registrado na auditoria).</span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-300 inline-block" /> Livre</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-[#cf8415] inline-block" /> Reservado</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 sticky left-0 bg-slate-50 z-10 min-w-[230px]">Padrão / Certificado RBC</th>
                  {days.map((d) => (
                    <th key={d} className="px-1 py-2 text-center font-semibold text-slate-500 min-w-[28px]">{d}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.standards || []).map((std) => (
                  <tr key={String(std.id)} className="hover:bg-slate-50/50">
                    <td className="px-3 py-2.5 sticky left-0 bg-white z-10 border-r border-slate-100">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#cf8415] shrink-0" />
                        {String(std.tag)} — {String(std.name)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {String(std.sector)} • {String(std.range_text || '—')} • Cert: {String(std.certificate_number || '—')}
                      </div>
                    </td>
                    {days.map((d) => {
                      const dateStr = `${month}-${String(d).padStart(2, '0')}`;
                      const res = resMap.get(`${std.id}-${dateStr}`);
                      return (
                        <td key={d} className="p-0.5 text-center">
                          <button
                            onClick={() => toggleDay(Number(std.id), d, Boolean(res))}
                            title={res ? `Reservado: ${res.os_number || res.technician_name || 'Em uso'} (${res.notes || ''})` : `Disponível em ${dateStr}`}
                            className={`w-6 h-6 rounded flex items-center justify-center mx-auto transition-colors ${
                              res
                                ? 'bg-[#cf8415] text-white font-bold shadow-2xs'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/70'
                            }`}
                          >
                            {res ? 'R' : <Check className="w-3 h-3" />}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">O.S.</th>
                  <th className="px-4 py-3">Cliente / Equipamento</th>
                  <th className="px-4 py-3">Faixa & Critério</th>
                  <th className="px-4 py-3">Técnico</th>
                  <th className="px-4 py-3">Agendamento</th>
                  <th className="px-4 py-3">Prazo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.scheduledOrders || []).map((os) => {
                  const st = getOsStatusConfig(String(os.status));
                  return (
                    <tr key={String(os.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Link href={`/ordens-servico/${os.id}`} className="font-bold text-slate-900 hover:text-[#cf8415] hover:underline">
                          {String(os.number)}
                        </Link>
                        <span className={`ml-2 px-1.5 py-0.5 rounded border text-[10px] font-bold ${st.color}`}>{st.code}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{String(os.customer_trade_name || os.customer_name)}</div>
                        <div className="text-[11px] text-slate-500">{String(os.equipment_name || os.sector)}</div>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        <div>{os.range_min || os.range_max ? `${os.range_min ?? '—'} até ${os.range_max ?? '—'} ${os.unit ?? ''}` : '—'}</div>
                        <div className="text-slate-400">{String(os.acceptance_criteria || '')}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{String(os.technician_name || '—')}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">{formatDateBR(os.scheduled_date as string | null)}</td>
                      <td className="px-4 py-3">{formatDateBR(os.due_date as string | null)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Cadastrar Padrão de Laboratório</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <form onSubmit={handleCreateStandard} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">TAG do Padrão *</label>
                <input required value={newStd.tag} onChange={(e) => setNewStd({ ...newStd, tag: e.target.value })} placeholder="Ex.: DM-0055" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Descrição *</label>
                <input required value={newStd.name} onChange={(e) => setNewStd({ ...newStd, name: e.target.value })} placeholder="Ex.: Micrômetro Padrão" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Setor / Grandeza</label>
                <select value={newStd.sector} onChange={(e) => setNewStd({ ...newStd, sector: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Faixa</label>
                <input value={newStd.range_text} onChange={(e) => setNewStd({ ...newStd, range_text: e.target.value })} placeholder="Ex.: 0 até 25 mm" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Certificado RBC</label>
                  <input value={newStd.certificate_number} onChange={(e) => setNewStd({ ...newStd, certificate_number: e.target.value })} placeholder="RBC-2026-..." className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Validade</label>
                  <input type="date" value={newStd.valid_until} onChange={(e) => setNewStd({ ...newStd, valid_until: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Salvar Padrão</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
