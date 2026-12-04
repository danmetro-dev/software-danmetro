'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Printer,
  Wand2,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
  FileCheck2,
  Scale,
  MessageSquare,
  FilePenLine,
} from 'lucide-react';
import {
  DANMETRO_COMPANY,
  QUOTE_STATUSES,
  DECISION_RULES,
  getQuoteStatusConfig,
  getOsStatusConfig,
  getDecisionRuleConfig,
} from '@/lib/constants';
import { formatBRL, formatDateBR, formatDateTimeBR } from '@/lib/utils';

export default function CotacaoDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id);
  const [data, setData] = useState<{
    quote: Record<string, unknown>;
    items: Array<Record<string, unknown>>;
    linkedOrders: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
  } | null>(null);
  const [converting, setConverting] = useState(false);
  const [splitByUnit, setSplitByUnit] = useState(true);
  const [notice, setNotice] = useState('');

  // §7.1 Critical Review state
  const [reviewForm, setReviewForm] = useState({
    capability_confirmed: false,
    method_defined: false,
    outsourcing_informed: false,
    critical_review_done: false,
    decision_rule: 'NAO_APLICAVEL',
    calibration_interval_agreed: false,
    calibration_interval_months: '12',
  });
  const [dialogText, setDialogText] = useState('');
  const [dialogChannel, setDialogChannel] = useState('E-mail');
  const [amendmentText, setAmendmentText] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/quotes/${id}`);
    if (res.ok) {
      const json = await res.json();
      setData(json);
      const q = json.quote;
      setReviewForm({
        capability_confirmed: Number(q.capability_confirmed || 0) === 1,
        method_defined: Number(q.method_defined || 0) === 1,
        outsourcing_informed: Number(q.outsourcing_informed || 0) === 1,
        critical_review_done: Number(q.critical_review_done || 0) === 1,
        decision_rule: String(q.decision_rule || 'NAO_APLICAVEL'),
        calibration_interval_agreed: Number(q.calibration_interval_agreed || 0) === 1,
        calibration_interval_months: String(q.calibration_interval_months || '12'),
      });
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const handleStatusChange = async (newStatus: string) => {
    await fetch(`/api/quotes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    await load();
    showNotice('Status atualizado e registrado na auditoria!');
  };

  const handleSaveCriticalReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/quotes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_critical_review',
        ...reviewForm,
        calibration_interval_months: reviewForm.calibration_interval_agreed
          ? Number(reviewForm.calibration_interval_months || 12)
          : null,
      }),
    });
    if (res.ok) {
      await load();
      showNotice('Análise Crítica (§7.1) salva e registrada na auditoria!');
    }
  };

  const handleAddDialog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialogText.trim()) return;
    const res = await fetch(`/api/quotes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add_dialog', channel: dialogChannel, message: dialogText }),
    });
    if (res.ok) {
      setDialogText('');
      await load();
      showNotice('Diálogo com cliente (§7.1.8) registrado!');
    }
  };

  const handleAddAmendment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendmentText.trim()) return;
    const res = await fetch(`/api/quotes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add_amendment', description: amendmentText }),
    });
    if (res.ok) {
      setAmendmentText('');
      await load();
      showNotice('Emenda contratual (§7.1.6) registrada e revisão incrementada!');
    }
  };

  const handleConvertToOS = async () => {
    setConverting(true);
    try {
      const res = await fetch(`/api/quotes/${id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ split_by_unit: splitByUnit }),
      });
      const json = await res.json();
      if (res.ok) {
        await load();
        showNotice(
          `Gerada(s) ${json.createdOrders.length} O.S.${
            splitByUnit ? ' (1 O.S. por instrumento — §7.4.2)' : ''
          } herdando regra de decisão e acordo de validade!`
        );
      }
    } finally {
      setConverting(false);
    }
  };

  const handlePrintPdf = async () => {
    if (data?.quote) {
      await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'QUOTE',
          entityId: Number(data.quote.id),
          entityCode: String(data.quote.number),
          action: 'PDF_EXPORTED',
          summary: `PDF da Proposta Comercial ${data.quote.number} gerado/impresso.`,
        }),
      });
    }
    window.print();
  };

  if (!data) return <div className="p-8 text-sm text-slate-500">Carregando cotação...</div>;

  const { quote, items, linkedOrders, auditLogs } = data;
  const st = getQuoteStatusConfig(String(quote.status));
  const decisionRuleCfg = getDecisionRuleConfig(quote.decision_rule as string | null);

  let clientDialogs: Array<Record<string, unknown>> = [];
  let contractAmendments: Array<Record<string, unknown>> = [];
  try {
    clientDialogs = JSON.parse(String(quote.client_dialog_json || '[]'));
  } catch {
    clientDialogs = [];
  }
  try {
    contractAmendments = JSON.parse(String(quote.contract_amendments_json || '[]'));
  } catch {
    contractAmendments = [];
  }

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link href="/cotacoes" className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4 text-slate-600" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900">
                {String(quote.number)} {Number(quote.revision || 0) > 0 ? `(Rev. ${quote.revision})` : ''}
              </h1>
              <span className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${st.color}`}>{st.label}</span>
              {Number(quote.critical_review_done || 0) === 1 && (
                <span className="px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px] font-bold">
                  Análise Crítica §7.1 OK
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">{String(quote.customer_trade_name || quote.customer_name)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={String(quote.status)}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
          >
            {QUOTE_STATUSES.map((s) => (
              <option key={s.code} value={s.code}>
                Status: {s.label}
              </option>
            ))}
          </select>

          <label
            title="ISO/IEC 17025 §7.4.2 — Identificação unívoca: gera 1 O.S. por instrumento quando quantidade > 1"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={splitByUnit}
              onChange={(e) => setSplitByUnit(e.target.checked)}
            />
            1 O.S./item (§7.4.2)
          </label>

          <button
            onClick={handleConvertToOS}
            disabled={converting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#cf8415] hover:bg-[#b06510] text-white shadow-xs"
          >
            <Wand2 className="w-3.5 h-3.5" />
            {converting ? 'Gerando O.S....' : 'Aprovar e Gerar O.S.'}
          </button>

          <button
            onClick={async () => {
              const res = await fetch('/api/execution-orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ quote_id: Number(id) }),
              });
              const json = await res.json();
              if (res.ok && json.executionOrder?.id) {
                router.push(`/ordens-execucao/${json.executionOrder.id}`);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-[#cf8415]" />
            Gerar Ordem de Execução
          </button>

          <button
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Printer className="w-3.5 h-3.5 text-[#edb94f]" />
            Gerar PDF Proposta
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4" />
          {notice}
        </div>
      )}

      {/* Proposal Document Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 lg:p-8 shadow-2xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-900 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-slate-900 flex items-center justify-center relative overflow-hidden">
                <div className="absolute inset-x-0 bottom-0 h-1 bg-[#cf8415]" />
                <span className="text-white font-bold text-sm">DM</span>
              </div>
              <div>
                <div className="text-xl font-extrabold tracking-tight text-slate-900">
                  {DANMETRO_COMPANY.tradeName}
                </div>
                <div className="text-[11px] font-semibold text-[#b06510] uppercase tracking-wider">
                  {DANMETRO_COMPANY.tagline}
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-500 mt-2">
              {DANMETRO_COMPANY.legalName} • CNPJ: {DANMETRO_COMPANY.cnpj}
              <br />
              {DANMETRO_COMPANY.address} • {DANMETRO_COMPANY.phone} • {DANMETRO_COMPANY.email}
            </div>
          </div>

          <div className="sm:text-right">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
              Proposta Comercial
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {String(quote.number)} {Number(quote.revision || 0) > 0 ? `Rev. ${quote.revision}` : ''}
            </div>
            <div className="text-xs text-slate-500">
              Emissão: {formatDateBR(String(quote.created_at))} • Validade:{' '}
              <strong>{String(quote.validity_term)}</strong>
            </div>
            <div className="text-xs text-slate-500">Vendedor: {String(quote.seller_name)}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-[10px] font-bold uppercase text-slate-400">Dados do Cliente</div>
            <div className="font-bold text-sm text-slate-900">{String(quote.customer_name)}</div>
            <div className="text-slate-600">CNPJ: {String(quote.customer_cnpj || '—')}</div>
            <div className="text-slate-600">
              {String(quote.customer_address || '')} — {String(quote.customer_city || '')}/
              {String(quote.customer_state || '')}
            </div>
            <div className="text-slate-600 pt-1">
              Contato: <strong>{String(quote.contact_name || '—')}</strong> •{' '}
              {String(quote.contact_phone || quote.customer_phone || '')} •{' '}
              {String(quote.contact_email || quote.customer_email || '')}
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 gap-2">
            <div className="col-span-2 text-[10px] font-bold uppercase text-slate-400">
              Condições Comerciais & Acordos ISO 17025 (§7.1)
            </div>
            <div>
              <span className="text-slate-400 block">Tipo</span>
              <strong>{String(quote.service_type)}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Pagamento</span>
              <strong>{String(quote.payment_condition)}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Regra de Decisão (§7.1.3)</span>
              <strong>{decisionRuleCfg.short}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Intervalo no Cert. (§7.8.4.3)</span>
              <strong>
                {Number(quote.calibration_interval_agreed || 0) === 1
                  ? `Acordado (${quote.calibration_interval_months || 12} meses)`
                  : 'Não recomendado'}
              </strong>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-900 text-white">
              <tr>
                <th className="px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">Descrição do Serviço / Instrumento</th>
                <th className="px-3 py-2.5">Setor / Local</th>
                <th className="px-3 py-2.5 text-center">Qtd</th>
                <th className="px-3 py-2.5 text-right">Unitário</th>
                <th className="px-3 py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((it) => (
                <tr key={String(it.id)}>
                  <td className="px-3 py-3 font-bold text-slate-500">{String(it.item_index)}</td>
                  <td className="px-3 py-3">
                    <div className="font-semibold text-slate-900">{String(it.description)}</div>
                    <div className="text-[11px] text-slate-500">
                      {it.procedure_code ? `Procedimento ${it.procedure_code} • ` : ''}
                      Modalidade: {String(it.calibration_kind || 'Rastreável')}
                      {it.equipment_tag ? ` • TAG: ${it.equipment_tag}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="text-slate-800">{String(it.sector)}</div>
                    <div className="text-[11px] text-slate-500">{String(it.execution_location)}</div>
                  </td>
                  <td className="px-3 py-3 text-center font-semibold">{String(it.quantity)}</td>
                  <td className="px-3 py-3 text-right">{formatBRL(Number(it.unit_price))}</td>
                  <td className="px-3 py-3 text-right font-bold text-slate-900">
                    {formatBRL(Number(it.total_price))}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#fdf8eb] border-t-2 border-[#cf8415]">
                <td colSpan={5} className="px-3 py-3 text-right font-bold text-slate-900 uppercase">
                  Valor Total da Proposta
                </td>
                <td className="px-3 py-3 text-right text-base font-extrabold text-slate-900">
                  {formatBRL(Number(quote.total_value))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {Boolean(quote.notes) && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Observações & Escopo</div>
            <p className="text-slate-700 whitespace-pre-line">{String(quote.notes)}</p>
          </div>
        )}
      </div>

      {/* ISO/IEC 17025 §7.1 Análise Crítica de Pedido / Proposta (Screen Only) */}
      <form
        onSubmit={handleSaveCriticalReview}
        className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs no-print"
      >
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#cf8415]" />
            Análise Crítica de Pedido, Proposta e Contrato — ISO/IEC 17025 (§7.1)
          </h3>
          {Boolean(quote.critical_review_by) && (
            <span className="text-[11px] text-emerald-700 font-semibold">
              Revisado por {String(quote.critical_review_by)} em{' '}
              {formatDateTimeBR(String(quote.critical_review_at))}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={reviewForm.capability_confirmed}
                onChange={(e) =>
                  setReviewForm({ ...reviewForm, capability_confirmed: e.target.checked })
                }
              />
              Laboratório possui capacidade, padrões válidos e pessoal autorizado (§7.1.1 b)
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={reviewForm.method_defined}
                onChange={(e) => setReviewForm({ ...reviewForm, method_defined: e.target.checked })}
              />
              Método / procedimento (PTD) apropriado selecionado e documentado (§7.1.1 d)
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={reviewForm.outsourcing_informed}
                onChange={(e) =>
                  setReviewForm({ ...reviewForm, outsourcing_informed: e.target.checked })
                }
              />
              Cliente ciente/aprovou terceirização de escopo (quando aplicável — §7.1.1 c)
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-bold text-emerald-800 pt-1 border-t border-slate-200">
              <input
                type="checkbox"
                checked={reviewForm.critical_review_done}
                onChange={(e) =>
                  setReviewForm({ ...reviewForm, critical_review_done: e.target.checked })
                }
              />
              Análise Crítica §7.1 concluída e aprovada para execução
            </label>
          </div>

          <div className="space-y-3 p-3.5 rounded-lg bg-amber-50/50 border border-amber-200">
            <div>
              <label className="block font-bold text-slate-800 mb-1">
                Regra de Decisão Acordada com o Cliente (§7.1.3)
              </label>
              <select
                value={reviewForm.decision_rule}
                onChange={(e) => setReviewForm({ ...reviewForm, decision_rule: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {DECISION_RULES.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={reviewForm.calibration_interval_agreed}
                onChange={(e) =>
                  setReviewForm({ ...reviewForm, calibration_interval_agreed: e.target.checked })
                }
              />
              Cliente acordou incluir validade / intervalo no Certificado (§7.8.4.3)
            </label>
            {reviewForm.calibration_interval_agreed && (
              <div className="flex items-center gap-2">
                <span className="text-slate-600">Intervalo informado pelo cliente (meses):</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={reviewForm.calibration_interval_months}
                  onChange={(e) =>
                    setReviewForm({ ...reviewForm, calibration_interval_months: e.target.value })
                  }
                  className="w-20 px-2.5 py-1 border border-slate-200 rounded-lg bg-white"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
          >
            Salvar Análise Crítica (§7.1)
          </button>
        </div>
      </form>

      {/* §7.1.8 Diálogos com o Cliente & §7.1.6 Emendas Contratuais */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 no-print text-xs">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#cf8415]" />
            Registro de Diálogos com o Cliente (§7.1.8) ({clientDialogs.length})
          </h3>
          <form onSubmit={handleAddDialog} className="flex gap-2">
            <select
              value={dialogChannel}
              onChange={(e) => setDialogChannel(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              <option value="E-mail">E-mail</option>
              <option value="WhatsApp">WhatsApp</option>
              <option value="Telefone">Telefone</option>
              <option value="Presencial">Presencial</option>
            </select>
            <input
              value={dialogText}
              onChange={(e) => setDialogText(e.target.value)}
              placeholder="Resumo do alinhamento técnico/comercial..."
              className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg"
            />
            <button type="submit" className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold">
              Registrar
            </button>
          </form>
          <div className="space-y-2 max-h-44 overflow-y-auto">
            {clientDialogs.length === 0 ? (
              <p className="text-slate-400">Nenhum diálogo registrado ainda.</p>
            ) : (
              clientDialogs.map((d, i) => (
                <div key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-800">{String(d.message)}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {String(d.channel)} • {String(d.by)} • {formatDateTimeBR(String(d.at))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FilePenLine className="w-4 h-4 text-[#cf8415]" />
            Emendas Pós-Início de Contrato (§7.1.6) ({contractAmendments.length})
          </h3>
          <form onSubmit={handleAddAmendment} className="flex gap-2">
            <input
              value={amendmentText}
              onChange={(e) => setAmendmentText(e.target.value)}
              placeholder="Descreva a alteração de escopo/prazo/método comunicada à equipe..."
              className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg"
            />
            <button type="submit" className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-semibold">
              Emitir Emenda
            </button>
          </form>
          <div className="space-y-2 max-h-44 overflow-y-auto">
            {contractAmendments.length === 0 ? (
              <p className="text-slate-400">Nenhuma emenda contratual registrada.</p>
            ) : (
              contractAmendments.map((a, i) => (
                <div key={i} className="p-2.5 rounded-lg bg-amber-50/50 border border-amber-200">
                  <div className="font-bold text-amber-900">Rev. {String(a.revision)}</div>
                  <div className="text-slate-800">{String(a.description)}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {String(a.by)} • {formatDateTimeBR(String(a.at))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Linked Service Orders + Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 no-print">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#cf8415]" />
            Ordens de Serviço Geradas ({linkedOrders.length})
          </h3>
          {linkedOrders.length === 0 ? (
            <p className="text-slate-400">
              Nenhuma O.S. gerada ainda. Clique em &ldquo;Aprovar e Gerar O.S.&rdquo; acima.
            </p>
          ) : (
            <div className="space-y-2">
              {linkedOrders.map((os) => {
                const osSt = getOsStatusConfig(String(os.status));
                return (
                  <Link
                    key={String(os.id)}
                    href={`/ordens-servico/${os.id}`}
                    className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-[#cf8415]"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {String(os.number)} (Item {String(os.quote_item_index || '—')})
                      </div>
                      <div className="text-slate-500">{String(os.summary || os.sector)}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${osSt.color}`}>
                      {osSt.code}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#cf8415]" />
            Auditoria da Cotação
          </h3>
          <div className="space-y-2.5 max-h-60 overflow-y-auto">
            {auditLogs.map((log) => (
              <div key={String(log.id)} className="border-l-2 border-slate-200 pl-3">
                <div className="font-semibold text-slate-800">{String(log.summary)}</div>
                <div className="text-[11px] text-slate-400">
                  {String(log.actor_name)} • {formatDateTimeBR(String(log.created_at))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
