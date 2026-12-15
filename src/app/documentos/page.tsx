'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  FileText,
  Plus,
  Search,
  X,
  CheckCircle2,
  AlertTriangle,
  FlaskConical,
  GitBranch,
  Ban,
  Eye,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import {
  CONTROLLED_DOC_CATEGORIES,
  CONTROLLED_DOC_STATUSES,
  SECTORS,
} from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';
import { useAuth } from '@/components/AuthProvider';

export default function DocumentosPage() {
  const { can } = useAuth();
  const canManage = can('documents:manage');

  const [tab, setTab] = useState<'lista' | 'validacoes' | 'desvios'>('lista');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [data, setData] = useState<{
    documents: Array<Record<string, unknown>>;
    validations: Array<Record<string, unknown>>;
    deviations: Array<Record<string, unknown>>;
    orders: Array<Record<string, unknown>>;
    summary: {
      vigente: number;
      elaboracao: number;
      obsoleto: number;
      reviewDue: number;
      totalValidations: number;
      totalDeviations: number;
    };
  } | null>(null);

  // Modals
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [valModalOpen, setValModalOpen] = useState(false);
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<{
    document: Record<string, unknown>;
    revisions: Array<Record<string, unknown>>;
    validations: Array<Record<string, unknown>>;
    deviations: Array<Record<string, unknown>>;
  } | null>(null);

  // Revision / Obsolete sub-forms inside detail modal
  const [revMode, setRevMode] = useState(false);
  const [revSummary, setRevSummary] = useState('');
  const [revContent, setRevContent] = useState('');
  const [revPublishNow, setRevPublishNow] = useState(false);
  const [obsMode, setObsMode] = useState(false);
  const [obsReason, setObsReason] = useState('');

  const [docForm, setDocForm] = useState({
    code: '',
    title: '',
    doc_category: 'PTD',
    origin: 'INTERNO',
    sector: 'Dimensional',
    revision: '0',
    next_review_date: '',
    distribution_points: 'Laboratório / Folha de Coleta Digital',
    external_reference: '',
    summary_changes: 'Emissão inicial do documento.',
    content_body: '',
  });

  const [valForm, setValForm] = useState({
    document_id: '',
    record_kind: 'VERIFICACAO',
    validation_date: new Date().toISOString().slice(0, 10),
    technique: 'Comparação com padrões de referência + avaliação de incerteza GUM',
    requirements_spec: '',
    performance_params: '',
    results_summary: '',
    validity_statement: '',
    conclusion: 'ADEQUADO',
  });

  const [devForm, setDevForm] = useState({
    service_order_id: '',
    procedure_code: '',
    deviation_description: '',
    technical_justification: '',
    client_accepted: false,
    client_accepted_by: '',
  });

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    if (category) sp.set('category', category);
    if (status) sp.set('status', status);
    const res = await fetch(`/api/documents?${sp.toString()}`);
    if (res.ok) setData(await res.json());
  }, [q, category, status]);

  const openDetail = useCallback(async (docId: number) => {
    const res = await fetch(`/api/documents?documentId=${docId}`);
    if (!res.ok) return;
    const json = await res.json();
    setSelectedDetail(json);
    setRevMode(false);
    setObsMode(false);
    setRevSummary('');
    setRevContent(String(json.document?.content_body || ''));
    setObsReason('');
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_document',
        ...docForm,
        revision: Number(docForm.revision || 0),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao cadastrar documento.');
      return;
    }
    setDocModalOpen(false);
    setDocForm({
      code: '',
      title: '',
      doc_category: 'PTD',
      origin: 'INTERNO',
      sector: 'Dimensional',
      revision: '0',
      next_review_date: '',
      distribution_points: 'Laboratório / Folha de Coleta Digital',
      external_reference: '',
      summary_changes: 'Emissão inicial do documento.',
      content_body: '',
    });
    showNotice('success', 'Documento criado em ELABORAÇÃO. Aprove-o na Lista Mestra para publicar como VIGENTE (§8.3.2 a).');
    load();
  };

  const handleApproveDoc = async (docId: number) => {
    const res = await fetch('/api/documents', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve', id: docId }),
    });
    if (res.ok) {
      showNotice('success', 'Documento aprovado e publicado como VIGENTE no ponto de uso (§8.3.2 a/d)!');
      await load();
      await openDetail(docId);
    }
  };

  const handleNewRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    const docId = Number(selectedDetail.document.id);
    const res = await fetch('/api/documents', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'new_revision',
        id: docId,
        summary_changes: revSummary,
        content_body: revContent,
        publish_now: revPublishNow,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao criar revisão.');
      return;
    }
    showNotice('success', `Revisão Rev.${json.revision} criada com histórico da versão anterior preservado (§8.3.2 c)!`);
    await load();
    await openDetail(docId);
  };

  const handleObsolete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    const docId = Number(selectedDetail.document.id);
    const res = await fetch('/api/documents', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'obsolete',
        id: docId,
        obsolete_retention_reason: obsReason,
      }),
    });
    if (res.ok) {
      showNotice('error', 'Documento marcado como OBSOLETO e bloqueado para uso operacional (§8.3.2 f).');
      await load();
      await openDetail(docId);
    }
  };

  const handleCreateValidation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_validation',
        ...valForm,
        document_id: Number(valForm.document_id),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao salvar verificação/validação.');
      return;
    }
    setValModalOpen(false);
    setValForm({
      document_id: '',
      record_kind: 'VERIFICACAO',
      validation_date: new Date().toISOString().slice(0, 10),
      technique: 'Comparação com padrões de referência + avaliação de incerteza GUM',
      requirements_spec: '',
      performance_params: '',
      results_summary: '',
      validity_statement: '',
      conclusion: 'ADEQUADO',
    });
    showNotice('success', 'Registro de Verificação/Validação de Método (§7.2) gravado!');
    load();
  };

  const handleCreateDeviation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_deviation',
        ...devForm,
        service_order_id: devForm.service_order_id ? Number(devForm.service_order_id) : null,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao registrar desvio de método.');
      return;
    }
    setDevModalOpen(false);
    setDevForm({
      service_order_id: '',
      procedure_code: '',
      deviation_description: '',
      technical_justification: '',
      client_accepted: false,
      client_accepted_by: '',
    });
    showNotice('success', 'Desvio de método (§7.2.1.7) documentado e registrado na auditoria!');
    load();
  };

  const handleAcceptDeviation = async (devId: number) => {
    const acceptedBy = window.prompt('Nome do responsável do cliente que aceitou o desvio (§7.2.1.7):', 'Cliente');
    if (acceptedBy === null) return;
    const res = await fetch('/api/documents', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'confirm_deviation_client',
        id: devId,
        client_accepted_by: acceptedBy,
      }),
    });
    if (res.ok) {
      showNotice('success', 'Aceite formal do cliente registrado no desvio de método (§7.2.1.7)!');
      load();
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const getStCfg = (code: string) =>
    CONTROLLED_DOC_STATUSES.find((s) => s.code === code) || CONTROLLED_DOC_STATUSES[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#cf8415]" />
            Lista Mestra, Controle de Documentos & Métodos (ISO/IEC 17025 §8.3 / §7.2)
          </h1>
          <p className="text-sm text-slate-500">
            Controle de versões, aprovação eletrônica, bloqueio de obsoletos, distribuição automática na O.S./Coleta e registros de verificação/validação de métodos.
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setValModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800"
            >
              <FlaskConical className="w-3.5 h-3.5 text-[#cf8415]" />
              Verificar / Validar Método (§7.2)
            </button>
            <button
              onClick={() => setDevModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-amber-300 hover:bg-amber-50 text-amber-900"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Desvio de Método (§7.2.1.7)
            </button>
            <button
              onClick={() => setDocModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
            >
              <Plus className="w-4 h-4 text-[#edb94f]" />
              Novo Documento (§8.3)
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {notice.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          {notice.text}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Documentos Vigentes</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{data.summary.vigente}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{data.summary.elaboracao} em elaboração</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Análise Crítica (§8.3.2 b)</div>
            <div
              className={`text-2xl font-bold mt-1 flex items-center gap-1.5 ${
                data.summary.reviewDue > 0 ? 'text-amber-600' : 'text-slate-900'
              }`}
            >
              {data.summary.reviewDue}
              <Clock className="w-4 h-4" />
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Com revisão periódica vencida</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Verificações / Validações</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{data.summary.totalValidations}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Evidências técnicas (§7.2.1.5 / §7.2.2)</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Obsoletos / Desvios</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {data.summary.obsoleto} <span className="text-sm font-normal text-slate-400">/ {data.summary.totalDeviations}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Obsoletos retidos / desvios §7.2.1.7</div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        <button
          onClick={() => setTab('lista')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'lista' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          Lista Mestra (§8.3)
        </button>
        <button
          onClick={() => setTab('validacoes')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'validacoes' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          Verificação & Validação de Métodos (§7.2)
        </button>
        <button
          onClick={() => setTab('desvios')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'desvios' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          Desvios de Método (§7.2.1.7)
        </button>
      </div>

      {tab === 'lista' && (
        <>
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar por código (PTD-001, MQ-001...), título, grandeza ou norma..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Todas categorias</option>
              {CONTROLLED_DOC_CATEGORIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Todos os status</option>
              {CONTROLLED_DOC_STATUSES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Código / Rev.</th>
                    <th className="px-4 py-3">Título / Norma Ref.</th>
                    <th className="px-4 py-3">Categoria / Setor</th>
                    <th className="px-4 py-3">Aprovação / Próx. Revisão</th>
                    <th className="px-4 py-3">Status (§8.3)</th>
                    <th className="px-4 py-3 text-right">Abrir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.documents || []).map((doc) => {
                    const stCfg = getStCfg(String(doc.status));
                    const isObs = doc.status === 'OBSOLETO';
                    const reviewDue =
                      doc.status === 'VIGENTE' &&
                      doc.next_review_date &&
                      String(doc.next_review_date).slice(0, 10) <= today;
                    return (
                      <tr key={String(doc.id)} className={isObs ? 'bg-rose-50/30 opacity-80' : 'hover:bg-slate-50/80'}>
                        <td className="px-4 py-3 font-mono whitespace-nowrap">
                          <button
                            onClick={() => openDetail(Number(doc.id))}
                            className="font-bold text-slate-900 hover:text-[#cf8415] hover:underline"
                          >
                            {String(doc.code)}
                          </button>
                          <div className="text-[10px] font-sans text-slate-500">
                            Rev. {String(doc.revision).padStart(2, '0')} • {String(doc.origin)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className={`font-semibold ${isObs ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                            {String(doc.title)}
                          </div>
                          {Boolean(doc.external_reference) && (
                            <div className="text-[11px] text-slate-500">Ref.: {String(doc.external_reference)}</div>
                          )}
                          {Number(doc.validations_count || 0) > 0 && (
                            <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                              <FlaskConical className="w-2.5 h-2.5" />
                              {String(doc.validations_count)} verificação(ões) §7.2
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                            {String(doc.doc_category)}
                          </span>
                          <div className="text-[11px] text-slate-500 mt-0.5">{String(doc.sector || 'Geral')}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-600">
                          <div>
                            Aprov.: {doc.approved_by ? `${doc.approved_by} (${formatDateBR(doc.approved_at as string | null)})` : 'Pendente'}
                          </div>
                          <div className={reviewDue ? 'text-amber-700 font-bold' : 'text-slate-500'}>
                            Próx. revisão: {formatDateBR(doc.next_review_date as string | null)}
                            {reviewDue ? ' (VENCIDA)' : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${stCfg.color}`}>
                            {stCfg.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => openDetail(Number(doc.id))}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-800"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#cf8415]" />
                            Controlar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'validacoes' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Método / Rev.</th>
                  <th className="px-4 py-3">Tipo & Técnica (§7.2.2)</th>
                  <th className="px-4 py-3">Parâmetros & Resultados</th>
                  <th className="px-4 py-3">Declaração de Validade (§7.2.2.4 e)</th>
                  <th className="px-4 py-3">Data / Conclusão</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.validations || []).map((v) => {
                  const outdated = Number(v.document_revision) < Number(v.current_doc_revision);
                  return (
                    <tr key={String(v.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">
                          {String(v.doc_code)} Rev.{String(v.document_revision)}
                        </div>
                        <div className="text-[11px] text-slate-500">{String(v.doc_sector)}</div>
                        {outdated && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                            Método revisado → re-verificar (§7.2.1.5)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-[#edb94f] text-[10px] font-bold">
                          {String(v.record_kind)}
                        </span>
                        <div className="text-slate-700 mt-1 max-w-xs">{String(v.technique || '—')}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        {Boolean(v.performance_params) && (
                          <div className="text-slate-700">
                            <strong>Desempenho:</strong> {String(v.performance_params)}
                          </div>
                        )}
                        {Boolean(v.results_summary) && (
                          <div className="text-slate-600 mt-0.5">{String(v.results_summary)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-sm text-slate-700">
                        <div>{String(v.validity_statement || '—')}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Resp.: {String(v.responsible_name)} • Aprov.: {String(v.approved_by || '—')}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-slate-600">{formatDateBR(String(v.validation_date))}</div>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            v.conclusion === 'ADEQUADO'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {String(v.conclusion)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'desvios' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Procedimento / O.S.</th>
                  <th className="px-4 py-3">Desvio Documentado (§7.2.1.7)</th>
                  <th className="px-4 py-3">Justificativa Técnica</th>
                  <th className="px-4 py-3">Autorizado Por</th>
                  <th className="px-4 py-3">Aceite do Cliente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.deviations || []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      Nenhum desvio de método (§7.2.1.7) registrado até o momento.
                    </td>
                  </tr>
                )}
                {(data?.deviations || []).map((dev) => {
                  const accepted = Number(dev.client_accepted || 0) === 1;
                  return (
                    <tr key={String(dev.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">{String(dev.procedure_code)}</div>
                        {dev.service_order_id ? (
                          <Link
                            href={`/ordens-servico/${dev.service_order_id}`}
                            className="text-[11px] font-mono text-[#b06510] hover:underline"
                          >
                            {String(dev.os_number)}
                          </Link>
                        ) : (
                          <span className="text-[11px] text-slate-400">Sem O.S. vinculada</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-800 max-w-xs">{String(dev.deviation_description)}</td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs">{String(dev.technical_justification)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700 font-medium">
                        {String(dev.authorized_by)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {accepted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            Aceito ({String(dev.client_accepted_by || 'Cliente')})
                          </span>
                        ) : canManage ? (
                          <button
                            onClick={() => handleAcceptDeviation(Number(dev.id))}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-semibold hover:bg-amber-100"
                          >
                            Registrar Aceite do Cliente
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                            Aguardando aceite
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Detalhe & Controle do Documento (§8.3) */}
      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedDetail(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-extrabold text-base text-slate-900">
                    {String(selectedDetail.document.code)} Rev.{String(selectedDetail.document.revision).padStart(2, '0')}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                      getStCfg(String(selectedDetail.document.status)).color
                    }`}
                  >
                    {getStCfg(String(selectedDetail.document.status)).label}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-800 mt-1">{String(selectedDetail.document.title)}</div>
              </div>
              <button onClick={() => setSelectedDetail(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {selectedDetail.document.status === 'OBSOLETO' && (
              <div className="p-3.5 rounded-xl bg-rose-50 border-2 border-rose-300 text-rose-900 font-bold flex items-center gap-2.5">
                <Ban className="w-5 h-5 shrink-0 text-rose-600" />
                <div>
                  <div>DOCUMENTO OBSOLETO — PROIBIDO USO OPERACIONAL (ISO/IEC 17025 §8.3.2 f)</div>
                  <div className="text-[11px] font-normal mt-0.5">
                    Retido apenas para consulta histórica em {formatDateBR(selectedDetail.document.obsoleted_at as string | null)}:{' '}
                    {String(selectedDetail.document.obsolete_retention_reason || '—')}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <div className="text-[10px] uppercase text-slate-400">Categoria / Origem</div>
                <div className="font-bold text-slate-800">
                  {String(selectedDetail.document.doc_category)} ({String(selectedDetail.document.origin)})
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400">Setor</div>
                <div className="font-bold text-slate-800">{String(selectedDetail.document.sector || 'Geral')}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400">Vigência / Aprovação</div>
                <div className="font-bold text-slate-800">
                  {formatDateBR(selectedDetail.document.effective_date as string | null)}
                </div>
                <div className="text-[10px] text-slate-500">{String(selectedDetail.document.approved_by || 'Não aprovado')}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400">Próxima Análise Crítica</div>
                <div className="font-bold text-slate-800">
                  {formatDateBR(selectedDetail.document.next_review_date as string | null)}
                </div>
              </div>
            </div>

            {Boolean(selectedDetail.document.content_body) && (
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-[#b06510]">
                  Diretrizes Técnicas no Ponto de Uso (§8.3.2 d)
                </div>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                  {String(selectedDetail.document.content_body)}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-400">Pontos de Distribuição</div>
                <div className="text-slate-700 mt-0.5">{String(selectedDetail.document.distribution_points || '—')}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-400">Alterações da Revisão Atual (§8.3.2 c)</div>
                <div className="text-slate-700 mt-0.5">{String(selectedDetail.document.summary_changes || '—')}</div>
              </div>
            </div>

            {/* Action buttons for Quality/Admin */}
            {canManage && selectedDetail.document.status !== 'OBSOLETO' && (
              <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100">
                {selectedDetail.document.status === 'ELABORACAO' && (
                  <button
                    onClick={() => handleApproveDoc(Number(selectedDetail.document.id))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Aprovar & Publicar como VIGENTE (§8.3.2 a)
                  </button>
                )}
                <button
                  onClick={() => {
                    setRevMode((v) => !v);
                    setObsMode(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  <GitBranch className="w-3.5 h-3.5 text-[#edb94f]" />
                  Nova Revisão (§8.3.2 c)
                </button>
                <button
                  onClick={() => {
                    setObsMode((v) => !v);
                    setRevMode(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-semibold"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Tornar Obsoleto (§8.3.2 f)
                </button>
              </div>
            )}

            {revMode && (
              <form onSubmit={handleNewRevision} className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                <div className="font-bold text-amber-950">Abrir Nova Revisão (preserva histórico da versão anterior)</div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Resumo das Alterações (§8.3.2 c) *</label>
                  <input
                    required
                    value={revSummary}
                    onChange={(e) => setRevSummary(e.target.value)}
                    placeholder="Ex.: Atualização da tabela de incerteza conforme DOQ-CGCRE-008..."
                    className="w-full px-3 py-2 border border-amber-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Diretrizes / Conteúdo Atualizado</label>
                  <textarea
                    rows={3}
                    value={revContent}
                    onChange={(e) => setRevContent(e.target.value)}
                    className="w-full px-3 py-2 border border-amber-300 rounded-lg bg-white"
                  />
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revPublishNow}
                    onChange={(e) => setRevPublishNow(e.target.checked)}
                  />
                  <span>Já aprovar e publicar imediatamente como VIGENTE</span>
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setRevMode(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white">
                    Cancelar
                  </button>
                  <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold">
                    Confirmar Nova Revisão
                  </button>
                </div>
              </form>
            )}

            {obsMode && (
              <form onSubmit={handleObsolete} className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                <div className="font-bold text-rose-900">Marcar Documento como OBSOLETO (§8.3.2 f)</div>
                <input
                  required
                  value={obsReason}
                  onChange={(e) => setObsReason(e.target.value)}
                  placeholder="Motivo da obsolescência / documento substituto..."
                  className="w-full px-3 py-2 border border-rose-300 rounded-lg bg-white"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setObsMode(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white">
                    Cancelar
                  </button>
                  <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-rose-700 text-white font-semibold">
                    Confirmar Obsolescência
                  </button>
                </div>
              </form>
            )}

            {/* Revision History */}
            {selectedDetail.revisions.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Histórico de Revisões Preservado ({selectedDetail.revisions.length})
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {selectedDetail.revisions.map((r) => (
                    <div key={String(r.id)} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-slate-900">Rev.{String(r.revision).padStart(2, '0')}</span>
                        <span className="ml-2 text-slate-600">{String(r.change_summary)}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {String(r.approved_by || '—')} • {formatDateBR(r.approved_at as string | null)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Novo Documento (§8.3) */}
      {docModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Cadastrar Documento Controlado (§8.3)</h3>
              <button onClick={() => setDocModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateDoc} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Código Unívoco *</label>
                  <input
                    required
                    value={docForm.code}
                    onChange={(e) => setDocForm({ ...docForm, code: e.target.value })}
                    placeholder="Ex.: PTD-030"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={docForm.doc_category}
                    onChange={(e) => setDocForm({ ...docForm, doc_category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {CONTROLLED_DOC_CATEGORIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Origem</label>
                  <select
                    value={docForm.origin}
                    onChange={(e) => setDocForm({ ...docForm, origin: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="INTERNO">Documento Interno</option>
                    <option value="EXTERNO">Norma / Doc. Externo</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Título *</label>
                <input
                  required
                  value={docForm.title}
                  onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Setor</label>
                  <select
                    value={docForm.sector}
                    onChange={(e) => setDocForm({ ...docForm, sector: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Geral">Geral / SGQ</option>
                    {SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Revisão Inicial</label>
                  <input
                    type="number"
                    min={0}
                    value={docForm.revision}
                    onChange={(e) => setDocForm({ ...docForm, revision: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Próx. Análise Crítica</label>
                  <input
                    type="date"
                    value={docForm.next_review_date}
                    onChange={(e) => setDocForm({ ...docForm, next_review_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Norma / Referência Base</label>
                  <input
                    value={docForm.external_reference}
                    onChange={(e) => setDocForm({ ...docForm, external_reference: e.target.value })}
                    placeholder="Ex.: DOQ-CGCRE-008 / ISO 376"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pontos de Uso / Distribuição</label>
                  <input
                    value={docForm.distribution_points}
                    onChange={(e) => setDocForm({ ...docForm, distribution_points: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Resumo Técnico / Instruções Rápidas (exibido na O.S. e Coleta)
                </label>
                <textarea
                  rows={3}
                  value={docForm.content_body}
                  onChange={(e) => setDocForm({ ...docForm, content_body: e.target.value })}
                  placeholder="Etapas críticas do procedimento, estabilização térmica, critérios..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDocModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Salvar em Elaboração
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Verificação / Validação de Método (§7.2) */}
      {valModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Registrar Verificação / Validação de Método (§7.2.1.5 / §7.2.2)
              </h3>
              <button onClick={() => setValModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateValidation} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Método / Procedimento *</label>
                  <select
                    required
                    value={valForm.document_id}
                    onChange={(e) => setValForm({ ...valForm, document_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecione...</option>
                    {(data?.documents || []).map((d) => (
                      <option key={String(d.id)} value={String(d.id)}>
                        {String(d.code)} Rev.{String(d.revision)} — {String(d.title)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo</label>
                  <select
                    value={valForm.record_kind}
                    onChange={(e) => setValForm({ ...valForm, record_kind: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="VERIFICACAO">Verificação (§7.2.1.5)</option>
                    <option value="VALIDACAO">Validação (§7.2.2)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    value={valForm.validation_date}
                    onChange={(e) => setValForm({ ...valForm, validation_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Conclusão</label>
                  <select
                    value={valForm.conclusion}
                    onChange={(e) => setValForm({ ...valForm, conclusion: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="ADEQUADO">Adequado ao uso pretendido</option>
                    <option value="NECESSITA_AJUSTE">Necessita ajuste</option>
                    <option value="NAO_ADEQUADO">Não adequado</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Técnica Utilizada (§7.2.2.4 a)</label>
                <input
                  value={valForm.technique}
                  onChange={(e) => setValForm({ ...valForm, technique: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Especificação dos Requisitos (§7.2.2.4 b)</label>
                <input
                  value={valForm.requirements_spec}
                  onChange={(e) => setValForm({ ...valForm, requirements_spec: e.target.value })}
                  placeholder="Ex.: Incerteza-alvo U ≤ 0,05 g na faixa 0 a 50 kg"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Características de Desempenho (§7.2.2.4 c)</label>
                <input
                  value={valForm.performance_params}
                  onChange={(e) => setValForm({ ...valForm, performance_params: e.target.value })}
                  placeholder="Ex.: Faixa, exatidão, repetitividade, linearidade, incerteza..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Resultados Obtidos (§7.2.2.4 d)</label>
                <textarea
                  rows={2}
                  value={valForm.results_summary}
                  onChange={(e) => setValForm({ ...valForm, results_summary: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Declaração de Validade (§7.2.2.4 e) *</label>
                <textarea
                  required
                  rows={2}
                  value={valForm.validity_statement}
                  onChange={(e) => setValForm({ ...valForm, validity_statement: e.target.value })}
                  placeholder="Declaro que o método foi verificado/validado e é adequado ao uso pretendido..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setValModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Salvar Registro §7.2
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Desvio de Método (§7.2.1.7) */}
      {devModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Registrar Desvio de Método (§7.2.1.7)</h3>
              <button onClick={() => setDevModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateDeviation} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Código do Procedimento *</label>
                  <input
                    required
                    value={devForm.procedure_code}
                    onChange={(e) => setDevForm({ ...devForm, procedure_code: e.target.value })}
                    placeholder="Ex.: PTD-012"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">O.S. Vinculada (opcional)</label>
                  <select
                    value={devForm.service_order_id}
                    onChange={(e) => setDevForm({ ...devForm, service_order_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Sem O.S. específica</option>
                    {(data?.orders || []).map((o) => (
                      <option key={String(o.id)} value={String(o.id)}>
                        {String(o.number)} — {String(o.customer_trade_name || o.customer_name)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Descrição do Desvio *</label>
                <textarea
                  required
                  rows={2}
                  value={devForm.deviation_description}
                  onChange={(e) => setDevForm({ ...devForm, deviation_description: e.target.value })}
                  placeholder="Ex.: Calibração realizada em 3 pontos em vez de 5 pontos a pedido expresso do cliente."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Justificativa Técnica *</label>
                <textarea
                  required
                  rows={2}
                  value={devForm.technical_justification}
                  onChange={(e) => setDevForm({ ...devForm, technical_justification: e.target.value })}
                  placeholder="Ex.: Instrumento opera exclusivamente na faixa 2 °C a 8 °C; não compromete validade na faixa de uso."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={devForm.client_accepted}
                  onChange={(e) => setDevForm({ ...devForm, client_accepted: e.target.checked })}
                />
                <span>Desvio já aceito formalmente pelo cliente (§7.2.1.7)</span>
              </label>
              {devForm.client_accepted && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Aceito por (Cliente)</label>
                  <input
                    value={devForm.client_accepted_by}
                    onChange={(e) => setDevForm({ ...devForm, client_accepted_by: e.target.value })}
                    placeholder="Nome / E-mail / Contrato"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDevModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Autorizar & Gravar Desvio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
