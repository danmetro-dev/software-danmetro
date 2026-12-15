'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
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
  Pencil,
  Save,
  X,
  Plus,
  Trash2,
  Copy,
  AlertCircle,
} from 'lucide-react';
import {
  DANMETRO_COMPANY,
  QUOTE_STATUSES,
  DECISION_RULES,
  SERVICE_TYPES,
  PAYMENT_CONDITIONS,
  DELIVERY_TERMS,
  VALIDITY_TERMS,
  TRANSPORT_OPTIONS,
  COMMERCIAL_SECTORS,
  SECTORS,
  EXECUTION_LOCATIONS,
  getQuoteStatusConfig,
  getOsStatusConfig,
  getDecisionRuleConfig,
} from '@/lib/constants';
import { formatBRL, formatDateBR, formatDateTimeBR } from '@/lib/utils';
import { useAuth } from '@/components/AuthProvider';

interface EditableQuoteItem {
  service_catalog_id: string;
  equipment_id: string;
  description: string;
  sector: string;
  execution_location: string;
  calibration_kind: string;
  quantity: number;
  unit_price: number;
}

interface QuoteMetaData {
  customers: Array<{
    id: number;
    code: string;
    legal_name: string;
    trade_name: string | null;
    phone: string | null;
    email: string | null;
  }>;
  catalog: Array<{
    id: number;
    code: string;
    name: string;
    sector: string;
    base_price: number;
    default_type: string;
  }>;
  users: Array<{
    id: number;
    name: string;
    role: string;
    is_seller?: number;
  }>;
}

const CALIBRATION_KINDS = [
  'Rastreável',
  'RBC',
  'RBC + Rastreável',
  'Manutenção',
  'Ensaio / Qualificação',
  'Serviço',
];

