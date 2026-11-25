'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { QrCode, Plus, Search, X, Printer, ExternalLink, Calendar, ShieldCheck } from 'lucide-react';
import { SECTORS, DANMETRO_COMPANY, getOsStatusConfig } from '@/lib/constants';
import { formatDateBR, getDueStatus } from '@/lib/utils';

function EquipamentosContent() {
  const searchParams = useSearchParams();
  const [equipment, setEquipment] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<Array<{ id: number; code: string; legal_name: string; trade_name: string | null }>>([]);
  const [q, setQ] = useState('');
  const [sector, setSector] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Selected equipment QR & Trace detail modal
  const [selectedDetail, setSelectedDetail] = useState<{
    equipment: Record<string, unknown>;
    qrDataUrl: string;
    traceUrl: string;
    serviceOrders: Array<Record<string, unknown>>;
  } | null>(null);

  const [form, setForm] = useState({
    customer_id: '',
    name: '',
    tag: '',
    serial_number: '',
    patrimony: '',
    model: '',
    manufacturer: '',
    location: '',
    sector: 'Dimensional',
    range_min: '',
    range_max: '',
    unit: '',
    calibration_points: '',
    acceptance_criteria: '',
    periodicity_days: '365',
    last_calibration_date: '',
    contract_name: '',
  });

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    if (sector) sp.set('sector', sector);
    const res = await fetch(`/api/equipment?${sp.toString()}`);
    const data = await res.json();
    setEquipment(data.equipment || []);
  }, [q, sector]);

  const openDetail = useCallback(async (id: number) => {
    const res = await fetch(`/api/equipment/${id}`);
    if (res.ok) setSelectedDetail(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch('/api/meta').then((r) => r.json()).then((m) => setCustomers(m.customers || []));
  }, []);

  useEffect(() => {
    const hl = searchParams.get('highlight');
    if (hl) openDetail(Number(hl));
  }, [searchParams, openDetail]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id || !form.name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/equipment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          customer_id: Number(form.customer_id),
          periodicity_days: Number(form.periodicity_days || 365),
        }),
      });
      if (res.ok) {
        const json = await res.json();
        setModalOpen(false);
        setForm({
          customer_id: '', name: '', tag: '', serial_number: '', patrimony: '', model: '',
          manufacturer: '', location: '', sector: 'Dimensional', range_min: '', range_max: '',
          unit: '', calibration_points: '', acceptance_criteria: '', periodicity_days: '365',
          last_calibration_date: '', contract_name: '',
        });
        await load();
        if (json.equipment?.id) openDetail(Number(json.equipment.id));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Equipamentos & Etiquetas QR</h1>
          <p className="text-sm text-slate-500">
            Parque metrológico completo com faixas, critérios de aceitação, validade de calibração e etiqueta QR rastreável.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Equipamento
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row gap-3 no-print">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nome, TAG, Nr. Série, Patrimônio, QR Token ou cliente..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
        <select value={sector} onChange={(e) => setSector(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
          <option value="">Todos os setores</option>
          {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {/* Equipment Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Equipamento / Faixa</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">TAG / Série / Patrimônio</th>
                <th className="px-4 py-3">Setor</th>
                <th className="px-4 py-3">Próx. Calibração</th>
                <th className="px-4 py-3">Etiqueta QR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {equipment.map((eq) => {
                const due = getDueStatus(eq.next_calibration_date as string | null);
                return (
                  <tr key={String(eq.id)} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <button onClick={() => openDetail(Number(eq.id))} className="text-left font-bold text-slate-900 hover:text-[#cf8415] hover:underline">
                        {String(eq.name)}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        {eq.range_min || eq.range_max ? `Faixa: ${eq.range_min ?? '—'} até ${eq.range_max ?? '—'} ${eq.unit ?? ''}` : 'Faixa não informada'}
                        {eq.manufacturer ? ` • ${eq.manufacturer}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {String(eq.customer_trade_name || eq.customer_name)}
                      {Boolean(eq.location) && <div className="text-[11px] text-slate-400">{String(eq.location)}</div>}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      <div><strong>TAG:</strong> {String(eq.tag || '—')}</div>
                      <div>Série: {String(eq.serial_number || '—')} • Pat: {String(eq.patrimony || '—')}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                        {String(eq.sector)}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 ${due.badgeClass}`}>
                        <Calendar className="w-3 h-3" />
                        {eq.next_calibration_date ? formatDateBR(String(eq.next_calibration_date)) : 'Não definida'}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        onClick={() => openDetail(Number(eq.id))}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#fdf8eb] hover:bg-[#faecc8] border border-[#f4d68c] text-[#8c4911] font-semibold text-[11px]"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        {String(eq.qr_token)}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Equipment Detail + Printable QR Sticker Modal */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setSelectedDetail(null)}>
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl p-5 space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-slate-100 pb-3 no-print">
              <div>
                <h3 className="text-base font-bold text-slate-900">{String(selectedDetail.equipment.name)}</h3>
                <p className="text-xs text-slate-500">{String(selectedDetail.equipment.customer_name)}</p>
              </div>
              <button onClick={() => setSelectedDetail(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {/* Printable Metrological QR Sticker */}
            <div className="border-2 border-slate-900 rounded-xl p-4 bg-white max-w-md mx-auto">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3">
                <div>
                  <div className="font-extrabold text-sm tracking-tight text-slate-900">{DANMETRO_COMPANY.tradeName}</div>
                  <div className="text-[9px] uppercase font-bold text-[#b06510] tracking-wider">Etiqueta de Calibração & Rastreio</div>
                </div>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                  {String(selectedDetail.equipment.qr_token)}
                </span>
              </div>
              <div className="flex items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={selectedDetail.qrDataUrl} alt="QR Code" className="w-28 h-28 border border-slate-200 rounded p-1 shrink-0" />
                <div className="text-[11px] space-y-1 min-w-0">
                  <div className="font-bold text-slate-900 truncate">{String(selectedDetail.equipment.name)}</div>
                  <div><strong>TAG:</strong> {String(selectedDetail.equipment.tag || '—')}</div>
                  <div><strong>Série:</strong> {String(selectedDetail.equipment.serial_number || '—')}</div>
                  <div><strong>Última Cal.:</strong> {formatDateBR(selectedDetail.equipment.last_calibration_date as string | null)}</div>
                  <div className="text-emerald-700 font-bold">
                    Validade: {formatDateBR(selectedDetail.equipment.next_calibration_date as string | null)}
                  </div>
                  <div className="text-[9px] text-slate-400 pt-1">Aponte a câmera para ver histórico e padrões RBC</div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 no-print">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5 text-[#edb94f]" />
                Imprimir Etiqueta QR
              </button>
              <Link
                href={`/rastreio/${selectedDetail.equipment.qr_token}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#fdf8eb] border border-[#f4d68c] text-[#8c4911] text-xs font-semibold hover:bg-[#faecc8]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir Portal QR Público
              </Link>
            </div>

            {/* Metrological Specs + Linked OS History */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-3 border-t border-slate-100 no-print">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="font-bold text-slate-900">Especificações Metrológicas</div>
                <div><strong>Faixa:</strong> {String(selectedDetail.equipment.range_min || '—')} até {String(selectedDetail.equipment.range_max || '—')} {String(selectedDetail.equipment.unit || '')}</div>
                <div><strong>Pontos:</strong> {String(selectedDetail.equipment.calibration_points || '—')}</div>
                <div><strong>Critério:</strong> {String(selectedDetail.equipment.acceptance_criteria || '—')}</div>
                <div><strong>Periodicidade:</strong> {String(selectedDetail.equipment.periodicity_days || 365)} dias</div>
                <div><strong>Localização:</strong> {String(selectedDetail.equipment.location || '—')}</div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#cf8415]" />
                  Histórico de O.S. ({selectedDetail.serviceOrders.length})
                </div>
                {selectedDetail.serviceOrders.length === 0 ? (
                  <p className="text-slate-400">Nenhuma O.S. registrada para este equipamento.</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {selectedDetail.serviceOrders.map((os) => {
                      const st = getOsStatusConfig(String(os.status));
                      return (
                        <Link
                          key={String(os.id)}
                          href={`/ordens-servico/${os.id}`}
                          className="flex items-center justify-between p-2 rounded bg-white border border-slate-200 hover:border-[#cf8415]"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{String(os.number)}</div>
                            <div className="text-[10px] text-slate-500">
                              {formatDateBR(String(os.opened_at))} {os.certificate_number ? `• Cert: ${os.certificate_number}` : ''}
                            </div>
                          </div>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${st.color}`}>{st.code}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Equipment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <h3 className="text-base font-bold text-slate-900">Cadastrar Equipamento com Etiqueta QR</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                <select required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  <option value="">Selecione...</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.trade_name || c.legal_name}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Descrição do Instrumento *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Balança Analítica, Paquímetro Digital..." className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">TAG</label>
                <input value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })} placeholder="Ex.: BAL-001" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Setor / Grandeza</label>
                <select value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nr. de Série</label>
                <input value={form.serial_number} onChange={(e) => setForm({ ...form, serial_number: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Patrimônio</label>
                <input value={form.patrimony} onChange={(e) => setForm({ ...form, patrimony: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fabricante</label>
                <input value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Modelo</label>
                <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="sm:col-span-2 grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Faixa De</label>
                  <input value={form.range_min} onChange={(e) => setForm({ ...form, range_min: e.target.value })} placeholder="0" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Faixa Até</label>
                  <input value={form.range_max} onChange={(e) => setForm({ ...form, range_max: e.target.value })} placeholder="300" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unidade</label>
                  <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="mm, g, °C, bar" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pontos de Calibração</label>
                <input value={form.calibration_points} onChange={(e) => setForm({ ...form, calibration_points: e.target.value })} placeholder="Ex.: 0, 50, 100, 150 mm" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Critério de Aceitação</label>
                <input value={form.acceptance_criteria} onChange={(e) => setForm({ ...form, acceptance_criteria: e.target.value })} placeholder="Ex.: ±0,05 mm" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Periodicidade (dias)</label>
                <input type="number" value={form.periodicity_days} onChange={(e) => setForm({ ...form, periodicity_days: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Última Calibração</label>
                <input type="date" value={form.last_calibration_date} onChange={(e) => setForm({ ...form, last_calibration_date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Localização no Cliente</label>
                <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Ex.: Laboratório de Controle de Qualidade" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  {saving ? 'Cadastrando...' : 'Cadastrar & Gerar QR Code'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function EquipamentosPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Carregando...</div>}>
      <EquipamentosContent />
    </Suspense>
  );
}
