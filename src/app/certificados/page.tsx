'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  Award,
  Plus,
  Search,
  X,
  ShieldCheck,
  Hash,
  Sparkles,
  AlertTriangle,
  Lock,
  FilePenLine,
  CheckCircle2,
} from 'lucide-react';
import {
  CERTIFICATE_STATUSES,
  DOCUMENT_NUMBERING_OVERVIEW,
  DANMETRO_REAL_TEMPLATES,
  DECISION_RULES,
} from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';

export default function CertificadosPage() {
  const [certs, setCerts] = useState<Array<Record<string, unknown>>>([]);
  const [sequences, setSequences] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Modal de Emenda (§7.8.8)
  const [amendTarget, setAmendTarget] = useState<Record<string, unknown> | null>(null);
  const [amendReason, setAmendReason] = useState('');

  const [form, setForm] = useState({
    service_order_id: '',
    template_code: 'DM-GERAL',
    ambient_temp: '',
    ambient_humidity: '',
    ambient_pressure: '',
    decision_rule: 'NAO_APLICAVEL',
    calibration_interval_agreed: false,
    calibration_interval_months: '12',
    notes: '',
  });

  const showFeedback = (type: 'error' | 'success', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 6000);
  };

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    const res = await fetch(`/api/certificates?${sp.toString()}`);
    const data = await res.json();
    setCerts(data.certificates || []);
    setSequences(data.sequences || []);
  }, [q]);

  useEffect(() => {
    load();
    fetch('/api/service-orders')
      .then((r) => r.json())
      .then((d) => setOrders(d.orders || []));
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.service_order_id) return;
    const res = await fetch('/api/certificates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        service_order_id: Number(form.service_order_id),
        calibration_interval_months: form.calibration_interval_agreed
          ? Number(form.calibration_interval_months || 12)
          : null,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showFeedback('error', json.error || 'Erro ao iniciar certificado.');
      return;
    }
    setModalOpen(false);
    setForm({
      service_order_id: '',
      template_code: 'DM-GERAL',
      ambient_temp: '',
      ambient_humidity: '',
      ambient_pressure: '',
      decision_rule: 'NAO_APLICAVEL',
      calibration_interval_agreed: false,
      calibration_interval_months: '12',
      notes: '',
    });
    showFeedback('success', `Certificado ${json.certificate?.number || ''} iniciado em conformidade ISO 17025.`);
    load();
  };

  const handleStatusChange = async (id: number, status: string) => {
    const res = await fetch('/api/certificates', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showFeedback('error', json.error || 'Alteração bloqueada pela regra ISO 17025.');
      return;
    }
    showFeedback('success', 'Status do certificado atualizado com trilha de auditoria.');
    load();
  };

  const handleAmendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendTarget || !amendReason.trim()) return;
    const res = await fetch('/api/certificates', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: Number(amendTarget.id),
        action: 'amend',
        amendment_reason: amendReason.trim(),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showFeedback('error', json.error || 'Não foi possível abrir emenda.');
      return;
    }
    setAmendTarget(null);
    setAmendReason('');
    showFeedback(
      'success',
      `Emenda (§7.8.8) aberta! Snapshot original preservado e revisão avançada para Rev. ${json.certificate?.revision}.`
    );
    load();
  };

  const getSt = (code: string) =>
    CERTIFICATE_STATUSES.find((s) => s.code === code) || CERTIFICATE_STATUSES[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Award className="w-6 h-6 text-[#cf8415]" />
              Certificados de Calibração (ISO/IEC 17025 §7.8)
            </h1>
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">
              CERT-AA-NNNNN
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Segregação de signatário (§6.2.6 / §7.8.1.1), validade somente sob acordo (§7.8.4.3), congelamento SHA-256 pós-emissão e Emendas rastreáveis (§7.8.8).
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Iniciar Certificado (via O.S.)
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          {feedback.text}
        </div>
      )}

      {/* Banner: Aligned with Danmetro Real Templates */}
      <div className="p-4 rounded-xl bg-[#fdf8eb] border border-[#f4d68c] flex items-start gap-3 text-xs text-[#733b15]">
        <Sparkles className="w-5 h-5 text-[#cf8415] shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-[#603217]">
            Blindagem ISO/IEC 17025:2017 ativa & Modelos reais Danmetro catalogados
          </div>
          <p className="mt-0.5 leading-relaxed">
            Modelos oficiais Danmetro (<strong>DM-GERAL</strong>, <strong>CCD92 Balança</strong>, <strong>DM-FORCA Força</strong>, <strong>CCD04/05/08/12/27/60</strong> e fichas <strong>FCA</strong>) já disponíveis. A emissão exige segregação entre Executante e Signatário Autorizado (§6.2.6), gera hash SHA-256 e bloqueia alterações diretas exigindo Emenda formal (§7.8.8).
          </p>
        </div>
      </div>

      {/* Unified Numbering Registry Overview */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
          <Hash className="w-4 h-4 text-[#cf8415]" />
          Controle Central de Numeração Documental
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
          {DOCUMENT_NUMBERING_OVERVIEW.map((doc) => {
            const seq = sequences.find((s) => s.doc_type === doc.type);
            const last = seq
              ? `${seq.prefix}-${seq.year_yy}-${String(seq.last_number).padStart(
                  Number(seq.pad_length || 4),
                  '0'
                )}`
              : doc.example;
            return (
              <div key={doc.type} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold text-[#b06510] uppercase">{doc.type}</div>
                <div className="font-semibold text-slate-800 truncate">{doc.name}</div>
                <div className="font-mono text-[11px] text-slate-500 mt-1">
                  Último: <strong className="text-slate-900">{last}</strong>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Search */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por número do certificado, O.S., cliente ou TAG..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
      </div>

      {/* Certificates Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Nº Certificado</th>
                <th className="px-4 py-3">O.S. Origem</th>
                <th className="px-4 py-3">Cliente / Equipamento</th>
                <th className="px-4 py-3">Executor / Signatário</th>
                <th className="px-4 py-3">Padrões RBC</th>
                <th className="px-4 py-3">Calibração / Validade (§7.8.4.3)</th>
                <th className="px-4 py-3">Etapa / Emenda (§7.8.8)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {certs.map((cc) => {
                const st = getSt(String(cc.status));
                const isLocked = cc.status === 'EMITIDO' || cc.status === 'ENVIADO';
                const intervalAgreed = Number(cc.calibration_interval_agreed || 0) === 1;
                let stds: Array<{ tag: string }> = [];
                try {
                  stds = JSON.parse(String(cc.standards_json || '[]'));
                } catch {
                  stds = [];
                }
                return (
                  <tr key={String(cc.id)} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        {isLocked && (
                          <span title="Congelado pós-emissão (§7.5.2 / §7.8.8)">
                            <Lock className="w-3 h-3 text-blue-600" />
                          </span>
                        )}
                        <Link
                          href={`/certificados/${cc.id}`}
                          className="text-slate-900 hover:text-[#cf8415] hover:underline"
                        >
                          {String(cc.number)}
                        </Link>
                        {Number(cc.revision || 0) > 0 && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 text-[10px]">
                            Rev.{String(cc.revision)}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-sans text-slate-400">
                        Modelo: {String(cc.template_code || 'DM-GERAL')}
                        {Number(cc.revisions_count || 0) > 0 && ` • ${cc.revisions_count} snapshot(s)`}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {cc.service_order_id ? (
                        <Link
                          href={`/ordens-servico/${cc.service_order_id}`}
                          className="font-bold text-[#b06510] hover:underline"
                        >
                          {String(cc.os_number)}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {String(cc.customer_trade_name || cc.customer_name)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {String(cc.equipment_name || '—')}{' '}
                        {cc.equipment_tag ? `• TAG: ${cc.equipment_tag}` : ''}
                      </div>
                      {Boolean(cc.certificate_disclaimer) && (
                        <div className="text-[10px] text-amber-800 mt-0.5 line-clamp-1">
                          ⚠ Ressalva §7.4.3 aplicada
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      <div>Exec.: {String(cc.executor_name || '—')}</div>
                      <div className="text-slate-400">
                        Verif.: {String(cc.verifier_name || cc.emitted_by || 'Pendente')}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {stds.length > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[11px] font-semibold">
                          <ShieldCheck className="w-3 h-3" />
                          {stds.map((s) => s.tag).join(', ')}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      <div>Cal.: {formatDateBR(cc.calibration_date as string | null)}</div>
                      {intervalAgreed && Boolean(cc.valid_until) ? (
                        <div className="text-emerald-700 font-semibold">
                          Val.*: {formatDateBR(String(cc.valid_until))}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400">Sem acordo (§7.8.4.3)</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <select
                          value={String(cc.status)}
                          onChange={(e) => handleStatusChange(Number(cc.id), e.target.value)}
                          className={`px-2 py-1 rounded-full border text-[11px] font-bold ${st.color}`}
                        >
                          {CERTIFICATE_STATUSES.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        {isLocked && (
                          <button
                            type="button"
                            onClick={() => setAmendTarget(cc)}
                            title="Abrir Emenda / Nova Revisão (§7.8.8)"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100 text-[10px] font-semibold"
                          >
                            <FilePenLine className="w-3 h-3" />
                            Emenda
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Emenda §7.8.8 */}
      {amendTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAmendTarget(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Emenda de Certificado (§7.8.8) — {String(amendTarget.number)}
              </h3>
              <button onClick={() => setAmendTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <p className="text-slate-600">
              Ao confirmar, o registro original será preservado integralmente no histórico imutável (§7.5.2), a revisão será incrementada e constará automaticamente a declaração{' '}
              <strong>&ldquo;Este certificado cancela e substitui o {String(amendTarget.number)}&rdquo;</strong>.
            </p>
            <form onSubmit={handleAmendSubmit} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Motivo da Emenda / O que mudou (§7.8.8.1) *
                </label>
                <textarea
                  required
                  rows={3}
                  value={amendReason}
                  onChange={(e) => setAmendReason(e.target.value)}
                  placeholder="Ex.: Correção da razão social do interessado / atualização do número de série conforme solicitação do cliente..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAmendTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold"
                >
                  Confirmar Nova Revisão
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Start Certificate from O.S. */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Iniciar Certificado de Calibração (CERT)</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3 text-xs">
              <p className="text-slate-500">
                Herda automaticamente cliente, instrumento, padrões RBC, regra de decisão e eventual ressalva (§7.4.3) da O.S. selecionada.
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ordem de Serviço *</label>
                <select
                  required
                  value={form.service_order_id}
                  onChange={(e) => setForm({ ...form, service_order_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecione a O.S....</option>
                  {orders.map((os) => (
                    <option key={String(os.id)} value={String(os.id)}>
                      {String(os.number)} — {String(os.customer_trade_name || os.customer_name)} (
                      {String(os.equipment_name || os.sector)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Modelo Oficial Danmetro
                </label>
                <select
                  value={form.template_code}
                  onChange={(e) => setForm({ ...form, template_code: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {DANMETRO_REAL_TEMPLATES.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Temperatura (°C)</label>
                  <input
                    value={form.ambient_temp}
                    onChange={(e) => setForm({ ...form, ambient_temp: e.target.value })}
                    placeholder="Ex.: 22,4 ± 0,2"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Umidade (%UR)</label>
                  <input
                    value={form.ambient_humidity}
                    onChange={(e) => setForm({ ...form, ambient_humidity: e.target.value })}
                    placeholder="Ex.: 52 ± 3"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pressão (hPa)</label>
                  <input
                    value={form.ambient_pressure}
                    onChange={(e) => setForm({ ...form, ambient_pressure: e.target.value })}
                    placeholder="Ex.: 1013"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Regra de Decisão (§7.1.3)</label>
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
              <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200 space-y-1.5">
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.calibration_interval_agreed}
                    onChange={(e) =>
                      setForm({ ...form, calibration_interval_agreed: e.target.checked })
                    }
                  />
                  Incluir validade/intervalo acordado pelo cliente (§7.8.4.3)
                </label>
                {form.calibration_interval_agreed && (
                  <div className="flex items-center gap-2 pl-6">
                    <span>Meses:</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={form.calibration_interval_months}
                      onChange={(e) =>
                        setForm({ ...form, calibration_interval_months: e.target.value })
                      }
                      className="w-20 px-2 py-1 border border-slate-200 rounded bg-white"
                    />
                  </div>
                )}
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações Técnicas</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Gerar Certificado CERT
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