export default function CotacaoDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { can } = useAuth();
  const canWrite = can('quotes:write');
  const canConvert = can('quotes:convert');
  const id = String(params.id);

  const [data, setData] = useState<{
    quote: Record<string, unknown>;
    items: Array<Record<string, unknown>>;
    linkedOrders: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
  } | null>(null);
  const [meta, setMeta] = useState<QuoteMetaData | null>(null);
  const [customerEquipment, setCustomerEquipment] = useState<Array<Record<string, unknown>>>([]);

  const [converting, setConverting] = useState(false);
  const [splitByUnit, setSplitByUnit] = useState(true);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Modo de Edição da Cotação
  const [isEditing, setIsEditing] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);
  const [bumpRevision, setBumpRevision] = useState(false);
  const [editForm, setEditForm] = useState({
    customer_id: '',
    contact_name: '',
    contact_phone: '',
    contact_email: '',
    contact_department: '',
    seller_name: '',
    commercial_sector: 'Comercial',
    service_type: 'Calibração rastreável',
    transport: 'Por conta do cliente',
    payment_condition: 'Boleto 30 dias',
    delivery_term: '7 dias úteis',
    validity_term: '15 dias',
    next_contact_date: '',
    notes: '',
    planning_summary: '',
  });
  const [editItems, setEditItems] = useState<EditableQuoteItem[]>([]);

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

  const hydrateEditFromData = useCallback(
    (q: Record<string, unknown>, rawItems: Array<Record<string, unknown>>) => {
      setEditForm({
        customer_id: q.customer_id ? String(q.customer_id) : '',
        contact_name: String(q.contact_name || ''),
        contact_phone: String(q.contact_phone || ''),
        contact_email: String(q.contact_email || ''),
        contact_department: String(q.contact_department || ''),
        seller_name: String(q.seller_name || ''),
        commercial_sector: String(q.commercial_sector || 'Comercial'),
        service_type: String(q.service_type || 'Calibração rastreável'),
        transport: String(q.transport || 'Por conta do cliente'),
        payment_condition: String(q.payment_condition || 'Boleto 30 dias'),
        delivery_term: String(q.delivery_term || '7 dias úteis'),
        validity_term: String(q.validity_term || '15 dias'),
        next_contact_date: q.next_contact_date ? String(q.next_contact_date).slice(0, 10) : '',
        notes: String(q.notes || ''),
        planning_summary: String(q.planning_summary || ''),
      });
      setEditItems(
        rawItems.length > 0
          ? rawItems.map((it) => ({
              service_catalog_id: it.service_catalog_id ? String(it.service_catalog_id) : '',
              equipment_id: it.equipment_id ? String(it.equipment_id) : '',
              description: String(it.description || ''),
              sector: String(it.sector || 'Calibrações diversas'),
              execution_location: String(it.execution_location || 'Laboratório DANMETRO'),
              calibration_kind: String(it.calibration_kind || 'Rastreável'),
              quantity: Math.max(1, Number(it.quantity || 1)),
              unit_price: Number(it.unit_price || 0),
            }))
          : [
              {
                service_catalog_id: '',
                equipment_id: '',
                description: '',
                sector: 'Massa',
                execution_location: 'Laboratório DANMETRO',
                calibration_kind: 'Rastreável',
                quantity: 1,
                unit_price: 0,
              },
            ]
      );
      setIsDirty(false);
      setBumpRevision(false);
    },
    []
  );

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
      hydrateEditFromData(q, json.items || []);
    }
  }, [id, hydrateEditFromData]);

  useEffect(() => {
    load();
  }, [load]);

  // Carrega catálogo, clientes e usuários ao entrar em edição
  useEffect(() => {
    if (!isEditing || meta) return;
    fetch('/api/meta')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json) setMeta(json);
      });
  }, [isEditing, meta]);

  // Carrega equipamentos do cliente selecionado no modo edição
  useEffect(() => {
    if (!isEditing || !editForm.customer_id) {
      setCustomerEquipment([]);
      return;
    }
    fetch(`/api/equipment?customerId=${encodeURIComponent(editForm.customer_id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        setCustomerEquipment(json?.equipment || []);
      });
  }, [isEditing, editForm.customer_id]);

  // Aviso nativo ao fechar/recarregar aba com alterações não salvas
  useEffect(() => {
    if (!isEditing || !isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isEditing, isDirty]);

  const showNotice = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const showError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 6000);
  };

  const editTotal = useMemo(
    () =>
      editItems.reduce(
        (acc, it) => acc + Math.max(0, Number(it.quantity || 0)) * Math.max(0, Number(it.unit_price || 0)),
        0
      ),
    [editItems]
  );

  const startEditing = () => {
    if (!data) return;
    hydrateEditFromData(data.quote, data.items);
    setErrorMsg('');
    setIsEditing(true);
  };

  const cancelEditing = () => {
    if (isDirty && !window.confirm('Existem alterações não salvas nesta cotação. Deseja descartar?')) {
      return;
    }
    if (data) hydrateEditFromData(data.quote, data.items);
    setIsEditing(false);
    setErrorMsg('');
  };

  const updateEditField = <K extends keyof typeof editForm>(key: K, value: (typeof editForm)[K]) => {
    setEditForm((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const updateEditItem = <K extends keyof EditableQuoteItem>(
    idx: number,
    key: K,
    value: EditableQuoteItem[K]
  ) => {
    setEditItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [key]: value } : row)));
    setIsDirty(true);
  };

  const handleAddItem = () => {
    setEditItems((prev) => [
      ...prev,
      {
        service_catalog_id: '',
        equipment_id: '',
        description: '',
        sector: prev[prev.length - 1]?.sector || 'Massa',
        execution_location: prev[prev.length - 1]?.execution_location || 'Laboratório DANMETRO',
        calibration_kind: 'Rastreável',
        quantity: 1,
        unit_price: 0,
      },
    ]);
    setIsDirty(true);
  };

  const handleDuplicateItem = (idx: number) => {
    setEditItems((prev) => {
      const target = prev[idx];
      if (!target) return prev;
      const copy = [...prev];
      copy.splice(idx + 1, 0, { ...target });
      return copy;
    });
    setIsDirty(true);
  };

  const handleRemoveItem = (idx: number) => {
    if (editItems.length <= 1) {
      showError('A cotação precisa manter pelo menos 1 item.');
      return;
    }
    setEditItems((prev) => prev.filter((_, i) => i !== idx));
    setIsDirty(true);
  };

  const handleSaveQuote = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const validItems = editItems.filter((it) => it.description.trim());
      if (validItems.length === 0) {
        showError('Adicione pelo menos 1 item com descrição antes de salvar.');
        return;
      }
      setSavingQuote(true);
      setErrorMsg('');
      try {
        const res = await fetch(`/api/quotes/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...editForm,
            customer_id: editForm.customer_id ? Number(editForm.customer_id) : undefined,
            bumpRevision,
            items: validItems.map((it) => ({
              service_catalog_id: it.service_catalog_id ? Number(it.service_catalog_id) : null,
              equipment_id: it.equipment_id ? Number(it.equipment_id) : null,
              description: it.description.trim(),
              sector: it.sector,
              execution_location: it.execution_location,
              calibration_kind: it.calibration_kind,
              quantity: Math.max(1, Number(it.quantity || 1)),
              unit_price: Math.max(0, Number(it.unit_price || 0)),
            })),
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          showError(json.error || 'Não foi possível salvar as alterações da cotação.');
          return;
        }
        await load();
        setIsEditing(false);
        setIsDirty(false);
        showNotice(
          `Cotação salva com sucesso!${
            bumpRevision ? ` Nova revisão Rev. ${json.quote?.revision} registrada.` : ''
          } Total atualizado: ${formatBRL(Number(json.quote?.total_value || editTotal))}.`
        );
      } finally {
        setSavingQuote(false);
      }
    },
    [id, editForm, editItems, bumpRevision, editTotal, load]
  );

  // Atalho Ctrl+S no modo de edição
  useEffect(() => {
    if (!isEditing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!savingQuote) {
          void handleSaveQuote();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditing, savingQuote, handleSaveQuote]);

  const handleStatusChange = async (newStatus: string) => {
    const res = await fetch(`/api/quotes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      showError(json.error || 'Erro ao atualizar status da cotação.');
      return;
    }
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
    if (isEditing && isDirty) {
      showError('Salve ou descarte suas edições antes de converter a cotação em O.S.');
      return;
    }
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
      } else {
        showError(json.error || 'Erro ao converter cotação em O.S.');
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

  const contactParts = [
    quote.contact_phone || quote.customer_phone,
    quote.contact_email || quote.customer_email,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);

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
              {isEditing && (
                <span className="px-2.5 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-300 text-[11px] font-bold">
                  {isDirty ? 'Editando • Alterações não salvas' : 'Modo de Edição'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">{String(quote.customer_trade_name || quote.customer_name)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isEditing ? (
            <>
              <label
                title="Incrementa o número da revisão da proposta (Rev. +1) ao salvar"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={bumpRevision}
                  onChange={(e) => setBumpRevision(e.target.checked)}
                />
                Nova Revisão (Rev. {Number(quote.revision || 0) + 1})
              </label>
              <button
                type="button"
                onClick={cancelEditing}
                disabled={savingQuote}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSaveQuote()}
                disabled={savingQuote}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingQuote ? 'Salvando...' : 'Salvar Cotação'}
              </button>
            </>
          ) : (
            <>
              {canWrite && (
                <button
                  type="button"
                  onClick={startEditing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-[#cf8415] text-[#8c4911] hover:bg-[#fdf8eb] shadow-2xs"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#cf8415]" />
                  Editar Cotação
                </button>
              )}

              {canWrite && (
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
              )}

              {canConvert && (
                <>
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
                </>
              )}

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
            </>
          )}
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice}
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 no-print">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {/* ============================================================
          MODO DE EDIÇÃO COMPLETA DA COTAÇÃO (Tela Apenas)
         ============================================================ */}
      {isEditing && (
        <form
          onSubmit={handleSaveQuote}
          className="bg-white rounded-xl border-2 border-[#cf8415]/60 p-5 lg:p-6 shadow-sm space-y-5 text-xs no-print"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Pencil className="w-4 h-4 text-[#cf8415]" />
                Editar Proposta Comercial — {String(quote.number)}
              </h2>
              <p className="text-[11px] text-slate-500">
                Altere cliente, contato, condições comerciais, itens e valores. Pressione <kbd className="px-1 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px]">Ctrl+S</kbd> ou clique em <strong>Salvar Cotação</strong> para gravar com auditoria.
              </p>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase font-bold text-slate-400">Novo Valor Total</div>
              <div className="text-lg font-extrabold text-emerald-700">{formatBRL(editTotal)}</div>
            </div>
          </div>

          {/* Bloco 1: Cliente, Contato e Vendedor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
              <select
                required
                value={editForm.customer_id}
                onChange={(e) => {
                  const newCid = e.target.value;
                  const c = meta?.customers.find((x) => String(x.id) === newCid);
                  setEditForm((prev) => ({
                    ...prev,
                    customer_id: newCid,
                    contact_phone: c?.phone || prev.contact_phone,
                    contact_email: c?.email || prev.contact_email,
                  }));
                  setIsDirty(true);
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {meta?.customers ? (
                  meta.customers.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.code} — {c.trade_name || c.legal_name}
                    </option>
                  ))
                ) : (
                  <option value={editForm.customer_id}>
                    {String(quote.customer_code || '')} — {String(quote.customer_trade_name || quote.customer_name)}
                  </option>
                )}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Vendedor Responsável</label>
              {meta?.users && meta.users.length > 0 ? (
                <select
                  value={editForm.seller_name}
                  onChange={(e) => updateEditField('seller_name', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {!meta.users.some((u) => u.name === editForm.seller_name) && editForm.seller_name && (
                    <option value={editForm.seller_name}>{editForm.seller_name}</option>
                  )}
                  {meta.users.map((u) => (
                    <option key={u.id} value={u.name}>
                      {u.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={editForm.seller_name}
                  onChange={(e) => updateEditField('seller_name', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Setor Comercial</label>
              <select
                value={editForm.commercial_sector}
                onChange={(e) => updateEditField('commercial_sector', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {COMMERCIAL_SECTORS.map((cs) => (
                  <option key={cs} value={cs}>
                    {cs}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Contato no Cliente</label>
              <input
                value={editForm.contact_name}
                onChange={(e) => updateEditField('contact_name', e.target.value)}
                placeholder="Nome do solicitante"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Departamento</label>
              <input
                value={editForm.contact_department}
                onChange={(e) => updateEditField('contact_department', e.target.value)}
                placeholder="Ex.: Qualidade / Compras"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Telefone de Contato</label>
              <input
                value={editForm.contact_phone}
                onChange={(e) => updateEditField('contact_phone', e.target.value)}
                placeholder="(81) 99999-0000"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">E-mail de Contato</label>
              <input
                type="email"
                value={editForm.contact_email}
                onChange={(e) => updateEditField('contact_email', e.target.value)}
                placeholder="contato@empresa.com.br"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Bloco 2: Condições Comerciais */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Condições Comerciais &amp; Prazos
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tipo de Serviço</label>
                <select
                  value={editForm.service_type}
                  onChange={(e) => updateEditField('service_type', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {SERVICE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Condição de Pagamento</label>
                <select
                  value={editForm.payment_condition}
                  onChange={(e) => updateEditField('payment_condition', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {PAYMENT_CONDITIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Prazo de Entrega</label>
                <select
                  value={editForm.delivery_term}
                  onChange={(e) => updateEditField('delivery_term', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {DELIVERY_TERMS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Transporte</label>
                <select
                  value={editForm.transport}
                  onChange={(e) => updateEditField('transport', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {TRANSPORT_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Validade da Proposta</label>
                <select
                  value={editForm.validity_term}
                  onChange={(e) => updateEditField('validity_term', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {VALIDITY_TERMS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Próximo Contato (Follow-up)</label>
                <input
                  type="date"
                  value={editForm.next_contact_date}
                  onChange={(e) => updateEditField('next_contact_date', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
              </div>
            </div>
          </div>

          {/* Bloco 3: Editor de Itens da Proposta */}
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Itens da Proposta ({editItems.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Adicione do catálogo, vincule equipamento do cliente ou edite quantidades e valores livremente.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
              >
                <Plus className="w-3.5 h-3.5 text-[#edb94f]" />
                Adicionar Item
              </button>
            </div>

            <div className="space-y-2.5">
              {editItems.map((it, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                      Item #{idx + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        Subtotal: {formatBRL(Math.max(0, Number(it.quantity || 0)) * Math.max(0, Number(it.unit_price || 0)))}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDuplicateItem(idx)}
                        title="Duplicar item"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        disabled={editItems.length <= 1}
                        title="Remover item"
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                        Catálogo de Serviços (opcional)
                      </label>
                      <select
                        value={it.service_catalog_id}
                        onChange={(e) => {
                          const cat = meta?.catalog.find((c) => String(c.id) === e.target.value);
                          setEditItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    service_catalog_id: e.target.value,
                                    description: cat ? `${cat.code} — ${cat.name}` : row.description,
                                    sector: cat ? cat.sector : row.sector,
                                    unit_price: cat ? cat.base_price : row.unit_price,
                                  }
                                : row
                            )
                          );
                          setIsDirty(true);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">Personalizado...</option>
                        {meta?.catalog.map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.code} — {c.name} ({formatBRL(c.base_price)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                        Equipamento do Cliente (opcional)
                      </label>
                      <select
                        value={it.equipment_id}
                        onChange={(e) => {
                          const eqId = e.target.value;
                          const eq = customerEquipment.find((x) => String(x.id) === eqId);
                          setEditItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    equipment_id: eqId,
                                    sector: eq?.sector ? String(eq.sector) : row.sector,
                                    description:
                                      !row.description.trim() && eq
                                        ? `${String(eq.name)}${eq.tag ? ` (TAG ${eq.tag})` : ''}`
                                        : row.description,
                                  }
                                : row
                            )
                          );
                          setIsDirty(true);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">Sem vínculo direto</option>
                        {customerEquipment.map((eq) => (
                          <option key={String(eq.id)} value={String(eq.id)}>
                            {String(eq.name)} {eq.tag ? `(${String(eq.tag)})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Modalidade</label>
                      <select
                        value={it.calibration_kind}
                        onChange={(e) => updateEditItem(idx, 'calibration_kind', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        {!CALIBRATION_KINDS.includes(it.calibration_kind) && it.calibration_kind && (
                          <option value={it.calibration_kind}>{it.calibration_kind}</option>
                        )}
                        {CALIBRATION_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                        Descrição do Serviço / Instrumento *
                      </label>
                      <input
                        required
                        value={it.description}
                        onChange={(e) => updateEditItem(idx, 'description', e.target.value)}
                        placeholder="Ex.: Calibração de Balança até 50 kg"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Setor</label>
                      <select
                        value={it.sector}
                        onChange={(e) => updateEditItem(idx, 'sector', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        {SECTORS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Local</label>
                      <select
                        value={it.execution_location}
                        onChange={(e) => updateEditItem(idx, 'execution_location', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        {EXECUTION_LOCATIONS.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-1">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Qtd</label>
                      <input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) => updateEditItem(idx, 'quantity', Math.max(1, Number(e.target.value || 1)))}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Valor Unit. (R$)</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.unit_price}
                        onChange={(e) => updateEditItem(idx, 'unit_price', Math.max(0, Number(e.target.value || 0)))}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bloco 4: Observações e Planejamento */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Observações Comerciais &amp; Escopo (aparecem no PDF da Proposta)
              </label>
              <textarea
                rows={3}
                value={editForm.notes}
                onChange={(e) => updateEditField('notes', e.target.value)}
                placeholder="Condições gerais, exclusões, detalhes de entrega..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Resumo &amp; Planejamento Operacional (herdado pela Ordem de Execução)
              </label>
              <textarea
                rows={3}
                value={editForm.planning_summary}
                onChange={(e) => updateEditField('planning_summary', e.target.value)}
                placeholder="Instruções internas de execução, deslocamento, padrões necessários..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Rodapé de Salvamento */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="text-sm font-extrabold text-slate-900">
                Total da Proposta: <span className="text-emerald-700">{formatBRL(editTotal)}</span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bumpRevision}
                  onChange={(e) => setBumpRevision(e.target.checked)}
                />
                Incrementar revisão ao salvar (Rev. {Number(quote.revision || 0)} → Rev. {Number(quote.revision || 0) + 1})
              </label>
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={cancelEditing}
                disabled={savingQuote}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingQuote}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {savingQuote ? 'Salvando alterações...' : 'Salvar Alterações'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Proposal Document Card (Sempre visível na impressão; oculto na tela apenas durante edição) */}
      <div
        className={`bg-white rounded-xl border border-slate-200 p-6 lg:p-8 shadow-2xs space-y-6 ${
          isEditing ? 'hidden print:block' : ''
        }`}
      >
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
              {[quote.customer_address, [quote.customer_city, quote.customer_state].filter(Boolean).join('/')]
                .filter(Boolean)
                .join(' — ') || '—'}
            </div>
            <div className="text-slate-600 pt-1">
              Contato: <strong>{String(quote.contact_name || '—')}</strong>
              {Boolean(quote.contact_department) && ` (${String(quote.contact_department)})`}
              {contactParts.length > 0 && ` • ${contactParts.join(' • ')}`}
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 gap-2">
            <div className="col-span-2 text-[10px] font-bold uppercase text-slate-400">
              Condições Comerciais &amp; Acordos ISO 17025 (§7.1)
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
              <span className="text-slate-400 block">Prazo de Entrega</span>
              <strong>{String(quote.delivery_term || '—')}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Transporte</span>
              <strong>{String(quote.transport || '—')}</strong>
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
            <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Observações &amp; Escopo</div>
            <p className="text-slate-700 whitespace-pre-line">{String(quote.notes)}</p>
          </div>
        )}

        {Boolean(quote.planning_summary) && (
          <div className="p-4 rounded-lg bg-amber-50/50 border border-amber-200/80 text-xs no-print">
            <div className="text-[10px] font-bold uppercase text-amber-800 mb-1">
              Planejamento Operacional (Uso Interno / Ordem de Execução)
            </div>
            <p className="text-slate-700 whitespace-pre-line">{String(quote.planning_summary)}</p>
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
