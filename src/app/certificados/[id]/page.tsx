'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Printer,
  ShieldCheck,
  Calculator,
  Lock,
  CheckCircle2,
  AlertTriangle,
  FilePenLine,
  Save,
  History,
  X,
} from 'lucide-react';
import {
  DANMETRO_COMPANY,
  CERTIFICATE_STATUSES,
  getDecisionRuleConfig,
} from '@/lib/constants';
import { formatDateBR, formatDateTimeBR } from '@/lib/utils';
import { formatPtNum } from '@/lib/gum';

export default function CertificadoDetailPage() {
  const params = useParams();
  const id = String(params.id);

  const [data, setData] = useState<{
    certificate: Record<string, unknown>;
    revisions: Array<Record<string, unknown>>;
    equipmentRanges: Array<Record<string, unknown>>;
    qrDataUrl: string | null;
    traceUrl: string | null;
    authorizedSignatories?: Array<Record<string, unknown>>;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const [amendModal, setAmendModal] = useState(false);
  const [amendReason, setAmendReason] = useState('');

  const [editForm, setEditForm] = useState({
    interested_party: '',
    procedure_text: '',
    signatory_name: 'Admin Danmetro',
    signatory_role: 'Responsável Técnico',
    signatory_registry: 'Signatário Autorizado',
    conformity_statement: '',
    opinions_interpretations: '',
    client_supplied_data_note: '',
    outsourced_results_note: '',
    certificate_disclaimer: '',
    notes: '',
  });

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 6000);
  };

  const load = useCallback(async () => {
    const res = await fetch(`/api/certificates/${id}`);
    if (!res.ok) return;
    const json = await res.json();
    setData(json);
    const c = json.certificate;
    setEditForm({
      interested_party: String(c.interested_party || c.customer_name || ''),
      procedure_text: String(c.procedure_text || 'Calibração realizada conforme procedimento interno PTD vigente.'),
      signatory_name: String(c.signatory_name || 'Admin Danmetro'),
      signatory_role: String(c.signatory_role || 'Responsável Técnico'),
      signatory_registry: String(c.signatory_registry || 'Signatário Autorizado'),
      conformity_statement: String(c.conformity_statement || ''),
      opinions_interpretations: String(c.opinions_interpretations || ''),
      client_supplied_data_note: String(c.client_supplied_data_note || ''),
      outsourced_results_note: String(c.outsourced_results_note || ''),
      certificate_disclaimer: String(c.certificate_disclaimer || ''),
      notes: String(c.notes || ''),
    });
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/certificates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', json.error || 'Erro ao salvar complementos.');
        return;
      }
      await load();
      showFeedback('success', 'Complementos do certificado (§7.8) atualizados!');
    } finally {
      setSaving(false);
    }
  };

  const handleEmit = async () => {
    const res = await fetch('/api/certificates', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: Number(id), status: 'EMITIDO' }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showFeedback('error', json.error || 'Emissão bloqueada pelas regras ISO 17025.');
      return;
    }
    await load();
    showFeedback(
      'success',
      'Certificado EMITIDO e congelado com hash SHA-256 em conformidade ISO/IEC 17025 (§6.2.6 / §7.8)!'
    );
  };

  const handleMarkSent = async () => {
    const res = await fetch('/api/certificates', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: Number(id), status: 'ENVIADO' }),
    });
    if (res.ok) {
      await load();
      showFeedback('success', 'Certificado marcado como ENVIADO AO CLIENTE.');
    }
  };

  const handleAmend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendReason.trim()) return;
    const res = await fetch('/api/certificates', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: Number(id),
        action: 'amend',
        amendment_reason: amendReason.trim(),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showFeedback('error', json.error || 'Não foi possível abrir emenda.');
      return;
    }
    setAmendModal(false);
    setAmendReason('');
    await load();
    showFeedback(
      'success',
      `Emenda (§7.8.8) aberta! Snapshot original salvo e revisão avançada para Rev. ${json.certificate?.revision}.`
    );
  };

  const handlePrintPdf = async () => {
    if (data?.certificate) {
      await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'CERTIFICATE',
          entityId: Number(data.certificate.id),
          entityCode: String(data.certificate.number),
          action: 'PDF_EXPORTED',
          summary: `PDF Oficial do Certificado ${data.certificate.number}${
            Number(data.certificate.revision || 0) > 0 ? ` Rev. ${data.certificate.revision}` : ''
          } gerado/impresso.`,
        }),
      });
    }
    window.print();
  };

  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Carregando Certificado de Calibração...</div>;
  }

  const { certificate: cc, revisions, qrDataUrl, authorizedSignatories = [] } = data;
  const stCfg = CERTIFICATE_STATUSES.find((s) => s.code === cc.status) || CERTIFICATE_STATUSES[0];
  const isLocked = cc.status === 'EMITIDO' || cc.status === 'ENVIADO';
  const intervalAgreed = Number(cc.calibration_interval_agreed || 0) === 1;
  const adjustmentPerformed = Number(cc.adjustment_performed || 0) === 1;
  const ruleCfg = getDecisionRuleConfig(cc.decision_rule as string | null);

  let standards: Array<Record<string, unknown>> = [];
  let points: Array<Record<string, unknown>> = [];
  let extraResults: Record<string, unknown> = {};
  try {
    standards = JSON.parse(String(cc.standards_json || '[]'));
  } catch {
    standards = [];
  }
  try {
    points = JSON.parse(String(cc.measurements_json || '[]'));
  } catch {
    points = [];
  }
  try {
    extraResults = JSON.parse(String(cc.extra_results_json || '{}'));
  } catch {
    extraResults = {};
  }

  const balanceExtra = extraResults.balance as Record<string, unknown> | undefined;
  const pressureExtra = extraResults.pressure as Record<string, unknown> | undefined;
  const hasConformityColumn = Boolean(
    cc.decision_rule && cc.decision_rule !== 'NAO_APLICAVEL' && points.some((p) => p.ema != null)
  );

  return (
    <div className="space-y-5">
      {/* Screen-only Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link
            href="/certificados"
            className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4 text-slate-600" />
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900 font-mono">
                {String(cc.number)}
                {Number(cc.revision || 0) > 0 ? ` Rev.: ${cc.revision}` : ''}
              </h1>
              <span className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${stCfg.color}`}>
                {stCfg.label}
              </span>
              {isLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-semibold">
                  <Lock className="w-3 h-3" /> Congelado SHA-256
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {String(cc.customer_trade_name || cc.customer_name)} • Modelo {String(cc.template_code || 'DM-GERAL')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {Boolean(cc.service_order_id) && (
            <Link
              href={`/ordens-servico/${cc.service_order_id}/coleta`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800"
            >
              <Calculator className="w-3.5 h-3.5 text-[#cf8415]" />
              Folha de Coleta (§7.5)
            </Link>
          )}
          {!isLocked && (
            <button
              type="button"
              onClick={handleEmit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Conferir & Emitir (§6.2.6)
            </button>
          )}
          {cc.status === 'EMITIDO' && (
            <button
              type="button"
              onClick={handleMarkSent}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white"
            >
              Marcar como Enviado
            </button>
          )}
          {isLocked && (
            <button
              type="button"
              onClick={() => setAmendModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white"
            >
              <FilePenLine className="w-3.5 h-3.5" />
              Abrir Emenda (§7.8.8)
            </button>
          )}
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Printer className="w-3.5 h-3.5 text-[#edb94f]" />
            Gerar PDF Oficial / Imprimir
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 no-print ${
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

      {/* =====================================================================
          OFFICIAL DANMETRO CALIBRATION CERTIFICATE (ISO/IEC 17025:2017 §7.8)
          Modelos técnicos DM-GERAL / CCD92 / DM-FORCA / CCD / FCA
         ===================================================================== */}
      <div className="bg-white rounded-xl border border-slate-300 p-6 sm:p-8 shadow-sm max-w-[920px] mx-auto text-slate-900 text-[11px] leading-snug space-y-4 print:border-0 print:shadow-none print:p-0">
        {/* Top Brand + Title Bar */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-lg bg-slate-900 flex items-center justify-center relative overflow-hidden">
                <div className="absolute inset-x-0 bottom-0 h-1.5 bg-[#cf8415]" />
                <span className="text-white font-black text-base tracking-tight">DM</span>
              </div>
              <div>
                <div className="text-2xl font-black tracking-tight text-slate-900 leading-none">
                  {DANMETRO_COMPANY.tradeName}
                </div>
                <div className="text-[10px] font-bold text-[#b06510] uppercase tracking-wider mt-0.5">
                  {DANMETRO_COMPANY.tagline}
                </div>
              </div>
            </div>
          </div>
          {qrDataUrl && (
            <div className="flex items-center gap-2">
              <div className="text-right text-[9px] text-slate-500">
                <div className="font-bold text-slate-700">Autenticidade QR</div>
                <div className="font-mono">{String(cc.equipment_qr)}</div>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="QR Autenticidade" className="w-14 h-14 border border-slate-200 p-0.5" />
            </div>
          )}
        </div>

        {/* Certificate Banner */}
        <div className="bg-slate-700 text-white text-center py-1.5 px-4 font-extrabold text-sm tracking-wide uppercase">
          CERTIFICADO DE CALIBRAÇÃO Nº {String(cc.number)}
          {Number(cc.revision || 0) > 0 ? ` — Rev.: ${cc.revision}` : ''}
        </div>

        {/* Client & Dates Header */}
        <div className="grid grid-cols-12 gap-2 border border-slate-300 p-2.5">
          <div className="col-span-8 space-y-1">
            <div>
              <span className="text-slate-500">Cliente:</span>{' '}
              <strong className="uppercase">{String(cc.customer_name)}</strong>
            </div>
            <div>
              <span className="text-slate-500">Interessado:</span>{' '}
              <strong className="uppercase">{String(cc.interested_party || cc.customer_name)}</strong>
            </div>
            <div>
              <span className="text-slate-500">Endereço:</span>{' '}
              <strong className="uppercase">
                {[cc.customer_address, cc.customer_city, cc.customer_state].filter(Boolean).join(', ') || '—'}
              </strong>
            </div>
          </div>
          <div className="col-span-4 text-right space-y-1">
            <div>
              <span className="text-slate-500">{cc.quote_number ? 'Cotação:' : 'O.S.:'}</span>{' '}
              <strong>{String(cc.quote_number || cc.os_number || '—')}</strong>
            </div>
            <div>
              <span className="text-slate-500">Data emissão:</span>{' '}
              <strong>
                {formatDateBR(
                  cc.emitted_at ? String(cc.emitted_at).slice(0, 10) : new Date().toISOString().slice(0, 10)
                )}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Data calibração:</span>{' '}
              <strong>{formatDateBR(cc.calibration_date as string | null)}</strong>
            </div>
          </div>
        </div>

        {/* Equipment Info */}
        <div className="border border-slate-300">
          <div className="bg-slate-100 border-b border-slate-300 px-2.5 py-1 font-bold uppercase text-[10px] tracking-wider">
            INFORMAÇÕES DO EQUIPAMENTO
          </div>
          <div className="p-2.5 grid grid-cols-2 gap-x-6 gap-y-1">
            <div>
              <span className="text-slate-500">Descrição:</span>{' '}
              <strong className="uppercase">{String(cc.equipment_name || cc.sector)}</strong>
            </div>
            <div>
              <span className="text-slate-500">Identificação:</span>{' '}
              <strong className="uppercase">{String(cc.equipment_tag || 'NÃO CONSTA')}</strong>
            </div>
            <div>
              <span className="text-slate-500">Fabricante:</span>{' '}
              <strong className="uppercase">{String(cc.equipment_manufacturer || 'NÃO CONSTA')}</strong>
            </div>
            <div>
              <span className="text-slate-500">Faixa Nominal / Capacidade:</span>{' '}
              <strong>
                {cc.equipment_range_min || cc.equipment_range_max
                  ? `${cc.equipment_range_min ?? '0'} a ${cc.equipment_range_max ?? '—'} ${cc.equipment_unit ?? ''}`
                  : '—'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Modelo:</span>{' '}
              <strong className="uppercase">{String(cc.equipment_model || 'NÃO CONSTA')}</strong>
            </div>
            <div>
              <span className="text-slate-500">Resolução:</span>{' '}
              <strong>
                {String(cc.equipment_resolution || '—')}
                {cc.equipment_division_d ? ` (d=${cc.equipment_division_d})` : ''}
                {cc.equipment_verification_e ? ` • e=${cc.equipment_verification_e}` : ''}
                {cc.equipment_accuracy_class ? ` • Classe ${cc.equipment_accuracy_class}` : ''}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Nº de série:</span>{' '}
              <strong className="uppercase">{String(cc.equipment_serial || 'NÃO CONSTA')}</strong>
            </div>
            <div>
              <span className="text-slate-500">Local da calibração:</span>{' '}
              <strong className="uppercase">{String(cc.location || 'LABORATÓRIO DANMETRO')}</strong>
            </div>
          </div>
        </div>

        {/* Ambient Conditions (§6.3) */}
        <div className="border border-slate-300">
          <div className="bg-slate-100 border-b border-slate-300 px-2.5 py-1 font-bold uppercase text-[10px] tracking-wider">
            CONDIÇÕES AMBIENTAIS
          </div>
          <div className="p-2 grid grid-cols-3 gap-2 text-center">
            <div>
              <span className="text-slate-500">Temperatura (°C):</span>{' '}
              <strong>{String(cc.ambient_temp || '—')}</strong>
            </div>
            <div>
              <span className="text-slate-500">Umidade (%):</span>{' '}
              <strong>{String(cc.ambient_humidity || '—')}</strong>
            </div>
            <div>
              <span className="text-slate-500">Pressão (hPa):</span>{' '}
              <strong>{String(cc.ambient_pressure || '—')}</strong>
            </div>
          </div>
        </div>

        {/* Reference Standards (§6.5 / Anexo A) */}
        <div className="border border-slate-300">
          <div className="bg-slate-100 border-b border-slate-300 px-2.5 py-1 font-bold uppercase text-[10px] tracking-wider">
            PADRÃO(ÕES) UTILIZADO(S) — RASTREABILIDADE METROLÓGICA AO SI
          </div>
          <table className="w-full text-left border-collapse text-[10.5px]">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-600 uppercase text-[9.5px]">
                <th className="px-2.5 py-1">Descrição</th>
                <th className="px-2 py-1 text-center">Identificação</th>
                <th className="px-2 py-1 text-center">Órgão Calibrador</th>
                <th className="px-2 py-1 text-center">Nº Certificado</th>
                <th className="px-2 py-1 text-center">Validade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {standards.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-2.5 py-2 text-center text-slate-400">
                    Nenhum padrão vinculado.
                  </td>
                </tr>
              ) : (
                standards.map((s, idx) => (
                  <tr key={idx}>
                    <td className="px-2.5 py-1">{String(s.name || '—')}</td>
                    <td className="px-2 py-1 text-center font-mono font-bold">{String(s.tag || '—')}</td>
                    <td className="px-2 py-1 text-center">{String(s.calibrating_lab || 'RBC / INMETRO')}</td>
                    <td className="px-2 py-1 text-center font-mono">{String(s.certificate_number || '—')}</td>
                    <td className="px-2 py-1 text-center">{formatDateBR(s.valid_until as string | null)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <div className="px-2.5 py-1 bg-slate-50/60 border-t border-slate-200 text-[9.5px] text-slate-600">
            Os padrões utilizados possuem rastreabilidade metrológica ao Sistema Internacional de Unidades (SI) por meio de laboratórios acreditados pela Cgcre/Inmetro (RBC) ou institutos nacionais de metrologia signatários do CIPM MRA (ISO/IEC 17025 Anexo A).
          </div>
        </div>

        {/* Method (§7.2) */}
        <div className="border border-slate-300">
          <div className="bg-slate-100 border-b border-slate-300 px-2.5 py-1 font-bold uppercase text-[10px] tracking-wider">
            MÉTODO DE CALIBRAÇÃO
          </div>
          <div className="p-2.5">
            {String(cc.procedure_text || 'Calibração realizada conforme procedimento interno PTD vigente da Danmetro.')}
          </div>
        </div>

        {/* Mandatory ISO 17025 Observations */}
        <div className="border border-slate-300">
          <div className="bg-slate-100 border-b border-slate-300 px-2.5 py-1 font-bold uppercase text-[10px] tracking-wider">
            OBSERVAÇÕES
          </div>
          <ul className="p-2.5 space-y-1 list-disc pl-6 text-[10.5px]">
            <li>Os resultados apresentados referem-se exclusivamente ao equipamento calibrado;</li>
            <li>
              {adjustmentPerformed
                ? 'O instrumento passou por ajuste durante a calibração; os resultados antes e após o ajuste constam na tabela abaixo (§7.8.4.1 d);'
                : 'O ajuste não faz parte do escopo da calibração;'}
            </li>
            <li>
              Este certificado atende aos requisitos da ABNT NBR ISO/IEC 17025:2017 e somente pode ser reproduzido na íntegra. Reprodução de partes requer aprovação escrita deste laboratório;
            </li>
            <li>
              SMC – Sistema de medição a calibrar; SMP – Sistema de medição padrão; VN – valor nominal; U – incerteza expandida; * k – fator de abrangência adimensional;
            </li>
            <li>
              A incerteza expandida de medição é obtida pela multiplicação da incerteza padrão combinada pelo fator de abrangência k, determinado com base na distribuição t de Student e nos graus de liberdade efetivos (νeff), para uma probabilidade de abrangência de aproximadamente 95,45%. A incerteza de medição foi avaliada conforme o ISO GUM;
            </li>
            {intervalAgreed && Boolean(cc.valid_until) && (
              <li className="font-bold">
                Certificado de calibração válido até {formatDateBR(String(cc.valid_until))} (intervalo de{' '}
                {String(cc.calibration_interval_months || 12)} meses informado/acordado pelo cliente — §7.8.4.3);
              </li>
            )}
            {Number(cc.revision || 0) > 0 && Boolean(cc.supersedes_cert_number) && (
              <li className="font-bold text-amber-900">
                Emenda (§7.8.8): Este certificado de calibração cancela e substitui integralmente o{' '}
                {String(cc.supersedes_cert_number)}. Motivo da alteração: {String(cc.amendment_reason || '—')};
              </li>
            )}
            {Boolean(cc.certificate_disclaimer) && (
              <li className="font-bold text-amber-900">{String(cc.certificate_disclaimer)}</li>
            )}
            {Boolean(cc.client_supplied_data_note) && (
              <li>
                <strong>Dados fornecidos pelo cliente (§7.8.2.2):</strong> {String(cc.client_supplied_data_note)}
              </li>
            )}
            {Boolean(cc.outsourced_results_note) && (
              <li>
                <strong>Resultados de provedor externo (§7.8.2.1 p):</strong> {String(cc.outsourced_results_note)}
              </li>
            )}
            {Boolean(cc.notes) && <li>{String(cc.notes)}</li>}
          </ul>
        </div>

        {/* Measurement Results Table (§7.8.4) */}
        <div className="border border-slate-300">
          <div className="bg-slate-700 text-white text-center py-1 font-bold uppercase text-[10.5px] tracking-wider">
            RESULTADOS OBTIDOS
          </div>
          <table className="w-full text-center border-collapse text-[10.5px]">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-100 font-bold">
                <th className="px-2 py-1.5 border-r border-slate-200">Unidade</th>
                <th className="px-2 py-1.5 border-r border-slate-200">SMP (Ref.)</th>
                <th className="px-2 py-1.5 border-r border-slate-200">
                  {adjustmentPerformed ? 'SMC (Antes)' : 'SMC (Indicado)'}
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200">
                  {adjustmentPerformed ? 'Erro (Antes)' : 'Erro'}
                </th>
                {adjustmentPerformed && (
                  <>
                    <th className="px-2 py-1.5 border-r border-slate-200 bg-amber-50">SMC (Após Ajuste)</th>
                    <th className="px-2 py-1.5 border-r border-slate-200 bg-amber-50">Erro (Após)</th>
                  </>
                )}
                <th className="px-2 py-1.5 border-r border-slate-200">U</th>
                <th className="px-2 py-1.5 border-r border-slate-200">k*</th>
                {hasConformityColumn && <th className="px-2 py-1.5">Conformidade (§7.8.6)</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {points.length === 0 ? (
                <tr>
                  <td colSpan={hasConformityColumn ? 9 : 8} className="px-3 py-4 text-slate-400">
                    Nenhuma leitura registrada. Abra a Folha de Coleta Digital para lançar as medições e calcular a incerteza GUM automaticamente.
                  </td>
                </tr>
              ) : (
                points.map((pt, idx) => {
                  const dec = Number(pt.decimal_places ?? 2);
                  const verdict = String(pt.conformity_after || pt.conformity_before || '');
                  return (
                    <tr key={idx}>
                      <td className="px-2 py-1 border-r border-slate-200">{String(pt.unit || cc.equipment_unit || '—')}</td>
                      <td className="px-2 py-1 border-r border-slate-200 font-mono">
                        {formatPtNum(pt.corrected_reference as number | null, dec)}
                      </td>
                      <td className="px-2 py-1 border-r border-slate-200 font-mono">
                        {formatPtNum(pt.mean_before as number | null, dec)}
                      </td>
                      <td className="px-2 py-1 border-r border-slate-200 font-mono font-bold">
                        {formatPtNum(pt.error_before as number | null, dec)}
                      </td>
                      {adjustmentPerformed && (
                        <>
                          <td className="px-2 py-1 border-r border-slate-200 font-mono bg-amber-50/40">
                            {formatPtNum(pt.mean_after as number | null, dec)}
                          </td>
                          <td className="px-2 py-1 border-r border-slate-200 font-mono font-bold bg-amber-50/40">
                            {formatPtNum(pt.error_after as number | null, dec)}
                          </td>
                        </>
                      )}
                      <td className="px-2 py-1 border-r border-slate-200 font-mono font-bold">
                        {formatPtNum(pt.U as number | null, Math.max(dec, 2))}
                      </td>
                      <td className="px-2 py-1 border-r border-slate-200 font-mono">
                        {formatPtNum(pt.k as number | null, 2)}
                      </td>
                      {hasConformityColumn && (
                        <td className="px-2 py-1 font-bold text-[10px]">
                          {verdict.replace('_', ' ')}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {/* Pressure Summary Row (DM-GERAL style) */}
          {pressureExtra && (
            <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-300 flex items-center justify-around font-semibold">
              <span>Erro fiducial: {String(pressureExtra.fiducial_error_pct ?? '—')} %</span>
              <span>Repetitividade: {String(pressureExtra.repeatability_pct ?? '—')} %</span>
              <span>Histerese: {String(pressureExtra.hysteresis_pct ?? '—')} %</span>
            </div>
          )}

          {/* Balance Extra Results Row (CCD92 style) */}
          {balanceExtra && (
            <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-300 flex items-center justify-around font-semibold">
              <span>
                Excentricidade (Carga {String(balanceExtra.eccentricity_load ?? '—')}): Exc máx ={' '}
                {String(balanceExtra.eccentricity_max_diff ?? '—')}
              </span>
              <span>
                Repetibilidade (Carga {String(balanceExtra.repeatability_load ?? '—')}): s ={' '}
                {String(balanceExtra.repeatability_std_dev ?? '—')}
              </span>
            </div>
          )}
        </div>

        {/* Conformity Statement (§7.8.6) */}
        {Boolean(cc.conformity_statement) && (
          <div className="border border-slate-300 p-2.5 bg-slate-50/50">
            <div className="font-bold uppercase text-[10px] text-slate-600 mb-0.5">
              DECLARAÇÃO DE CONFORMIDADE & REGRA DE DECISÃO (§7.8.6) — {ruleCfg.label}
            </div>
            <div className="font-semibold text-slate-900">{String(cc.conformity_statement)}</div>
          </div>
        )}

        {/* Opinions & Interpretations (§7.8.7) */}
        {Boolean(cc.opinions_interpretations) && (
          <div className="border border-slate-300 p-2.5">
            <div className="font-bold uppercase text-[10px] text-slate-600 mb-0.5">
              OPINIÕES E INTERPRETAÇÕES (§7.8.7 — Baseadas exclusivamente nos resultados relatados)
            </div>
            <div className="whitespace-pre-line">{String(cc.opinions_interpretations)}</div>
          </div>
        )}

        {/* Signatory Block */}
        <div className="pt-6 text-center space-y-0.5 print-break-inside-avoid">
          <div className="w-64 mx-auto border-t border-slate-800 pt-1.5 font-bold text-xs">
            {String(cc.signatory_name || 'Admin Danmetro')}
          </div>
          <div className="text-[10.5px] text-slate-700">
            {String(cc.signatory_role || 'Responsável Técnico')}
          </div>
          <div className="text-[10.5px] font-bold text-slate-900">
            {String(cc.signatory_registry || 'Signatário Autorizado')}
          </div>
          {Boolean(cc.verifier_name || cc.emitted_by) && (
            <div className="text-[9.5px] text-slate-500 pt-1">
              Executado por: {String(cc.executor_name || '—')} • Verificado/Autorizado por:{' '}
              {String(cc.verifier_name || cc.emitted_by)}
            </div>
          )}
          {Boolean(cc.integrity_hash) && (
            <div className="text-[8.5px] font-mono text-slate-400 pt-0.5">
              Autenticidade Digital SHA-256: {String(cc.integrity_hash)}
            </div>
          )}
          <div className="text-[9.5px] font-bold uppercase tracking-widest text-slate-500 pt-2">
            — Fim do Certificado —
          </div>
        </div>

        {/* Official Danmetro Footer */}
        <div className="pt-3 border-t border-slate-300 flex items-center justify-between text-[9px] text-slate-500">
          <div>
            <div className="font-semibold text-slate-700">
              {String(cc.template_code || 'DM-GERAL')} — ISO/IEC 17025:2017
            </div>
            <div>
              {DANMETRO_COMPANY.address} - Fone: {DANMETRO_COMPANY.phone} - {DANMETRO_COMPANY.website}
            </div>
          </div>
          <div className="font-bold text-slate-700">Página 1 de 1</div>
        </div>
      </div>

      {/* Screen-only Complement Editor & Revisions History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-[920px] mx-auto no-print text-xs">
        <form
          onSubmit={handleSaveDetails}
          className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
        >
          <div className="font-bold text-slate-900">
            Complementos ISO 17025 (§7.8.2.2 / §7.8.6 / §7.8.7 / Signatário)
          </div>
          {isLocked && (
            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-[11px]">
              Certificado congelado após emissão. Para alterar, clique em <strong>Abrir Emenda (§7.8.8)</strong> acima.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">Interessado</label>
              <input
                disabled={isLocked}
                value={editForm.interested_party}
                onChange={(e) => setEditForm({ ...editForm, interested_party: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">Método de Calibração</label>
              <input
                disabled={isLocked}
                value={editForm.procedure_text}
                onChange={(e) => setEditForm({ ...editForm, procedure_text: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-slate-600">
                  Signatário Autorizado (§6.2.6 / §7.8.1.1)
                </label>
                <Link
                  href="/competencia"
                  className="text-[11px] font-semibold text-[#cf8415] hover:underline"
                >
                  Gerenciar Matriz §6.2 →
                </Link>
              </div>
              {authorizedSignatories.length > 0 && !isLocked && (
                <select
                  value=""
                  onChange={(e) => {
                    const selected = authorizedSignatories.find(
                      (s) => String(s.user_id) === e.target.value
                    );
                    if (!selected) return;
                    setEditForm((prev) => ({
                      ...prev,
                      signatory_name: String(selected.name || prev.signatory_name),
                      signatory_role: String(selected.job_title || 'Signatário Autorizado'),
                      signatory_registry: String(selected.registry_code || prev.signatory_registry),
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 mb-2 border border-emerald-300 bg-emerald-50/50 rounded-lg text-emerald-950 font-medium"
                >
                  <option value="">
                    ↳ Preencher automaticamente da Matriz de Competência ({authorizedSignatories.length} habilitado
                    {authorizedSignatories.length === 1 ? '' : 's'})...
                  </option>
                  {authorizedSignatories.map((sig) => (
                    <option key={String(sig.id)} value={String(sig.user_id)}>
                      {String(sig.name)} — {String(sig.job_title || 'Signatário')} ({String(sig.sector)}
                      {sig.registry_code ? ` • ${String(sig.registry_code)}` : ''})
                    </option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  disabled={isLocked}
                  value={editForm.signatory_name}
                  onChange={(e) => setEditForm({ ...editForm, signatory_name: e.target.value })}
                  placeholder="Nome do signatário"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
                <input
                  disabled={isLocked}
                  value={editForm.signatory_role}
                  onChange={(e) => setEditForm({ ...editForm, signatory_role: e.target.value })}
                  placeholder="Cargo / Função"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
                <input
                  disabled={isLocked}
                  value={editForm.signatory_registry}
                  onChange={(e) => setEditForm({ ...editForm, signatory_registry: e.target.value })}
                  placeholder="Registro SNQC / CREA"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">
                Dados Fornecidos pelo Cliente (§7.8.2.2)
              </label>
              <input
                disabled={isLocked}
                value={editForm.client_supplied_data_note}
                onChange={(e) => setEditForm({ ...editForm, client_supplied_data_note: e.target.value })}
                placeholder="Ex.: Pontos de calibração e EMA informados pelo cliente"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">
                Resultados de Provedor Externo (§7.8.2.1 p)
              </label>
              <input
                disabled={isLocked}
                value={editForm.outsourced_results_note}
                onChange={(e) => setEditForm({ ...editForm, outsourced_results_note: e.target.value })}
                placeholder="Preencha apenas se houver grandeza subcontratada"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">
                Opiniões e Interpretações (§7.8.7)
              </label>
              <textarea
                rows={2}
                disabled={isLocked}
                value={editForm.opinions_interpretations}
                onChange={(e) => setEditForm({ ...editForm, opinions_interpretations: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>
          {!isLocked && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
              >
                <Save className="w-3.5 h-3.5 text-[#edb94f]" />
                {saving ? 'Salvando...' : 'Salvar Complementos'}
              </button>
            </div>
          )}
        </form>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <History className="w-4 h-4 text-[#cf8415]" />
            Histórico Imutável de Revisões & Emendas (§7.5.2 / §7.8.8) ({revisions.length})
          </div>
          {revisions.length === 0 ? (
            <p className="text-slate-400">
              Nenhuma emenda registrada. Versão original ativa.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {revisions.map((r) => (
                <div key={String(r.id)} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Snapshot Rev. {String(r.revision)}</span>
                    <span className="text-[10px] font-normal text-slate-400">
                      {formatDateTimeBR(String(r.created_at))}
                    </span>
                  </div>
                  <div className="text-slate-700 mt-0.5">{String(r.reason)}</div>
                  <div className="text-[10px] text-slate-500">Responsável: {String(r.changed_by)}</div>
                  {Boolean(r.integrity_hash) && (
                    <div className="text-[9px] font-mono text-slate-400 truncate">
                      Hash: {String(r.integrity_hash)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Emenda §7.8.8 */}
      {amendModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          onClick={() => setAmendModal(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Abrir Emenda (§7.8.8) — {String(cc.number)}
              </h3>
              <button onClick={() => setAmendModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleAmend} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Motivo formal da Emenda / O que mudou *
                </label>
                <textarea
                  required
                  rows={3}
                  value={amendReason}
                  onChange={(e) => setAmendReason(e.target.value)}
                  placeholder="Descreva exatamente o item alterado..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAmendModal(false)}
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
    </div>
  );
}
