'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  QrCode,
  Plus,
  Search,
  X,
  Printer,
  ExternalLink,
  Calendar,
  ShieldCheck,
  Trash2,
  Lock,
  Globe,
  Layers,
  Package,
} from 'lucide-react';
import {
  SECTORS,
  DANMETRO_COMPANY,
  DECISION_RULES,
  READING_TYPES,
  getOsStatusConfig,
  getDecisionRuleConfig,
} from '@/lib/constants';
import { formatDateBR, getDueStatus } from '@/lib/utils';
import { AttachmentPanel, type AttachmentItem } from '@/components/AttachmentPanel';

function EquipamentosContent() {
  const searchParams = useSearchParams();
  const [equipment, setEquipment] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<
    Array<{ id: number; code: string; legal_name: string; trade_name: string | null }>
  >([]);
  const [q, setQ] = useState('');
  const [sector, setSector] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [selectedDetail, setSelectedDetail] = useState<{
    equipment: Record<string, unknown>;
    ranges: Array<Record<string, unknown>>;
    accessories: Array<Record<string, unknown>>;
    attachments: AttachmentItem[];
    qrDataUrl: string;
    traceUrl: string;
    serviceOrders: Array<Record<string, unknown>>;
  } | null>(null);

  const [newRange, setNewRange] = useState({
    quantity: '',
    range_min: '',
    range_max: '',
    unit: '',
    resolution: '',
    decimal_places: '',
    division_d: '',
    verification_e: '',
    accuracy_class: '',
    calibration_points: '',
    acceptance_criteria: '',
    decision_rule: 'NAO_APLICAVEL',
  });

  const [newAccessory, setNewAccessory] = useState({
    name: '',
    serial_or_code: '',
    quantity: '1',
    condition_notes: '',
  });

  const [form, setForm] = useState({
    customer_id: '',
    interested_party: '',
    name: '',
    tag: '',
    serial_number: '',
    patrimony: '',
    model: '',
    manufacturer: '',
    reading_type: 'Digital',
    software_firmware: '',
    resolution: '',
    decimal_places: '',
    division_d: '',
    verification_e: '',
    accuracy_class: '',
    q_min: '',
    location: '',
    sector: 'Dimensional',
    range_min: '',
    range_max: '',
    unit: '',
    calibration_points: '',
    acceptance_criteria: '',
    decision_rule: 'NAO_APLICAVEL',
    calibration_interval_agreed: false,
    calibration_interval_months: '12',
    periodicity_days: '365',
    last_calibration_date: '',
    public_qr_enabled: false,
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
    fetch('/api/meta')
      .then((r) => r.json())
      .then((m) => setCustomers(m.customers || []));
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
          calibration_interval_months: form.calibration_interval_agreed
            ? Number(form.calibration_interval_months || 12)
            : null,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        setModalOpen(false);
        setForm({
          customer_id: '',
          interested_party: '',
          name: '',
          tag: '',
          serial_number: '',
          patrimony: '',
          model: '',
          manufacturer: '',
          reading_type: 'Digital',
          software_firmware: '',
          resolution: '',
          decimal_places: '',
          division_d: '',
          verification_e: '',
          accuracy_class: '',
          q_min: '',
          location: '',
          sector: 'Dimensional',
          range_min: '',
          range_max: '',
          unit: '',
          calibration_points: '',
          acceptance_criteria: '',
          decision_rule: 'NAO_APLICAVEL',
          calibration_interval_agreed: false,
          calibration_interval_months: '12',
          periodicity_days: '365',
          last_calibration_date: '',
          public_qr_enabled: false,
          contract_name: '',
        });
        await load();
        if (json.equipment?.id) openDetail(Number(json.equipment.id));
      }
    } finally {
      setSaving(false);
    }
  };

  const patchSelected = async (payload: Record<string, unknown>) => {
    if (!selectedDetail) return;
    const eqId = Number(selectedDetail.equipment.id);
    const res = await fetch(`/api/equipment/${eqId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await openDetail(eqId);
      await load();
    }
  };

  const handleAddRange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRange.quantity.trim()) return;
    await patchSelected({ action: 'add_range', ...newRange });
    setNewRange({
      quantity: '',
      range_min: '',
      range_max: '',
      unit: '',
      resolution: '',
      decimal_places: '',
      division_d: '',
      verification_e: '',
      accuracy_class: '',
      calibration_points: '',
      acceptance_criteria: '',
      decision_rule: 'NAO_APLICAVEL',
    });
  };

  const handleAddAccessory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccessory.name.trim()) return;
    await patchSelected({
      action: 'add_accessory',
      ...newAccessory,
      quantity: Number(newAccessory.quantity || 1),
    });
    setNewAccessory({ name: '', serial_or_code: '', quantity: '1', condition_notes: '' });
  };

  const selEq = selectedDetail?.equipment;
  const selIntervalAgreed = Number(selEq?.calibration_interval_agreed || 0) === 1;
  const selPublicQr = Number(selEq?.public_qr_enabled || 0) === 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Equipamentos Multifaixa & Etiquetas QR (ISO 17025)
          </h1>
          <p className="text-sm text-slate-500">
            Cadastro metrológico completo com múltiplas faixas, acessórios, regra de decisão (§7.1.3), controle de validade acordada (§7.8.4.3) e privacidade QR (§4.2.1).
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
        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Todos os setores</option>
          {SECTORS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Equipment Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Equipamento / Especificação</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">TAG / Série / Tipo</th>
                <th className="px-4 py-3">Setor & Regra §7.1.3</th>
                <th className="px-4 py-3">Validade (§7.8.4.3)</th>
                <th className="px-4 py-3">QR & Privacidade §4.2</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {equipment.map((eq) => {
                const agreed = Number(eq.calibration_interval_agreed || 0) === 1;
                const due = agreed ? getDueStatus(eq.next_calibration_date as string | null) : null;
                const rule = getDecisionRuleConfig(eq.decision_rule as string | null);
                const publicQr = Number(eq.public_qr_enabled || 0) === 1;
                return (
                  <tr key={String(eq.id)} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => openDetail(Number(eq.id))}
                        className="text-left font-bold text-slate-900 hover:text-[#cf8415] hover:underline"
                      >
                        {String(eq.name)}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        {eq.range_min || eq.range_max
                          ? `Faixa: ${eq.range_min ?? '—'} até ${eq.range_max ?? '—'} ${eq.unit ?? ''}`
                          : 'Faixa principal não informada'}
                        {eq.resolution ? ` • Res: ${eq.resolution}` : ''}
                        {Number(eq.ranges_count || 0) > 0 && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                            +{String(eq.ranges_count)} faixa(s)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {String(eq.customer_trade_name || eq.customer_name)}
                      {Boolean(eq.location) && (
                        <div className="text-[11px] text-slate-400">{String(eq.location)}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      <div>
                        <strong>TAG:</strong> {String(eq.tag || '—')}
                      </div>
                      <div>
                        Série: {String(eq.serial_number || 'N/C')} • {String(eq.reading_type || 'Digital')}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium block w-fit">
                        {String(eq.sector)}
                      </span>
                      <div className="text-[10px] text-slate-500 mt-0.5">{rule.short}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {agreed ? (
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 ${
                            due?.badgeClass || 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          {eq.next_calibration_date
                            ? formatDateBR(String(eq.next_calibration_date))
                            : 'Acordada (aguard. cal.)'}
                        </span>
                      ) : (
                        <span
                          title="ISO/IEC 17025:2017 §7.8.4.3 — Sem intervalo acordado com o cliente"
                          className="px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-slate-500 text-[10px] font-medium inline-block"
                        >
                          Sem acordo (§7.8.4.3)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => openDetail(Number(eq.id))}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#fdf8eb] hover:bg-[#faecc8] border border-[#f4d68c] text-[#8c4911] font-semibold text-[11px]"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          {String(eq.qr_token)}
                        </button>
                        <span
                          title={
                            publicQr
                              ? 'QR Público autorizado pelo cliente (§4.2.1)'
                              : 'QR Restrito — confidencialidade §4.2.1 ativa'
                          }
                          className={`p-1.5 rounded-lg border ${
                            publicQr
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-500'
                          }`}
                        >
                          {publicQr ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Equipment Detail + Printable QR Sticker + Multirange + Accessories + Attachments Modal */}
      {selectedDetail && selEq && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedDetail(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl p-5 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-3 no-print">
              <div>
                <h3 className="text-base font-bold text-slate-900">{String(selEq.name)}</h3>
                <p className="text-xs text-slate-500">
                  {String(selEq.customer_name)}
                  {Boolean(selEq.interested_party) && ` • Interessado: ${String(selEq.interested_party)}`}
                </p>
              </div>
              <button
                onClick={() => setSelectedDetail(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {/* Printable Metrological QR Sticker (Compliant with ISO 17025 §7.8.4.3!) */}
            <div className="border-2 border-slate-900 rounded-xl p-4 bg-white max-w-md mx-auto">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3">
                <div>
                  <div className="font-extrabold text-sm tracking-tight text-slate-900">
                    {DANMETRO_COMPANY.tradeName}
                  </div>
                  <div className="text-[9px] uppercase font-bold text-[#b06510] tracking-wider">
                    Etiqueta de Identificação & Calibração
                  </div>
                </div>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                  {String(selEq.qr_token)}
                </span>
              </div>
              <div className="flex items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedDetail.qrDataUrl}
                  alt="QR Code"
                  className="w-28 h-28 border border-slate-200 rounded p-1 shrink-0"
                />
                <div className="text-[11px] space-y-1 min-w-0">
                  <div className="font-bold text-slate-900 truncate">{String(selEq.name)}</div>
                  <div>
                    <strong>TAG:</strong> {String(selEq.tag || '—')}
                  </div>
                  <div>
                    <strong>Série:</strong> {String(selEq.serial_number || 'N/C')}
                  </div>
                  <div>
                    <strong>Calibração:</strong>{' '}
                    {formatDateBR(selEq.last_calibration_date as string | null)}
                  </div>
                  {selIntervalAgreed && Boolean(selEq.next_calibration_date) ? (
                    <div className="text-emerald-700 font-bold">
                      Validade*: {formatDateBR(selEq.next_calibration_date as string | null)}
                      <div className="text-[8px] font-normal text-slate-500">
                        *Intervalo acordado pelo cliente (§7.8.4.3)
                      </div>
                    </div>
                  ) : (
                    <div className="text-[9px] text-slate-500 italic">
                      Intervalo de recalibração a critério do cliente (ISO 17025 §7.8.4.3)
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 flex-wrap no-print">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5 text-[#edb94f]" />
                Imprimir Etiqueta QR
              </button>
              <Link
                href={`/rastreio/${selEq.qr_token}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#fdf8eb] border border-[#f4d68c] text-[#8c4911] text-xs font-semibold hover:bg-[#faecc8]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Visualizar Página QR
              </Link>
            </div>

            {/* ISO 17025 Controls (§7.8.4.3, §4.2.1, §7.1.3) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 text-xs no-print">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selIntervalAgreed}
                  onChange={(e) =>
                    patchSelected({
                      calibration_interval_agreed: e.target.checked,
                      calibration_interval_months: e.target.checked
                        ? Number(selEq.calibration_interval_months || 12)
                        : null,
                    })
                  }
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Validade acordada (§7.8.4.3)</div>
                  <div className="text-[11px] text-slate-600">
                    Autoriza imprimir próxima calibração na etiqueta e certificado.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selPublicQr}
                  onChange={(e) => patchSelected({ public_qr_enabled: e.target.checked })}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">QR Público autorizado (§4.2.1)</div>
                  <div className="text-[11px] text-slate-600">
                    Libera consulta externa sem login (apenas dados públicos e certificados emitidos).
                  </div>
                </div>
              </label>

              <div>
                <label className="block font-bold text-slate-900 mb-1">Regra de Decisão (§7.1.3)</label>
                <select
                  value={String(selEq.decision_rule || 'NAO_APLICAVEL')}
                  onChange={(e) => patchSelected({ decision_rule: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                >
                  {DECISION_RULES.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Metrological Specs + Linked OS History */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100 no-print">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="font-bold text-slate-900">Ficha Metrológica Principal</div>
                <div>
                  <strong>Indicação:</strong> {String(selEq.reading_type || 'Digital')} •{' '}
                  <strong>Resolução:</strong> {String(selEq.resolution || '—')} •{' '}
                  <strong>Casas:</strong> {selEq.decimal_places != null ? String(selEq.decimal_places) : '—'}
                </div>
                <div>
                  <strong>Faixa:</strong> {String(selEq.range_min || '—')} até{' '}
                  {String(selEq.range_max || '—')} {String(selEq.unit || '')}
                </div>
                <div>
                  <strong>Divisão (d):</strong> {String(selEq.division_d || '—')} •{' '}
                  <strong>Verificação (e):</strong> {String(selEq.verification_e || '—')} •{' '}
                  <strong>Classe:</strong> {String(selEq.accuracy_class || '—')} •{' '}
                  <strong>Qmin:</strong> {String(selEq.q_min || '—')}
                </div>
                <div>
                  <strong>Software / Firmware:</strong> {String(selEq.software_firmware || '—')}
                </div>
                <div>
                  <strong>Pontos:</strong> {String(selEq.calibration_points || '—')}
                </div>
                <div>
                  <strong>Critério (EMA):</strong> {String(selEq.acceptance_criteria || '—')}
                </div>
                <div>
                  <strong>Localização:</strong> {String(selEq.location || '—')}
                </div>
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
                              {formatDateBR(String(os.opened_at))}{' '}
                              {os.certificate_number ? `• Cert: ${os.certificate_number}` : ''}
                            </div>
                          </div>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${st.color}`}>
                            {st.code}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Multiple Ranges Manager (Superando o SIVS!) */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs no-print">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#cf8415]" />
                Múltiplas Faixas / Grandezas do Instrumento ({selectedDetail.ranges.length})
              </div>
              {selectedDetail.ranges.length > 0 && (
                <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-100 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-1.5">Grandeza</th>
                        <th className="px-2.5 py-1.5">Faixa / Unid.</th>
                        <th className="px-2.5 py-1.5">Res / d / e / Classe</th>
                        <th className="px-2.5 py-1.5">Pontos / EMA</th>
                        <th className="px-2.5 py-1.5">Regra</th>
                        <th className="px-2.5 py-1.5" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedDetail.ranges.map((r) => (
                        <tr key={String(r.id)}>
                          <td className="px-2.5 py-1.5 font-semibold text-slate-900">{String(r.quantity)}</td>
                          <td className="px-2.5 py-1.5">
                            {String(r.range_min || '—')} a {String(r.range_max || '—')} {String(r.unit || '')}
                          </td>
                          <td className="px-2.5 py-1.5">
                            Res: {String(r.resolution || '—')}
                            {r.division_d ? ` • d=${r.division_d}` : ''}
                            {r.verification_e ? ` • e=${r.verification_e}` : ''}
                            {r.accuracy_class ? ` • Cl.${r.accuracy_class}` : ''}
                          </td>
                          <td className="px-2.5 py-1.5">
                            <div>{String(r.calibration_points || '—')}</div>
                            {Boolean(r.acceptance_criteria) && (
                              <div className="text-slate-400">EMA: {String(r.acceptance_criteria)}</div>
                            )}
                          </td>
                          <td className="px-2.5 py-1.5">
                            {getDecisionRuleConfig(r.decision_rule as string | null).short}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => patchSelected({ action: 'delete_range', range_id: Number(r.id) })}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <form onSubmit={handleAddRange} className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1">
                <input
                  required
                  value={newRange.quantity}
                  onChange={(e) => setNewRange({ ...newRange, quantity: e.target.value })}
                  placeholder="Grandeza (ex.: Umidade)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={newRange.range_min}
                  onChange={(e) => setNewRange({ ...newRange, range_min: e.target.value })}
                  placeholder="De (ex.: 10)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={newRange.range_max}
                  onChange={(e) => setNewRange({ ...newRange, range_max: e.target.value })}
                  placeholder="Até (ex.: 90)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={newRange.unit}
                  onChange={(e) => setNewRange({ ...newRange, unit: e.target.value })}
                  placeholder="Unidade (%UR)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={newRange.resolution}
                  onChange={(e) => setNewRange({ ...newRange, resolution: e.target.value })}
                  placeholder="Resolução (0,1)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold text-[11px]"
                >
                  + Faixa
                </button>
                <input
                  value={newRange.calibration_points}
                  onChange={(e) => setNewRange({ ...newRange, calibration_points: e.target.value })}
                  placeholder="Pontos (ex.: 30%, 50%, 70%)"
                  className="col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={newRange.acceptance_criteria}
                  onChange={(e) => setNewRange({ ...newRange, acceptance_criteria: e.target.value })}
                  placeholder="EMA / Critério (ex.: ±3 %UR)"
                  className="col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={newRange.division_d}
                  onChange={(e) => setNewRange({ ...newRange, division_d: e.target.value })}
                  placeholder="d / e / Classe"
                  className="col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
              </form>
            </div>

            {/* Accessories Manager */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs no-print">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-[#cf8415]" />
                Acessórios Vinculados ({selectedDetail.accessories.length})
              </div>
              {selectedDetail.accessories.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedDetail.accessories.map((acc) => (
                    <div
                      key={String(acc.id)}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px]"
                    >
                      <span>
                        <strong>{String(acc.quantity)}x</strong> {String(acc.name)}
                        {acc.serial_or_code ? ` (${acc.serial_or_code})` : ''}
                        {acc.condition_notes ? ` — ${acc.condition_notes}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          patchSelected({ action: 'delete_accessory', accessory_id: Number(acc.id) })
                        }
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handleAddAccessory} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <input
                  required
                  value={newAccessory.name}
                  onChange={(e) => setNewAccessory({ ...newAccessory, name: e.target.value })}
                  placeholder="Acessório (ex.: Fonte 12V, Sonda Pt100, Estojo)"
                  className="sm:col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={newAccessory.serial_or_code}
                  onChange={(e) => setNewAccessory({ ...newAccessory, serial_or_code: e.target.value })}
                  placeholder="Série / TAG"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={newAccessory.condition_notes}
                  onChange={(e) => setNewAccessory({ ...newAccessory, condition_notes: e.target.value })}
                  placeholder="Estado / Obs."
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold text-[11px]"
                >
                  + Acessório
                </button>
              </form>
            </div>

            {/* Photos & Attachments */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 no-print">
              <AttachmentPanel
                entityType="EQUIPMENT"
                entityId={Number(selEq.id)}
                attachments={selectedDetail.attachments || []}
                onChanged={() => openDetail(Number(selEq.id))}
                compact
              />
            </div>
          </div>
        </div>
      )}

      {/* Add Equipment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <h3 className="text-base font-bold text-slate-900">
                Cadastrar Equipamento Metrológico (ISO/IEC 17025)
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                <select
                  required
                  value={form.customer_id}
                  onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecione...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.trade_name || c.legal_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Interessado (Certificado)
                </label>
                <input
                  value={form.interested_party}
                  onChange={(e) => setForm({ ...form, interested_party: e.target.value })}
                  placeholder="Se diferente do cliente"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Descrição do Instrumento *
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex.: Balança Analítica, Paquímetro Digital, Manômetro..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tipo de Indicação</label>
                <select
                  value={form.reading_type}
                  onChange={(e) => setForm({ ...form, reading_type: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {READING_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">TAG / Identificação</label>
                <input
                  value={form.tag}
                  onChange={(e) => setForm({ ...form, tag: e.target.value })}
                  placeholder="Ex.: BAL-001"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nr. de Série</label>
                <input
                  value={form.serial_number}
                  onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                  placeholder="Deixe vazio se N/C"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Patrimônio</label>
                <input
                  value={form.patrimony}
                  onChange={(e) => setForm({ ...form, patrimony: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fabricante</label>
                <input
                  value={form.manufacturer}
                  onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Modelo</label>
                <input
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Setor / Grandeza</label>
                <select
                  value={form.sector}
                  onChange={(e) => setForm({ ...form, sector: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Faixa De</label>
                <input
                  value={form.range_min}
                  onChange={(e) => setForm({ ...form, range_min: e.target.value })}
                  placeholder="0"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Faixa Até</label>
                <input
                  value={form.range_max}
                  onChange={(e) => setForm({ ...form, range_max: e.target.value })}
                  placeholder="300"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unidade</label>
                <input
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  placeholder="mm, g, °C, bar, kgf/cm²"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Resolução</label>
                <input
                  value={form.resolution}
                  onChange={(e) => setForm({ ...form, resolution: e.target.value })}
                  placeholder="Ex.: 0,01 mm"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Casas Decimais</label>
                <input
                  type="number"
                  min={0}
                  max={6}
                  value={form.decimal_places}
                  onChange={(e) => setForm({ ...form, decimal_places: e.target.value })}
                  placeholder="Ex.: 2"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Software / Firmware</label>
                <input
                  value={form.software_firmware}
                  onChange={(e) => setForm({ ...form, software_firmware: e.target.value })}
                  placeholder="Ex.: v2.4.1"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Divisão real (d)</label>
                <input
                  value={form.division_d}
                  onChange={(e) => setForm({ ...form, division_d: e.target.value })}
                  placeholder="Balanças: ex. 0,01 g"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Divisão verificação (e)</label>
                <input
                  value={form.verification_e}
                  onChange={(e) => setForm({ ...form, verification_e: e.target.value })}
                  placeholder="Ex.: 0,1 g"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Classe</label>
                  <input
                    value={form.accuracy_class}
                    onChange={(e) => setForm({ ...form, accuracy_class: e.target.value })}
                    placeholder="I, II, III"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Qmin</label>
                  <input
                    value={form.q_min}
                    onChange={(e) => setForm({ ...form, q_min: e.target.value })}
                    placeholder="Ex.: 0,5 g"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Pontos de Calibração</label>
                <input
                  value={form.calibration_points}
                  onChange={(e) => setForm({ ...form, calibration_points: e.target.value })}
                  placeholder="Ex.: 0, 50, 100, 150 mm"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Critério de Aceitação (EMA)</label>
                <input
                  value={form.acceptance_criteria}
                  onChange={(e) => setForm({ ...form, acceptance_criteria: e.target.value })}
                  placeholder="Ex.: ±0,05 mm"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Regra de Decisão ISO 17025 (§7.1.3)
                </label>
                <select
                  value={form.decision_rule}
                  onChange={(e) => setForm({ ...form, decision_rule: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {DECISION_RULES.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Última Calibração</label>
                <input
                  type="date"
                  value={form.last_calibration_date}
                  onChange={(e) => setForm({ ...form, last_calibration_date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-3 p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-2">
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.calibration_interval_agreed}
                    onChange={(e) =>
                      setForm({ ...form, calibration_interval_agreed: e.target.checked })
                    }
                  />
                  Cliente acordou formalmente recomendação de intervalo de calibração (§7.8.4.3)
                </label>
                {form.calibration_interval_agreed && (
                  <div className="flex items-center gap-2 pl-6">
                    <span className="text-slate-600">Intervalo acordado (meses):</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={form.calibration_interval_months}
                      onChange={(e) =>
                        setForm({ ...form, calibration_interval_months: e.target.value })
                      }
                      className="w-20 px-2.5 py-1 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                )}
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.public_qr_enabled}
                    onChange={(e) => setForm({ ...form, public_qr_enabled: e.target.checked })}
                  />
                  Cliente autorizou divulgação pública de dados básicos na etiqueta QR (§4.2.1)
                </label>
              </div>

              <div className="sm:col-span-3">
                <label className="block font-semibold text-slate-700 mb-1">Localização no Cliente</label>
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="Ex.: Laboratório de Controle de Qualidade"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-3 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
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
