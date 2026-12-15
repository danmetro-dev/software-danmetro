'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Printer,
  MessageCircle,
  ShieldCheck,
  Gauge,
  FileSpreadsheet,
  PackageCheck,
  Building2,
  CheckCircle2,
  Plus,
  Trash2,
  Save,
  ExternalLink,
  AlertTriangle,
  Calculator,
  UserCheck,
  FileText,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  OS_STATUSES,
  SECTORS,
  SERVICE_TYPES,
  EXECUTION_LOCATIONS,
  DANMETRO_COMPANY,
  DEFAULT_CHECKLIST_QUESTIONS,
  DECISION_RULES,
  RECEIPT_CONDITIONS,
  CLIENT_DEVIATION_DECISIONS,
  getOsStatusConfig,
} from '@/lib/constants';
import { formatBRL, formatDateBR, formatDateTimeBR, getDueStatus } from '@/lib/utils';
import { SignaturePad } from '@/components/SignaturePad';
import { AttachmentPanel, type AttachmentItem } from '@/components/AttachmentPanel';

export default function OrdemServicoDetailPage() {
  const params = useParams();
  const id = String(params.id);

  const [data, setData] = useState<{
    order: Record<string, unknown>;
    parts: Array<Record<string, unknown>>;
    checklists: Array<Record<string, unknown>>;
    standardsUsed: Array<Record<string, unknown>>;
    equipmentRanges?: Array<Record<string, unknown>>;
    equipmentAccessories?: Array<Record<string, unknown>>;
    attachments?: AttachmentItem[];
    auditLogs: Array<Record<string, unknown>>;
    qrDataUrl: string | null;
    traceUrl: string | null;
    technicianAuthorization?: {
      authorized: boolean;
      reason?: string;
      code?: string;
      authorization?: Record<string, unknown>;
    } | null;
    activeProcedure?: Record<string, unknown> | null;
  } | null>(null);
  const [showProcedureBody, setShowProcedureBody] = useState(false);
  const [allStandards, setAllStandards] = useState<Array<Record<string, unknown>>>([]);
  const [technicians, setTechnicians] = useState<Array<{ id: number; name: string }>>([]);
  const [activeTab, setActiveTab] = useState<'dados' | 'padroes' | 'checklist' | 'anexos' | 'pecas' | 'assinaturas' | 'auditoria'>('dados');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');

  // Editable form state
  const [form, setForm] = useState<Record<string, string>>({});
  const [checklistAnswers, setChecklistAnswers] = useState<Record<string, string>>({});
  const [newPart, setNewPart] = useState({ code: '', description: '', quantity: '1', unit_price: '0' });
  const [selectedStandardId, setSelectedStandardId] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/service-orders/${id}`);
    if (!res.ok) return;
    const json = await res.json();
    setData(json);
    const o = json.order;
    setForm({
      status: String(o.status || 'ABT'),
      technician_name: String(o.technician_name || 'Não atribuído'),
      service_type: String(o.service_type || ''),
      sector: String(o.sector || ''),
      execution_location: String(o.execution_location || ''),
      due_date: String(o.due_date || ''),
      scheduled_date: String(o.scheduled_date || ''),
      certificate_number: String(o.certificate_number || ''),
      summary: String(o.summary || ''),
      problem_description: String(o.problem_description || ''),
      service_performed: String(o.service_performed || ''),
      root_cause: String(o.root_cause || ''),
      observations: String(o.observations || ''),
      check_in_time: String(o.check_in_time || ''),
      check_out_time: String(o.check_out_time || ''),
      travel_time: String(o.travel_time || ''),
      km_driven: String(o.km_driven || '0'),
      estimated_value: String(o.estimated_value || '0'),
      decision_rule: String(o.decision_rule || o.equipment_decision_rule || 'NAO_APLICAVEL'),
      receipt_condition: String(o.receipt_condition || o.protocol_receipt_condition || 'CONFORME'),
      receipt_deviations: String(o.receipt_deviations || o.protocol_receipt_deviations || ''),
      client_decision: String(o.client_decision || 'PENDENTE_RETORNO'),
      certificate_disclaimer: String(o.certificate_disclaimer || o.protocol_disclaimer || ''),
    });

    const chkMap: Record<string, string> = {};
    for (const q of DEFAULT_CHECKLIST_QUESTIONS) {
      const found = (json.checklists || []).find((c: Record<string, unknown>) => c.question_key === q.key);
      chkMap[q.key] = found ? String(found.answer || '') : '';
    }
    setChecklistAnswers(chkMap);
  }, [id]);

  useEffect(() => {
    load();
    fetch('/api/meta')
      .then((r) => r.json())
      .then((m) => {
        setAllStandards(m.standards || []);
        setTechnicians(m.users || []);
      });
  }, [load]);

  const notify = (msg: string) => {
    setErrorNotice('');
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const notifyError = (msg: string) => {
    setSavedNotice('');
    setErrorNotice(msg);
    setTimeout(() => setErrorNotice(''), 6000);
  };

  const handleSaveDados = async () => {
    setSaving(true);
    try {
      await fetch(`/api/service-orders/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          estimated_value: Number(form.estimated_value || 0),
          km_driven: Number(form.km_driven || 0),
        }),
      });
      await load();
      notify('Alterações salvas e registradas na trilha de auditoria!');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (newStatus: string) => {
    setForm((f) => ({ ...f, status: newStatus }));
    await fetch(`/api/service-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    await load();
    notify(`Status atualizado para ${newStatus}!`);
  };

  const handleSaveChecklist = async () => {
    setSaving(true);
    try {
      const payload = DEFAULT_CHECKLIST_QUESTIONS.map((q) => ({
        question_key: q.key,
        question_label: q.label,
        answer: checklistAnswers[q.key] || '',
      }));
      await fetch(`/api/service-orders/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_checklists', checklists: payload }),
      });
      await load();
      notify('Checklist salvo com sucesso!');
    } finally {
      setSaving(false);
    }
  };

  const handleLinkStandard = async () => {
    if (!selectedStandardId) return;
    const res = await fetch(`/api/service-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'link_standard', standard_id: Number(selectedStandardId) }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      notifyError(json.error || 'Padrão bloqueado pelas regras da ISO/IEC 17025.');
      return;
    }
    setSelectedStandardId('');
    await load();
    notify('Padrão vinculado para rastreabilidade metrológica!');
  };

  const handleUnlinkStandard = async (stdId: number) => {
    await fetch(`/api/service-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'unlink_standard', standard_id: stdId }),
    });
    await load();
  };

  const handleAddPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPart.description.trim()) return;
    await fetch(`/api/service-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add_part', ...newPart }),
    });
    setNewPart({ code: '', description: '', quantity: '1', unit_price: '0' });
    await load();
  };

  const handleDeletePart = async (partId: number) => {
    await fetch(`/api/service-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_part', part_id: partId }),
    });
    await load();
  };

  const handlePrintPdf = async () => {
    if (data?.order) {
      await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'OS',
          entityId: Number(data.order.id),
          entityCode: String(data.order.number),
          action: 'PDF_EXPORTED',
          summary: `PDF da Ordem de Serviço ${data.order.number} gerado/impresso.`,
        }),
      });
    }
    window.print();
  };

  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Carregando Ordem de Serviço...</div>;
  }

  const {
    order,
    parts,
    standardsUsed,
    equipmentRanges = [],
    equipmentAccessories = [],
    attachments = [],
    auditLogs,
    qrDataUrl,
    traceUrl,
    technicianAuthorization,
    activeProcedure,
  } = data;
  const todayIso = new Date().toISOString().slice(0, 10);
  const eqIntervalAgreed =
    Number(order.calibration_interval_agreed || 0) === 1 ||
    Number(order.equipment_interval_agreed || 0) === 1;
  const st = getOsStatusConfig(String(order.status));
  const due = getDueStatus(order.due_date as string | null, String(order.status));
  const partsTotal = parts.reduce((acc, p) => acc + Number(p.total_price || 0), 0);

  const whatsappText = encodeURIComponent(
    `Olá! Segue atualização da Ordem de Serviço ${order.number} (${DANMETRO_COMPANY.tradeName}):\n` +
      `Equipamento: ${order.equipment_name || order.sector}${order.equipment_tag ? ` (TAG ${order.equipment_tag})` : ''}\n` +
      `Status atual: ${st.label}\n` +
      (traceUrl ? `Rastreabilidade online: ${traceUrl}` : '')
  );

  return (
    <div className="space-y-5">
      {/* Top Action Bar (Hidden on Print) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link
            href="/ordens-servico"
            className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900">{String(order.number)}</h1>
              <span className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${st.color}`}>
                {st.code} — {st.label}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full border text-xs font-medium ${due.badgeClass}`}>
                {due.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {String(order.customer_trade_name || order.customer_name)} • {String(order.sector)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={String(order.status)}
            onChange={(e) => handleQuickStatus(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
          >
            {OS_STATUSES.map((s) => (
              <option key={s.code} value={s.code}>
                Mover status: {s.code} — {s.label}
              </option>
            ))}
          </select>

          <Link
            href={`/ordens-servico/${id}/coleta`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#cf8415] hover:bg-[#b06510] text-white shadow-xs"
          >
            <Calculator className="w-3.5 h-3.5" />
            Folha de Coleta (§7.5 / GUM)
          </Link>

          <a
            href={`https://wa.me/?text=${whatsappText}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp
          </a>

          <button
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Printer className="w-3.5 h-3.5 text-[#edb94f]" />
            Gerar PDF / Imprimir
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4" />
          {savedNotice}
        </div>
      )}

      {errorNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 no-print">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {errorNotice}
        </div>
      )}

      {/* ============================================================
          PRINT-READY CORPORATE PDF DOCUMENT (Visible on Print)
         ============================================================ */}
      <div className="hidden print-only space-y-5 text-slate-900 text-xs">
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            <div className="text-2xl font-extrabold tracking-tight text-slate-900">
              {DANMETRO_COMPANY.tradeName}
            </div>
            <div className="text-[11px] font-semibold text-[#b06510] uppercase tracking-wider">
              {DANMETRO_COMPANY.tagline}
            </div>
            <div className="text-[10px] text-slate-600 mt-1">
              {DANMETRO_COMPANY.legalName} • CNPJ: {DANMETRO_COMPANY.cnpj}
            </div>
            <div className="text-[10px] text-slate-600">
              {DANMETRO_COMPANY.city} • {DANMETRO_COMPANY.phone} • {DANMETRO_COMPANY.email}
            </div>
          </div>
          <div className="text-right flex items-start gap-3">
            <div>
              <div className="text-[10px] uppercase text-slate-500 font-semibold">Ordem de Serviço</div>
              <div className="text-xl font-extrabold text-slate-900">{String(order.number)}</div>
              <div className="text-[11px] font-semibold text-slate-700">{st.code} — {st.label}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Abertura: {formatDateBR(String(order.opened_at))}</div>
            </div>
            {qrDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt="QR Rastreabilidade" className="w-20 h-20 border border-slate-200 rounded p-0.5" />
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="border border-slate-300 rounded-lg p-3 space-y-1">
            <div className="text-[10px] font-bold uppercase text-slate-500">Cliente</div>
            <div className="font-bold text-sm">{String(order.customer_name)}</div>
            <div>CNPJ: {String(order.customer_cnpj || '—')} • Tel: {String(order.customer_phone || '—')}</div>
            <div>{String(order.customer_address || '')} — {String(order.customer_city || '')}/{String(order.customer_state || '')}</div>
          </div>
          <div className="border border-slate-300 rounded-lg p-3 space-y-1">
            <div className="text-[10px] font-bold uppercase text-slate-500">Instrumento / Equipamento</div>
            <div className="font-bold text-sm">{String(order.equipment_name || 'Não vinculado')}</div>
            <div>TAG: <strong>{String(order.equipment_tag || '—')}</strong> • Série: {String(order.equipment_serial || '—')} • Patrimônio: {String(order.equipment_patrimony || '—')}</div>
            <div>Faixa: {String(order.equipment_range_min || '—')} até {String(order.equipment_range_max || '—')} {String(order.equipment_unit || '')} • Critério: {String(order.equipment_criteria || '—')}</div>
          </div>
        </div>

        <div className="border border-slate-300 rounded-lg p-3 space-y-2">
          <div className="text-[10px] font-bold uppercase text-slate-500">Execução Técnica & Rastreabilidade</div>
          <div className="grid grid-cols-4 gap-2 text-[11px]">
            <div><strong>Setor:</strong> {String(order.sector)}</div>
            <div><strong>Tipo:</strong> {String(order.service_type)}</div>
            <div><strong>Local:</strong> {String(order.execution_location)}</div>
            <div><strong>Técnico:</strong> {String(order.technician_name || '—')}</div>
            <div><strong>Cotação:</strong> {String(order.quote_number || '—')}</div>
            <div><strong>Protocolo:</strong> {String(order.protocol_number || '—')}</div>
            <div><strong>Certificado:</strong> {String(order.certificate_number || '—')}</div>
            <div><strong>Prazo:</strong> {formatDateBR(order.due_date as string | null)}</div>
          </div>
          {Boolean(order.summary) && <div className="pt-1 border-t border-slate-200"><strong>Resumo / Procedimento:</strong> {String(order.summary)}</div>}
          {Boolean(order.service_performed) && <div><strong>Serviço Realizado:</strong> {String(order.service_performed)}</div>}
        </div>

        {standardsUsed.length > 0 && (
          <div className="border border-slate-300 rounded-lg p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500 mb-1.5">Padrões de Referência Utilizados (Rastreabilidade RBC)</div>
            <table className="w-full text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 text-left">
                  <th className="py-1">TAG Padrão</th>
                  <th className="py-1">Descrição</th>
                  <th className="py-1">Certificado</th>
                  <th className="py-1">Validade</th>
                </tr>
              </thead>
              <tbody>
                {standardsUsed.map((s) => (
                  <tr key={String(s.id)} className="border-b border-slate-100">
                    <td className="py-1 font-bold">{String(s.tag)}</td>
                    <td className="py-1">{String(s.name)}</td>
                    <td className="py-1">{String(s.certificate_number || '—')}</td>
                    <td className="py-1">{formatDateBR(s.valid_until as string | null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-2 gap-6 pt-6 print-break-inside-avoid">
          <div className="border border-slate-300 rounded-lg p-3 text-center">
            <div className="h-20 flex items-center justify-center">
              {Boolean(order.tech_signature_data) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={String(order.tech_signature_data)} alt="Assinatura Técnico" className="max-h-16 object-contain" />
              ) : (
                <span className="text-slate-300 italic">Sem assinatura</span>
              )}
            </div>
            <div className="border-t border-slate-400 pt-1 text-[11px] font-semibold">
              {String(order.tech_signed_by || order.technician_name || 'Técnico Responsável')}
            </div>
            <div className="text-[10px] text-slate-500">Responsável Técnico — DANMETRO</div>
          </div>
          <div className="border border-slate-300 rounded-lg p-3 text-center">
            <div className="h-20 flex items-center justify-center">
              {Boolean(order.client_signature_data) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={String(order.client_signature_data)} alt="Assinatura Cliente" className="max-h-16 object-contain" />
              ) : (
                <span className="text-slate-300 italic">Sem assinatura</span>
              )}
            </div>
            <div className="border-t border-slate-400 pt-1 text-[11px] font-semibold">
              {String(order.client_signed_by || 'Responsável do Cliente')}
            </div>
            <div className="text-[10px] text-slate-500">Aceite do Cliente</div>
          </div>
        </div>
      </div>

      {/* ============================================================
          INTERACTIVE SCREEN VIEW (Hidden on Print)
         ============================================================ */}
      <div className="space-y-5 no-print">
        {/* Visual End-to-End Traceability Chain */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#cf8415]" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Cadeia de Rastreabilidade Ponta a Ponta
              </span>
            </div>
            {traceUrl && (
              <Link
                href={`/rastreio/${order.equipment_qr}`}
                target="_blank"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#cf8415] hover:underline"
              >
                Abrir página pública QR
                <ExternalLink className="w-3 h-3" />
              </Link>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <Link href={`/clientes?highlight=${order.customer_id}`} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#cf8415]">
              <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center gap-1">
                <Building2 className="w-3 h-3" /> Cliente
              </div>
              <div className="font-bold text-slate-800 truncate mt-0.5">
                {String(order.customer_code)} — {String(order.customer_trade_name || order.customer_name)}
              </div>
            </Link>

            <Link
              href={order.equipment_id ? `/equipamentos?highlight=${order.equipment_id}` : '/equipamentos'}
              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#cf8415]"
            >
              <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center gap-1">
                <Gauge className="w-3 h-3" /> Equipamento
              </div>
              <div className="font-bold text-slate-800 truncate mt-0.5">
                {order.equipment_name ? `${order.equipment_tag || order.equipment_name}` : 'Não vinculado'}
              </div>
            </Link>

            <Link
              href={order.quote_id ? `/cotacoes/${order.quote_id}` : '/cotacoes'}
              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#cf8415]"
            >
              <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center gap-1">
                <FileSpreadsheet className="w-3 h-3" /> Cotação
              </div>
              <div className="font-bold text-slate-800 truncate mt-0.5">
                {order.quote_number ? `${order.quote_number}${order.quote_item_index ? ` #${order.quote_item_index}` : ''}` : 'Avulsa'}
              </div>
            </Link>

            <Link href="/protocolos" className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#cf8415]">
              <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center gap-1">
                <PackageCheck className="w-3 h-3" /> Protocolo
              </div>
              <div className="font-bold text-slate-800 truncate mt-0.5">
                {order.protocol_number ? String(order.protocol_number) : 'Sem protocolo'}
              </div>
            </Link>

            <button
              onClick={() => setActiveTab('padroes')}
              className="p-2.5 rounded-lg bg-violet-50/70 border border-violet-200 hover:border-violet-400 text-left"
            >
              <div className="text-[10px] text-violet-600 uppercase font-semibold">Padrões RBC</div>
              <div className="font-bold text-violet-900 truncate mt-0.5">
                {standardsUsed.length > 0 ? standardsUsed.map((s) => s.tag).join(', ') : 'Vincular padrão'}
              </div>
            </button>

            <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <div className="text-[10px] text-emerald-700 uppercase font-semibold">Certificado</div>
              <div className="font-bold text-emerald-900 truncate mt-0.5">
                {order.certificate_number ? String(order.certificate_number) : 'Pendente'}
              </div>
            </div>
          </div>
        </div>

        {/* ISO/IEC 17025:2017 Point-of-Use Strip (§6.2.6 Competência & §8.3.2 d Procedimento Vigente) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          {/* Competência do Técnico (§6.2.6) */}
          <div
            className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${
              !technicianAuthorization
                ? 'bg-slate-50 border-slate-200'
                : technicianAuthorization.authorized
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-rose-50 border-rose-200'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <UserCheck
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  !technicianAuthorization
                    ? 'text-slate-400'
                    : technicianAuthorization.authorized
                    ? 'text-emerald-600'
                    : 'text-rose-600'
                }`}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-900">Competência do Técnico (§6.2.6)</span>
                  {technicianAuthorization?.authorized && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      AUTORIZADO
                    </span>
                  )}
                  {technicianAuthorization && !technicianAuthorization.authorized && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                      PENDÊNCIA §6.2.6
                    </span>
                  )}
                </div>
                {!technicianAuthorization ? (
                  <p className="text-slate-500 mt-0.5">
                    Nenhum técnico atribuído ainda. Selecione um colaborador habilitado na aba Dados.
                  </p>
                ) : technicianAuthorization.authorized ? (
                  <p className="text-emerald-900/90 mt-0.5">
                    <strong>{String(order.technician_name)}</strong> autorizado(a) para{' '}
                    <strong>{String(order.sector)}</strong>
                    {technicianAuthorization.authorization?.valid_until
                      ? ` • Válido até ${formatDateBR(String(technicianAuthorization.authorization.valid_until))}`
                      : ''}
                    {technicianAuthorization.authorization?.registry_code
                      ? ` • ${String(technicianAuthorization.authorization.registry_code)}`
                      : ''}
                  </p>
                ) : (
                  <p className="text-rose-800 mt-0.5">{technicianAuthorization.reason}</p>
                )}
              </div>
            </div>
            <Link
              href="/competencia"
              className="shrink-0 text-[11px] font-semibold text-slate-700 hover:text-[#cf8415] underline underline-offset-2"
            >
              Matriz §6.2
            </Link>
          </div>

          {/* Procedimento no Ponto de Uso (§8.3.2 d) */}
          <div
            className={`rounded-xl border p-3.5 space-y-2 ${
              !activeProcedure
                ? 'bg-slate-50 border-slate-200'
                : activeProcedure.status === 'OBSOLETO'
                ? 'bg-rose-50 border-rose-300'
                : 'bg-sky-50/60 border-sky-200'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <FileText
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    !activeProcedure
                      ? 'text-slate-400'
                      : activeProcedure.status === 'OBSOLETO'
                      ? 'text-rose-600'
                      : 'text-sky-700'
                  }`}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900">Procedimento no Ponto de Uso (§8.3.2 d)</span>
                    {activeProcedure && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          activeProcedure.status === 'OBSOLETO'
                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {String(activeProcedure.code)} Rev.{String(activeProcedure.revision).padStart(2, '0')} •{' '}
                        {String(activeProcedure.status)}
                      </span>
                    )}
                  </div>
                  {activeProcedure ? (
                    <p
                      className={`mt-0.5 ${
                        activeProcedure.status === 'OBSOLETO' ? 'text-rose-800 font-semibold' : 'text-slate-700'
                      }`}
                    >
                      {activeProcedure.status === 'OBSOLETO'
                        ? `ATENÇÃO (§8.3.2 e): ${String(activeProcedure.code)} está OBSOLETO — não utilizar em calibração!`
                        : String(activeProcedure.title)}
                    </p>
                  ) : (
                    <p className="text-slate-500 mt-0.5">
                      Nenhum PTD vigente encontrado automaticamente para o setor {String(order.sector)}.
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {Boolean(activeProcedure?.content_body) && (
                  <button
                    type="button"
                    onClick={() => setShowProcedureBody((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {showProcedureBody ? (
                      <>
                        Ocultar <ChevronUp className="w-3 h-3" />
                      </>
                    ) : (
                      <>
                        Ler PTD <ChevronDown className="w-3 h-3" />
                      </>
                    )}
                  </button>
                )}
                <Link
                  href="/documentos"
                  className="text-[11px] font-semibold text-slate-700 hover:text-[#cf8415] underline underline-offset-2"
                >
                  Lista Mestra
                </Link>
              </div>
            </div>
            {showProcedureBody && Boolean(activeProcedure?.content_body) && (
              <div className="p-3 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-700 whitespace-pre-line max-h-48 overflow-y-auto">
                {String(activeProcedure?.content_body)}
              </div>
            )}
          </div>
        </div>

        {/* Timeline Milestones */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Abertura</div>
            <div className="font-bold text-slate-900 mt-0.5">{formatDateBR(order.opened_at as string)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Prazo</div>
            <div className="font-bold text-slate-900 mt-0.5">{formatDateBR(order.due_date as string | null)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Agendamento</div>
            <div className="font-bold text-slate-900 mt-0.5">{formatDateBR(order.scheduled_date as string | null)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Realizado</div>
            <div className="font-bold text-slate-900 mt-0.5">{formatDateBR(order.completed_at as string | null)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Finalizado</div>
            <div className="font-bold text-emerald-700 mt-0.5">{formatDateBR(order.finalized_at as string | null)}</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b border-slate-200 flex gap-1 overflow-x-auto">
          {[
            { id: 'dados', label: 'Dados Técnicos & §7.4.3' },
            { id: 'padroes', label: `Padrões Utilizados (${standardsUsed.length})` },
            { id: 'checklist', label: 'Checklist / Meus Campos' },
            { id: 'anexos', label: `Fotos & Anexos (${attachments.length})` },
            { id: 'pecas', label: `Peças (${parts.length})` },
            { id: 'assinaturas', label: 'Assinaturas Digitais' },
            { id: 'auditoria', label: `Auditoria (${auditLogs.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-4 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-[#cf8415] text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB: DADOS */}
        {activeTab === 'dados' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Técnico Responsável</label>
                  <select
                    value={form.technician_name || ''}
                    onChange={(e) => setForm({ ...form, technician_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Não atribuído">Não atribuído</option>
                    {technicians.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Número do Certificado</label>
                  <input
                    value={form.certificate_number || ''}
                    onChange={(e) => setForm({ ...form, certificate_number: e.target.value })}
                    placeholder="Ex.: CERT-26-00001"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Setor / Grandeza</label>
                  <select
                    value={form.sector || ''}
                    onChange={(e) => setForm({ ...form, sector: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo de Serviço</label>
                  <select
                    value={form.service_type || ''}
                    onChange={(e) => setForm({ ...form, service_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Local de Execução</label>
                  <select
                    value={form.execution_location || ''}
                    onChange={(e) => setForm({ ...form, execution_location: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {EXECUTION_LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Valor do Serviço (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.estimated_value || '0'}
                    onChange={(e) => setForm({ ...form, estimated_value: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prazo de Entrega</label>
                  <input
                    type="date"
                    value={form.due_date || ''}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data de Agendamento</label>
                  <input
                    type="date"
                    value={form.scheduled_date || ''}
                    onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Resumo / Procedimento Técnico</label>
                  <input
                    value={form.summary || ''}
                    onChange={(e) => setForm({ ...form, summary: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Solicitação / Problema Relatado</label>
                  <textarea
                    rows={2}
                    value={form.problem_description || ''}
                    onChange={(e) => setForm({ ...form, problem_description: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Serviço Realizado / Parecer Metrológico</label>
                  <textarea
                    rows={3}
                    value={form.service_performed || ''}
                    onChange={(e) => setForm({ ...form, service_performed: e.target.value })}
                    placeholder="Descreva os ensaios, pontos verificados, conformidade com critério de aceitação..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2 p-3 rounded-lg bg-amber-50/50 border border-amber-200 space-y-2.5">
                  <div className="font-bold text-slate-900">
                    Conformidade ISO/IEC 17025 — Regra de Decisão (§7.1.3) & Desvios no Recebimento (§7.4.3)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Regra de Decisão (§7.1.3)</label>
                      <select
                        value={form.decision_rule || 'NAO_APLICAVEL'}
                        onChange={(e) => setForm({ ...form, decision_rule: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        {DECISION_RULES.map((r) => (
                          <option key={r.code} value={r.code}>{r.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Condição de Recebimento (§7.4.3)</label>
                      <select
                        value={form.receipt_condition || 'CONFORME'}
                        onChange={(e) => setForm({ ...form, receipt_condition: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        {RECEIPT_CONDITIONS.map((c) => (
                          <option key={c.code} value={c.code}>{c.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {form.receipt_condition !== 'CONFORME' && (
                    <div className="space-y-2">
                      <input
                        value={form.receipt_deviations || ''}
                        onChange={(e) => setForm({ ...form, receipt_deviations: e.target.value })}
                        placeholder="Desvio encontrado na entrada..."
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      />
                      <select
                        value={form.client_decision || 'PENDENTE_RETORNO'}
                        onChange={(e) => setForm({ ...form, client_decision: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        {CLIENT_DEVIATION_DECISIONS.map((d) => (
                          <option key={d.code} value={d.code}>{d.label}</option>
                        ))}
                      </select>
                      <textarea
                        rows={2}
                        value={form.certificate_disclaimer || ''}
                        onChange={(e) => setForm({ ...form, certificate_disclaimer: e.target.value })}
                        placeholder="Ressalva automática que sairá no certificado (deixe vazio para gerar padrão §7.4.3)..."
                        className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:col-span-2 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Hora Entrada</label>
                    <input
                      type="time"
                      value={form.check_in_time || ''}
                      onChange={(e) => setForm({ ...form, check_in_time: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Hora Saída</label>
                    <input
                      type="time"
                      value={form.check_out_time || ''}
                      onChange={(e) => setForm({ ...form, check_out_time: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Tempo Viagem</label>
                    <input
                      value={form.travel_time || ''}
                      onChange={(e) => setForm({ ...form, travel_time: e.target.value })}
                      placeholder="Ex.: 01:20"
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Km Rodado</label>
                    <input
                      type="number"
                      value={form.km_driven || '0'}
                      onChange={(e) => setForm({ ...form, km_driven: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={handleSaveDados}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  <Save className="w-4 h-4 text-[#edb94f]" />
                  {saving ? 'Salvando...' : 'Salvar Dados da O.S.'}
                </button>
              </div>
            </div>

            {/* Right Spec Card: Equipment Metrology + QR */}
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs space-y-2.5">
                <h3 className="font-bold text-slate-900 text-sm">Ficha Metrológica do Instrumento</h3>
                {order.equipment_id ? (
                  <>
                    <div className="font-semibold text-slate-800">{String(order.equipment_name)}</div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div><span className="text-slate-400">TAG:</span> <strong>{String(order.equipment_tag || '—')}</strong></div>
                      <div><span className="text-slate-400">Série:</span> {String(order.equipment_serial || '—')}</div>
                      <div><span className="text-slate-400">Patrimônio:</span> {String(order.equipment_patrimony || '—')}</div>
                      <div><span className="text-slate-400">Fabricante:</span> {String(order.equipment_manufacturer || '—')}</div>
                      <div className="col-span-2">
                        <span className="text-slate-400">Faixa:</span>{' '}
                        <strong>{String(order.equipment_range_min || '—')} até {String(order.equipment_range_max || '—')} {String(order.equipment_unit || '')}</strong>
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-400">Pontos:</span> {String(order.equipment_points || '—')}
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-400">Critério:</span> {String(order.equipment_criteria || '—')}
                      </div>
                      <div><span className="text-slate-400">Última Cal.:</span> {formatDateBR(order.equipment_last_cal as string | null)}</div>
                      <div>
                        <span className="text-slate-400">Próxima Cal.:</span>{' '}
                        {eqIntervalAgreed && order.equipment_next_cal
                          ? formatDateBR(order.equipment_next_cal as string)
                          : 'Sem acordo (§7.8.4.3)'}
                      </div>
                      {Boolean(order.equipment_resolution) && (
                        <div className="col-span-2">
                          <span className="text-slate-400">Resolução / Indicação:</span>{' '}
                          {String(order.equipment_resolution)} ({String(order.equipment_reading_type || 'Digital')})
                        </div>
                      )}
                    </div>
                    {equipmentRanges.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1">
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          Faixas Adicionais ({equipmentRanges.length})
                        </div>
                        {equipmentRanges.map((r) => (
                          <div key={String(r.id)} className="text-[11px] bg-slate-50 px-2 py-1 rounded border border-slate-200/80">
                            <strong>{String(r.quantity)}:</strong> {String(r.range_min || '—')} a {String(r.range_max || '—')} {String(r.unit || '')}
                          </div>
                        ))}
                      </div>
                    )}
                    {equipmentAccessories.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1">
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          Acessórios ({equipmentAccessories.length})
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {equipmentAccessories.map((a) => (
                            <span key={String(a.id)} className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px]">
                              {String(a.quantity)}x {String(a.name)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {qrDataUrl && (
                      <div className="pt-3 border-t border-slate-100 flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={qrDataUrl} alt="QR Equipamento" className="w-20 h-20 border border-slate-200 rounded-lg p-1" />
                        <div className="space-y-1">
                          <div className="font-bold text-slate-900">Etiqueta QR</div>
                          <div className="font-mono text-[11px] text-[#b06510]">{String(order.equipment_qr)}</div>
                          <Link href={`/equipamentos?highlight=${order.equipment_id}`} className="text-[11px] text-blue-600 hover:underline block">
                            Imprimir etiqueta →
                          </Link>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-slate-400">Nenhum equipamento vinculado a esta O.S.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: PADRÕES UTILIZADOS */}
        {activeTab === 'padroes' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Rastreabilidade Metrológica — Padrões Utilizados</h3>
              <p className="text-slate-500">Vincule os padrões RBC do laboratório utilizados nesta calibração. Eles aparecerão no PDF e na consulta QR do cliente.</p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={selectedStandardId}
                onChange={(e) => setSelectedStandardId(e.target.value)}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Selecione um padrão do laboratório...</option>
                {allStandards.map((s) => {
                  const validUntil = s.valid_until ? String(s.valid_until).slice(0, 10) : null;
                  const expired = Boolean(validUntil && validUntil < todayIso);
                  const blocked = expired || s.status === 'FORA_DE_SERVICO' || s.status === 'CALIBRACAO_EXTERNA';
                  return (
                    <option key={String(s.id)} value={String(s.id)}>
                      {blocked ? '⛔ [BLOQUEADO] ' : ''}
                      {String(s.tag)} — {String(s.name)} ({String(s.sector)}) • Cert: {String(s.certificate_number || '—')}
                      {expired ? ` • VENCIDO (${validUntil})` : s.status === 'FORA_DE_SERVICO' ? ' • FORA DE SERVIÇO' : ''}
                    </option>
                  );
                })}
              </select>
              <button
                onClick={handleLinkStandard}
                disabled={!selectedStandardId}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-semibold"
              >
                <Plus className="w-4 h-4 text-[#edb94f]" />
                Vincular Padrão
              </button>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {standardsUsed.length === 0 && (
                <div className="p-6 text-center text-slate-400">Nenhum padrão vinculado ainda.</div>
              )}
              {standardsUsed.map((s) => (
                <div key={String(s.id)} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-900">
                      {String(s.tag)} — {String(s.name)}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      Setor: {String(s.sector)} • Faixa: {String(s.range_text || '—')} • Certificado RBC: <strong>{String(s.certificate_number || '—')}</strong> • Validade: {formatDateBR(s.valid_until as string | null)}
                    </div>
                  </div>
                  <button
                    onClick={() => handleUnlinkStandard(Number(s.id))}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                    title="Desvincular padrão"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: CHECKLIST */}
        {activeTab === 'checklist' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Checklist Técnico / Meus Campos</h3>
            <div className="space-y-3 max-w-xl">
              {DEFAULT_CHECKLIST_QUESTIONS.map((q) => (
                <div key={q.key} className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                  <label className="font-semibold text-slate-700">{q.label}</label>
                  {q.type === 'select' ? (
                    <select
                      value={checklistAnswers[q.key] || ''}
                      onChange={(e) => setChecklistAnswers({ ...checklistAnswers, [q.key]: e.target.value })}
                      className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Selecione...</option>
                      {q.options?.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  ) : (
                    <input
                      value={checklistAnswers[q.key] || ''}
                      onChange={(e) => setChecklistAnswers({ ...checklistAnswers, [q.key]: e.target.value })}
                      className="px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  )}
                </div>
              ))}
            </div>
            <button
              onClick={handleSaveChecklist}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
            >
              <Save className="w-4 h-4 text-[#edb94f]" />
              Salvar Checklist
            </button>
          </div>
        )}

        {/* TAB: FOTOS & ANEXOS */}
        {activeTab === 'anexos' && (
          <AttachmentPanel
            entityType="OS"
            entityId={Number(order.id)}
            attachments={attachments}
            onChanged={load}
          />
        )}

        {/* TAB: PEÇAS */}
        {activeTab === 'pecas' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Peças & Materiais Aplicados</h3>
            <form onSubmit={handleAddPart} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input
                value={newPart.code}
                onChange={(e) => setNewPart({ ...newPart, code: e.target.value })}
                placeholder="Código"
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                required
                value={newPart.description}
                onChange={(e) => setNewPart({ ...newPart, description: e.target.value })}
                placeholder="Descrição da peça / componente *"
                className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                step="1"
                value={newPart.quantity}
                onChange={(e) => setNewPart({ ...newPart, quantity: e.target.value })}
                placeholder="Qtd"
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={newPart.unit_price}
                  onChange={(e) => setNewPart({ ...newPart, unit_price: e.target.value })}
                  placeholder="Unit. R$"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <button type="submit" className="px-3 py-2 rounded-lg bg-slate-900 text-white font-semibold shrink-0">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </form>

            <table className="w-full text-left border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Descrição</th>
                  <th className="px-3 py-2">Qtd</th>
                  <th className="px-3 py-2">Unitário</th>
                  <th className="px-3 py-2">Total</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parts.length === 0 && (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-400">Nenhuma peça lançada.</td></tr>
                )}
                {parts.map((p) => (
                  <tr key={String(p.id)}>
                    <td className="px-3 py-2">{String(p.code || '—')}</td>
                    <td className="px-3 py-2 font-medium">{String(p.description)}</td>
                    <td className="px-3 py-2">{String(p.quantity)}</td>
                    <td className="px-3 py-2">{formatBRL(Number(p.unit_price))}</td>
                    <td className="px-3 py-2 font-bold">{formatBRL(Number(p.total_price))}</td>
                    <td className="px-3 py-2 text-right">
                      <button onClick={() => handleDeletePart(Number(p.id))} className="text-rose-500 hover:underline">
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="text-right font-bold text-sm">Total Peças: {formatBRL(partsTotal)}</div>
          </div>
        )}

        {/* TAB: ASSINATURAS DIGITAIS */}
        {activeTab === 'assinaturas' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <SignaturePad
              title="Assinatura Digital — Técnico DANMETRO"
              defaultSignerName={String(order.technician_name || 'Técnico')}
              existingSignature={order.tech_signature_data as string | null}
              existingSignedBy={order.tech_signed_by as string | null}
              existingSignedAt={order.tech_signed_at as string | null}
              onSave={async (dataUrl, signerName) => {
                await fetch(`/api/service-orders/${id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'save_signature', role: 'tech', signature_data: dataUrl, signed_by: signerName }),
                });
                await load();
                notify('Assinatura do técnico registrada!');
              }}
            />

            <SignaturePad
              title="Assinatura Digital — Aceite do Cliente"
              defaultSignerName=""
              existingSignature={order.client_signature_data as string | null}
              existingSignedBy={order.client_signed_by as string | null}
              existingSignedAt={order.client_signed_at as string | null}
              onSave={async (dataUrl, signerName) => {
                await fetch(`/api/service-orders/${id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'save_signature', role: 'client', signature_data: dataUrl, signed_by: signerName }),
                });
                await load();
                notify('Assinatura do cliente registrada!');
              }}
            />
          </div>
        )}

        {/* TAB: AUDITORIA */}
        {activeTab === 'auditoria' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Histórico Imutável da O.S. {String(order.number)}</h3>
            <div className="space-y-3">
              {auditLogs.map((log) => (
                <div key={String(log.id)} className="border-l-2 border-[#cf8415] pl-3 py-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{String(log.summary)}</span>
                    <span className="text-[11px] text-slate-400">{formatDateTimeBR(String(log.created_at))}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Responsável: <strong>{String(log.actor_name)}</strong> • Ação: {String(log.action)}
                    {Boolean(log.old_value || log.new_value) && (
                      <span> ({String(log.old_value || '—')} → {String(log.new_value || '—')})</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
