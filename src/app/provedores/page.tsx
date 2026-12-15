'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  Truck,
  Plus,
  Search,
  X,
  CheckCircle2,
  AlertTriangle,
  ClipboardCheck,
  Award,
  Clock,
} from 'lucide-react';
import {
  PROVIDER_TYPES,
  PROVIDER_QUALIFICATION_STATUSES,
  PROVIDER_EVAL_TYPES,
} from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';
import { useAuth } from '@/components/AuthProvider';

export default function ProvedoresPage() {
  const { can } = useAuth();
  const canManage = can('providers:manage');

  const [tab, setTab] = useState<'provedores' | 'avaliacoes'>('provedores');
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [data, setData] = useState<{
    providers: Array<Record<string, unknown>>;
    evaluations: Array<Record<string, unknown>>;
    standards: Array<Record<string, unknown>>;
    orders: Array<Record<string, unknown>>;
    summary: {
      total: number;
      qualified: number;
      conditionalOrBlocked: number;
      reevalDue: number;
      totalEvaluations: number;
    };
  } | null>(null);

  const [provModalOpen, setProvModalOpen] = useState(false);
  const [evalModalOpen, setEvalModalOpen] = useState(false);

  const [provForm, setProvForm] = useState({
    name: '',
    cnpj: '',
    provider_type: 'LAB_CALIBRACAO_RBC',
    accreditation_code: '',
    accreditation_body: 'Cgcre/Inmetro (RBC)',
    scope_services: '',
    acceptance_criteria: 'Certificado completo ISO 17025 §7.8.4 com incerteza compatível e prazo acordado',
    competence_requirements: 'Acreditação ativa ABNT NBR ISO/IEC 17025 / ISO 17034 / ISO 17043',
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    qualification_status: 'QUALIFICADO',
    next_reevaluation_date: '',
    notes: '',
  });

  const [evalForm, setEvalForm] = useState({
    provider_id: '',
    eval_type: 'RECEBIMENTO_CERTIFICADO',
    eval_date: new Date().toISOString().slice(0, 10),
    reference_doc: '',
    standard_id: '',
    service_order_id: '',
    score_quality: '100',
    score_deadline: '100',
    score_documentation: '100',
    decision: 'APROVADO',
    approved_for_use: true,
    actions_taken: '',
  });

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    if (typeFilter) sp.set('type', typeFilter);
    const res = await fetch(`/api/providers?${sp.toString()}`);
    if (res.ok) setData(await res.json());
  }, [q, typeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create_provider', ...provForm }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao cadastrar provedor.');
      return;
    }
    setProvModalOpen(false);
    setProvForm({
      name: '',
      cnpj: '',
      provider_type: 'LAB_CALIBRACAO_RBC',
      accreditation_code: '',
      accreditation_body: 'Cgcre/Inmetro (RBC)',
      scope_services: '',
      acceptance_criteria: 'Certificado completo ISO 17025 §7.8.4 com incerteza compatível e prazo acordado',
      competence_requirements: 'Acreditação ativa ABNT NBR ISO/IEC 17025 / ISO 17034 / ISO 17043',
      contact_name: '',
      contact_email: '',
      contact_phone: '',
      qualification_status: 'QUALIFICADO',
      next_reevaluation_date: '',
      notes: '',
    });
    showNotice('success', `Provedor externo ${json.provider?.code || ''} cadastrado e pronto para avaliação (§6.6)!`);
    load();
  };

  const handleAddEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_evaluation',
        ...evalForm,
        provider_id: Number(evalForm.provider_id),
        standard_id: evalForm.standard_id ? Number(evalForm.standard_id) : null,
        service_order_id: evalForm.service_order_id ? Number(evalForm.service_order_id) : null,
        score_quality: Number(evalForm.score_quality),
        score_deadline: Number(evalForm.score_deadline),
        score_documentation: Number(evalForm.score_documentation),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao salvar avaliação.');
      return;
    }
    setEvalModalOpen(false);
    setEvalForm({
      provider_id: '',
      eval_type: 'RECEBIMENTO_CERTIFICADO',
      eval_date: new Date().toISOString().slice(0, 10),
      reference_doc: '',
      standard_id: '',
      service_order_id: '',
      score_quality: '100',
      score_deadline: '100',
      score_documentation: '100',
      decision: 'APROVADO',
      approved_for_use: true,
      actions_taken: '',
    });
    showNotice(
      evalForm.decision === 'REPROVADO' ? 'error' : 'success',
      `Avaliação registrada (§6.6.2)! Média atualizada do provedor: ${json.averageScore}% (${json.qualificationStatus}).`
    );
    load();
  };

  const handleStatusChange = async (id: number, qualification_status: string) => {
    const res = await fetch('/api/providers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, qualification_status }),
    });
    if (res.ok) {
      showNotice('success', `Status do provedor atualizado para ${qualification_status}.`);
      load();
    }
  };

  const openEvalForProvider = (providerId: number) => {
    setEvalForm((prev) => ({ ...prev, provider_id: String(providerId) }));
    setEvalModalOpen(true);
  };

  const getStatusCfg = (code: string) =>
    PROVIDER_QUALIFICATION_STATUSES.find((s) => s.code === code) || PROVIDER_QUALIFICATION_STATUSES[0];

  const getTypeLabel = (code: string) =>
    PROVIDER_TYPES.find((t) => t.code === code)?.label || code;

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Truck className="w-6 h-6 text-[#cf8415]" />
            Provedores Externos & Análise Crítica de Recebimento (ISO/IEC 17025 §6.6)
          </h1>
          <p className="text-sm text-slate-500">
            Qualificação, monitoramento e reavaliação de laboratórios RBC, terceirizados, provedores de EP (ISO 17043) e produtores de MRC (ISO 17034).
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setEvalModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800"
            >
              <ClipboardCheck className="w-4 h-4 text-[#cf8415]" />
              Avaliar / Conferir Certificado (§6.6.2 c)
            </button>
            <button
              onClick={() => setProvModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
            >
              <Plus className="w-4 h-4 text-[#edb94f]" />
              Novo Provedor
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
            <div className="text-[11px] font-semibold uppercase text-slate-400">Provedores Qualificados</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{data.summary.qualified}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">de {data.summary.total} cadastrados</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Reavaliações Vencidas</div>
            <div
              className={`text-2xl font-bold mt-1 flex items-center gap-1.5 ${
                data.summary.reevalDue > 0 ? 'text-amber-600' : 'text-slate-900'
              }`}
            >
              {data.summary.reevalDue}
              <Clock className="w-4 h-4" />
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Monitoramento contínuo (§6.6.2 b)</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Condicionais / Bloqueados</div>
            <div className="text-2xl font-bold text-rose-600 mt-1">{data.summary.conditionalOrBlocked}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Requerem ação ou restrição de uso</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Análises & Avaliações</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{data.summary.totalEvaluations}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Registros §6.6.2 retidos</div>
          </div>
        </div>
      )}

      {/* Tabs & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 w-fit">
          <button
            onClick={() => setTab('provedores')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
              tab === 'provedores' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Provedores Qualificados (§6.6)
          </button>
          <button
            onClick={() => setTab('avaliacoes')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
              tab === 'avaliacoes' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Avaliações & Verificações de Recebimento ({data?.evaluations.length || 0})
          </button>
        </div>

        {tab === 'provedores' && (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar provedor, RBC, escopo..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Todos os tipos</option>
              {PROVIDER_TYPES.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {tab === 'provedores' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(data?.providers || []).map((p) => {
            const stCfg = getStatusCfg(String(p.qualification_status));
            const score = Number(p.average_score || 0);
            const reevalDue = Boolean(
              p.next_reevaluation_date && String(p.next_reevaluation_date).slice(0, 10) <= today
            );
            return (
              <div key={String(p.id)} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-2xs text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                        {String(p.code)}
                      </span>
                      {Boolean(p.accreditation_code) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-800 text-[10px] font-bold">
                          <Award className="w-3 h-3" />
                          {String(p.accreditation_code)} • {String(p.accreditation_body || 'RBC')}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-1.5">{String(p.name)}</h3>
                    <div className="text-[11px] text-slate-500">
                      {getTypeLabel(String(p.provider_type))}
                      {Boolean(p.cnpj) && ` • CNPJ: ${String(p.cnpj)}`}
                    </div>
                  </div>
                  {canManage ? (
                    <select
                      value={String(p.qualification_status)}
                      onChange={(e) => handleStatusChange(Number(p.id), e.target.value)}
                      className={`px-2 py-1 rounded-full border text-[10px] font-bold ${stCfg.color}`}
                    >
                      {PROVIDER_QUALIFICATION_STATUSES.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${stCfg.color}`}>
                      {stCfg.label}
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 space-y-1">
                  <div>
                    <strong className="text-slate-700">Escopo (§6.6.3 a):</strong>{' '}
                    <span className="text-slate-600">{String(p.scope_services)}</span>
                  </div>
                  {Boolean(p.acceptance_criteria) && (
                    <div>
                      <strong className="text-slate-700">Critérios (§6.6.3 b):</strong>{' '}
                      <span className="text-slate-600">{String(p.acceptance_criteria)}</span>
                    </div>
                  )}
                  {Boolean(p.competence_requirements) && (
                    <div>
                      <strong className="text-slate-700">Competência (§6.6.3 c):</strong>{' '}
                      <span className="text-slate-600">{String(p.competence_requirements)}</span>
                    </div>
                  )}
                </div>

                {/* Score & Reevaluation bar */}
                <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100">
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-slate-500">
                        Desempenho ({String(p.evaluations_count || 0)} aval.)
                      </span>
                      <span className="font-bold text-slate-900">{score.toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          score >= 85 ? 'bg-emerald-500' : score >= 70 ? 'bg-amber-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(5, score))}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-right text-[11px] shrink-0">
                    <div className="text-slate-400">Próx. reavaliação</div>
                    <div className={reevalDue ? 'font-bold text-rose-600' : 'font-semibold text-slate-700'}>
                      {formatDateBR(p.next_reevaluation_date as string | null)}
                    </div>
                  </div>
                  {canManage && (
                    <button
                      onClick={() => openEvalForProvider(Number(p.id))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fdf8eb] border border-[#f4d68c] hover:bg-[#faecc8] text-[#8c4911] font-semibold text-[11px] shrink-0"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      Avaliar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Data / Tipo</th>
                  <th className="px-4 py-3">Provedor Externo</th>
                  <th className="px-4 py-3">Doc. / Padrão / O.S.</th>
                  <th className="px-4 py-3">Notas (Qual / Prazo / Doc)</th>
                  <th className="px-4 py-3">Liberação p/ Uso (§6.6.2 c)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.evaluations || []).map((ev) => (
                  <tr key={String(ev.id)} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{formatDateBR(String(ev.eval_date))}</div>
                      <div className="text-[10px] text-slate-500">
                        {PROVIDER_EVAL_TYPES.find((t) => t.code === ev.eval_type)?.label || String(ev.eval_type)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">
                        {String(ev.provider_code)} — {String(ev.provider_name)}
                      </div>
                      <div className="text-[10px] text-slate-400">Por: {String(ev.evaluator_name)}</div>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      <div>{String(ev.reference_doc || '—')}</div>
                      {Boolean(ev.standard_tag) && (
                        <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 text-[10px] font-semibold">
                          Padrão {String(ev.standard_tag)}
                        </span>
                      )}
                      {Boolean(ev.service_order_id) && (
                        <Link
                          href={`/ordens-servico/${ev.service_order_id}`}
                          className="font-mono text-[#b06510] hover:underline"
                        >
                          {String(ev.os_number)}
                        </Link>
                      )}
                      {Boolean(ev.actions_taken) && (
                        <div className="text-[10px] text-slate-500 mt-0.5">{String(ev.actions_taken)}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px]">
                      <div className="font-bold text-slate-900">Média: {Number(ev.overall_score).toFixed(1)}%</div>
                      <div className="text-[10px] text-slate-500">
                        Q:{String(ev.score_quality)} • P:{String(ev.score_deadline)} • D:{String(ev.score_documentation)}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                          ev.decision === 'APROVADO'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : ev.decision === 'APROVADO_COM_RESSALVA'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {String(ev.decision)}
                      </span>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {Number(ev.approved_for_use) === 1 ? 'Liberado para uso' : 'Uso bloqueado'}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Novo Provedor (§6.6) */}
      {provModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Cadastrar Provedor Externo (§6.6)</h3>
              <button onClick={() => setProvModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateProvider} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Razão Social / Nome *</label>
                  <input
                    required
                    value={provForm.name}
                    onChange={(e) => setProvForm({ ...provForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo de Provedor</label>
                  <select
                    value={provForm.provider_type}
                    onChange={(e) => setProvForm({ ...provForm, provider_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {PROVIDER_TYPES.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">CNPJ</label>
                  <input
                    value={provForm.cnpj}
                    onChange={(e) => setProvForm({ ...provForm, cnpj: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Código Acreditação (RBC / PEP / PMR)</label>
                  <input
                    value={provForm.accreditation_code}
                    onChange={(e) => setProvForm({ ...provForm, accreditation_code: e.target.value })}
                    placeholder="Ex.: CAL 0184"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Produtos / Serviços Providos (§6.6.3 a) *</label>
                <input
                  required
                  value={provForm.scope_services}
                  onChange={(e) => setProvForm({ ...provForm, scope_services: e.target.value })}
                  placeholder="Ex.: Calibração RBC de padrões de pressão e temperatura"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Critérios de Aceitação (§6.6.3 b)</label>
                <input
                  value={provForm.acceptance_criteria}
                  onChange={(e) => setProvForm({ ...provForm, acceptance_criteria: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Requisitos de Competência (§6.6.3 c)</label>
                <input
                  value={provForm.competence_requirements}
                  onChange={(e) => setProvForm({ ...provForm, competence_requirements: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Contato</label>
                  <input
                    value={provForm.contact_name}
                    onChange={(e) => setProvForm({ ...provForm, contact_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">E-mail</label>
                  <input
                    value={provForm.contact_email}
                    onChange={(e) => setProvForm({ ...provForm, contact_email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Próx. Reavaliação</label>
                  <input
                    type="date"
                    value={provForm.next_reevaluation_date}
                    onChange={(e) => setProvForm({ ...provForm, next_reevaluation_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setProvModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Salvar Provedor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Avaliação / Análise Crítica de Certificado RBC (§6.6.2 c) */}
      {evalModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Avaliação / Verificação de Recebimento (§6.6.2 b–d)
              </h3>
              <button onClick={() => setEvalModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleAddEvaluation} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Provedor Externo *</label>
                  <select
                    required
                    value={evalForm.provider_id}
                    onChange={(e) => setEvalForm({ ...evalForm, provider_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecione...</option>
                    {(data?.providers || []).map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        {String(p.code)} — {String(p.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo de Verificação</label>
                  <select
                    value={evalForm.eval_type}
                    onChange={(e) => setEvalForm({ ...evalForm, eval_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {PROVIDER_EVAL_TYPES.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    value={evalForm.eval_date}
                    onChange={(e) => setEvalForm({ ...evalForm, eval_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Certificado RBC / NF-e Ref.</label>
                  <input
                    value={evalForm.reference_doc}
                    onChange={(e) => setEvalForm({ ...evalForm, reference_doc: e.target.value })}
                    placeholder="Ex.: RBC-2026-0411"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Padrão do Lab. (opcional)</label>
                  <select
                    value={evalForm.standard_id}
                    onChange={(e) => setEvalForm({ ...evalForm, standard_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Nenhum</option>
                    {(data?.standards || []).map((s) => (
                      <option key={String(s.id)} value={String(s.id)}>
                        {String(s.tag)} — {String(s.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">O.S. Terceirizada (opcional)</label>
                  <select
                    value={evalForm.service_order_id}
                    onChange={(e) => setEvalForm({ ...evalForm, service_order_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Nenhuma</option>
                    {(data?.orders || []).map((o) => (
                      <option key={String(o.id)} value={String(o.id)}>
                        {String(o.number)} — {String(o.customer_trade_name || o.customer_name)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Qualidade (0–100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={evalForm.score_quality}
                    onChange={(e) => setEvalForm({ ...evalForm, score_quality: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prazo (0–100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={evalForm.score_deadline}
                    onChange={(e) => setEvalForm({ ...evalForm, score_deadline: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Documentação (0–100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={evalForm.score_documentation}
                    onChange={(e) => setEvalForm({ ...evalForm, score_documentation: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Decisão (§6.6.2 c)</label>
                  <select
                    value={evalForm.decision}
                    onChange={(e) =>
                      setEvalForm({
                        ...evalForm,
                        decision: e.target.value,
                        approved_for_use: e.target.value !== 'REPROVADO',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="APROVADO">Aprovado — Conforme requisitos</option>
                    <option value="APROVADO_COM_RESSALVA">Aprovado com ressalva</option>
                    <option value="REPROVADO">Reprovado — Bloquear uso</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-4 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={evalForm.approved_for_use}
                    onChange={(e) => setEvalForm({ ...evalForm, approved_for_use: e.target.checked })}
                  />
                  <span>Liberado para uso no laboratório</span>
                </label>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Análise Crítica / Ações Decorrentes (§6.6.2 d)
                </label>
                <textarea
                  rows={2}
                  value={evalForm.actions_taken}
                  onChange={(e) => setEvalForm({ ...evalForm, actions_taken: e.target.value })}
                  placeholder="Ex.: Incertezas e fatores de correção conferidos contra EMA do padrão; liberado para uso."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEvalModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Registrar Avaliação §6.6.2
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
