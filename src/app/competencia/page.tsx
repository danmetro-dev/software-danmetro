'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  UserCheck,
  GraduationCap,
  Plus,
  X,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Clock,
  Ban,
  RotateCcw,
} from 'lucide-react';
import {
  SECTORS,
  TRAINING_RECORD_TYPES,
  EFFICACY_STATUSES,
} from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';
import { useAuth } from '@/components/AuthProvider';

export default function CompetenciaPage() {
  const { can } = useAuth();
  const canManage = can('competence:manage');

  const [tab, setTab] = useState<'matriz' | 'treinamentos'>('matriz');
  const [filterUserId, setFilterUserId] = useState('');
  const [filterSector, setFilterSector] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [data, setData] = useState<{
    users: Array<Record<string, unknown>>;
    authorizations: Array<Record<string, unknown>>;
    trainings: Array<Record<string, unknown>>;
    procedures: Array<Record<string, unknown>>;
    summary: {
      totalUsers: number;
      activeAuthorizations: number;
      authorizedSignatories: number;
      expiringOrExpiredAuths: number;
      expiredAuths: number;
      totalTrainings: number;
      pendingTrainings: number;
    };
  } | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [trainModalOpen, setTrainModalOpen] = useState(false);

  const [authForm, setAuthForm] = useState({
    user_id: '',
    sector: 'Temperatura e Umidade',
    procedure_code: '',
    can_execute: true,
    can_develop_validate: false,
    can_analyze_conformity: true,
    can_opinions: false,
    can_authorize_results: false,
    registry_code: '',
    authorized_at: new Date().toISOString().slice(0, 10),
    valid_until: '',
    notes: '',
  });

  const [trainForm, setTrainForm] = useState({
    user_id: '',
    record_type: 'TREINAMENTO',
    title: '',
    provider: 'Interno Danmetro',
    sector: 'Temperatura e Umidade',
    procedure_code: '',
    completed_date: new Date().toISOString().slice(0, 10),
    valid_until: '',
    hours: '8',
    efficacy_status: 'EFICAZ',
    efficacy_notes: '',
    certificate_ref: '',
  });

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (filterUserId) sp.set('userId', filterUserId);
    if (filterSector) sp.set('sector', filterSector);
    const res = await fetch(`/api/competence?${sp.toString()}`);
    if (res.ok) setData(await res.json());
  }, [filterUserId, filterSector]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/competence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_authorization',
        ...authForm,
        user_id: Number(authForm.user_id),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao conceder autorização.');
      return;
    }
    setAuthModalOpen(false);
    setAuthForm({
      user_id: '',
      sector: 'Temperatura e Umidade',
      procedure_code: '',
      can_execute: true,
      can_develop_validate: false,
      can_analyze_conformity: true,
      can_opinions: false,
      can_authorize_results: false,
      registry_code: '',
      authorized_at: new Date().toISOString().slice(0, 10),
      valid_until: '',
      notes: '',
    });
    showNotice('success', 'Autorização (§6.2.6) registrada e já ativa nas travas de O.S. e Certificados!');
    load();
  };

  const handleToggleAuthStatus = async (id: number, currentStatus: string) => {
    const nextStatus = currentStatus === 'ATIVA' ? 'SUSPENSA' : 'ATIVA';
    const res = await fetch('/api/competence', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_authorization', id, status: nextStatus }),
    });
    if (res.ok) {
      showNotice(
        nextStatus === 'ATIVA' ? 'success' : 'error',
        nextStatus === 'ATIVA'
          ? 'Autorização reativada na Matriz de Competência.'
          : 'Autorização suspensa — colaborador bloqueado para este escopo (§6.2.6).'
      );
      load();
    }
  };

  const handleCreateTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/competence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_training',
        ...trainForm,
        user_id: Number(trainForm.user_id),
        hours: Number(trainForm.hours || 0),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao registrar treinamento/monitoramento.');
      return;
    }
    setTrainModalOpen(false);
    setTrainForm({
      user_id: '',
      record_type: 'TREINAMENTO',
      title: '',
      provider: 'Interno Danmetro',
      sector: 'Temperatura e Umidade',
      procedure_code: '',
      completed_date: new Date().toISOString().slice(0, 10),
      valid_until: '',
      hours: '8',
      efficacy_status: 'EFICAZ',
      efficacy_notes: '',
      certificate_ref: '',
    });
    showNotice('success', 'Registro de qualificação/treinamento (§6.2.5) salvo na trilha de auditoria!');
    load();
  };

  const handleTrainingEfficacy = async (id: number, efficacy_status: string) => {
    const res = await fetch('/api/competence', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_training', id, efficacy_status }),
    });
    if (res.ok) {
      showNotice('success', `Eficácia atualizada para ${efficacy_status}.`);
      load();
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  const capPill = (enabled: boolean, label: string, highlight = false) => (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
        enabled
          ? highlight
            ? 'bg-slate-900 text-[#edb94f] border-slate-800'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-slate-50 text-slate-300 border-slate-100 line-through'
      }`}
    >
      {enabled ? <CheckCircle2 className="w-2.5 h-2.5" /> : null}
      {label}
    </span>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <UserCheck className="w-6 h-6 text-[#cf8415]" />
            Competência, Treinamentos & Autorização de Pessoal (ISO/IEC 17025 §6.2)
          </h1>
          <p className="text-sm text-slate-500">
            Matriz viva conectada às O.S. e à emissão de Certificados: valida automaticamente escopo, opiniões (§7.8.7) e signatários autorizados (§6.2.6).
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTrainModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800"
            >
              <GraduationCap className="w-4 h-4 text-[#cf8415]" />
              Registrar Treinamento / Monitoramento
            </button>
            <button
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
            >
              <Plus className="w-4 h-4 text-[#edb94f]" />
              Nova Autorização (§6.2.6)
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

      {/* KPIs */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Autorizações Ativas</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{data.summary.activeAuthorizations}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Em {data.summary.totalUsers} colaboradores ativos
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Signatários (§6.2.6 c)</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1 flex items-center gap-1.5">
              {data.summary.authorizedSignatories}
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Habilitados p/ liberar certificados</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Validade de Autorizações</div>
            <div
              className={`text-2xl font-bold mt-1 flex items-center gap-1.5 ${
                data.summary.expiredAuths > 0
                  ? 'text-rose-600'
                  : data.summary.expiringOrExpiredAuths > 0
                  ? 'text-amber-600'
                  : 'text-slate-900'
              }`}
            >
              {data.summary.expiringOrExpiredAuths}
              <Clock className="w-4 h-4" />
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.summary.expiredAuths} vencida(s) / próximas 30 dias
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Registros §6.2.5</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{data.summary.totalTrainings}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.summary.pendingTrainings} avaliação(ões) de eficácia pendente(s)
            </div>
          </div>
        </div>
      )}

      {/* Tabs & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 w-fit">
          <button
            onClick={() => setTab('matriz')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
              tab === 'matriz' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Matriz de Autorizações (§6.2.6)
          </button>
          <button
            onClick={() => setTab('treinamentos')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
              tab === 'treinamentos' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Treinamentos, Supervisão & Monitoramento (§6.2.5)
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={filterUserId}
            onChange={(e) => setFilterUserId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="">Todos os colaboradores</option>
            {(data?.users || []).map((u) => (
              <option key={String(u.id)} value={String(u.id)}>
                {String(u.name)} ({String(u.role)})
              </option>
            ))}
          </select>
          <select
            value={filterSector}
            onChange={(e) => setFilterSector(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="">Todos os setores</option>
            {SECTORS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tab === 'matriz' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Colaborador / Registro</th>
                  <th className="px-4 py-3">Escopo (Setor / PTD)</th>
                  <th className="px-4 py-3">Atividades Autorizadas (§6.2.6)</th>
                  <th className="px-4 py-3">Vigência</th>
                  <th className="px-4 py-3">Status</th>
                  {canManage && <th className="px-4 py-3 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.authorizations || []).map((a) => {
                  const vu = a.valid_until ? String(a.valid_until).slice(0, 10) : null;
                  const isExpired = Boolean(vu && vu < today);
                  const isActive = a.status === 'ATIVA';
                  return (
                    <tr key={String(a.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{String(a.user_name)}</div>
                        <div className="text-[11px] text-slate-500">
                          {String(a.user_job_title || a.user_role)}
                          {Boolean(a.registry_code) && (
                            <span className="ml-1.5 font-mono text-[#b06510] font-semibold">
                              • {String(a.registry_code)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold text-[11px]">
                          {String(a.sector) === 'TODOS' ? 'Escopo Global (Todos)' : String(a.sector)}
                        </span>
                        {Boolean(a.procedure_code) && (
                          <div className="font-mono text-[10px] text-[#b06510] font-semibold mt-1">
                            {String(a.procedure_code)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {capPill(Number(a.can_execute) === 1, 'Executar')}
                          {capPill(Number(a.can_develop_validate) === 1, 'Métodos (a)')}
                          {capPill(Number(a.can_analyze_conformity) === 1, 'Conformidade (b)')}
                          {capPill(Number(a.can_opinions) === 1, 'Opiniões (§7.8.7)')}
                          {capPill(Number(a.can_authorize_results) === 1, 'Signatário (c)', true)}
                        </div>
                        {Boolean(a.notes) && (
                          <div className="text-[10px] text-slate-400 mt-1 max-w-md">{String(a.notes)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px]">
                        <div className="text-slate-600">Desde: {formatDateBR(String(a.authorized_at))}</div>
                        <div className={isExpired ? 'text-rose-600 font-bold' : 'text-slate-700 font-medium'}>
                          {vu ? `Até: ${formatDateBR(vu)}${isExpired ? ' (VENCIDA)' : ''}` : 'Sem vencimento'}
                        </div>
                        <div className="text-[10px] text-slate-400">Por: {String(a.authorized_by)}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            isActive && !isExpired
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : isActive && isExpired
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isActive && isExpired ? 'VENCIDA' : String(a.status)}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => handleToggleAuthStatus(Number(a.id), String(a.status))}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                              isActive
                                ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {isActive ? (
                              <>
                                <Ban className="w-3 h-3" /> Suspender
                              </>
                            ) : (
                              <>
                                <RotateCcw className="w-3 h-3" /> Reativar
                              </>
                            )}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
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
                  <th className="px-4 py-3">Colaborador / Tipo</th>
                  <th className="px-4 py-3">Tema / Escopo</th>
                  <th className="px-4 py-3">Instituição / Carga</th>
                  <th className="px-4 py-3">Data / Validade</th>
                  <th className="px-4 py-3">Eficácia (§6.2.5)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.trainings || []).map((t) => {
                  const eff =
                    EFFICACY_STATUSES.find((e) => e.code === t.efficacy_status) || EFFICACY_STATUSES[0];
                  const typeLbl =
                    TRAINING_RECORD_TYPES.find((r) => r.code === t.record_type)?.label ||
                    String(t.record_type);
                  return (
                    <tr key={String(t.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{String(t.user_name)}</div>
                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {typeLbl}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{String(t.title)}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.sector ? String(t.sector) : 'Geral'}
                          {Boolean(t.procedure_code) && ` • ${String(t.procedure_code)}`}
                          {Boolean(t.certificate_ref) && ` • Ref: ${String(t.certificate_ref)}`}
                        </div>
                        {Boolean(t.efficacy_notes) && (
                          <div className="text-[10px] text-slate-500 mt-0.5 italic">
                            Avaliação: {String(t.efficacy_notes)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{String(t.provider || '—')}</div>
                        <div className="text-[11px] text-slate-400">{String(t.hours || 0)}h</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        <div>Realizado: {formatDateBR(String(t.completed_date))}</div>
                        {Boolean(t.valid_until) && (
                          <div className="text-[11px] text-slate-500">
                            Reciclagem: {formatDateBR(String(t.valid_until))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {canManage ? (
                          <select
                            value={String(t.efficacy_status)}
                            onChange={(e) => handleTrainingEfficacy(Number(t.id), e.target.value)}
                            className={`px-2 py-1 rounded-full border text-[11px] font-bold ${eff.color}`}
                          >
                            {EFFICACY_STATUSES.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${eff.color}`}>
                            {eff.label}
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

      {/* Modal: Nova Autorização (§6.2.6) */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Conceder Autorização Técnica (§6.2.6)
              </h3>
              <button onClick={() => setAuthModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateAuth} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Colaborador *</label>
                  <select
                    required
                    value={authForm.user_id}
                    onChange={(e) => setAuthForm({ ...authForm, user_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecione...</option>
                    {(data?.users || []).map((u) => (
                      <option key={String(u.id)} value={String(u.id)}>
                        {String(u.name)} ({String(u.role)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Setor / Grandeza *</label>
                  <select
                    required
                    value={authForm.sector}
                    onChange={(e) => setAuthForm({ ...authForm, sector: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="TODOS">TODOS (Escopo Global do Laboratório)</option>
                    {SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Procedimento Específico (opcional)
                  </label>
                  <select
                    value={authForm.procedure_code}
                    onChange={(e) => setAuthForm({ ...authForm, procedure_code: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Todos os procedimentos do setor</option>
                    {(data?.procedures || []).map((p) => (
                      <option key={String(p.id)} value={String(p.code)}>
                        {String(p.code)} Rev.{String(p.revision)} — {String(p.title)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Registro Profissional / Credencial
                  </label>
                  <input
                    value={authForm.registry_code}
                    onChange={(e) => setAuthForm({ ...authForm, registry_code: e.target.value })}
                    placeholder="Ex.: RT-001 / CRT-03 / CREA"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data da Autorização</label>
                  <input
                    type="date"
                    value={authForm.authorized_at}
                    onChange={(e) => setAuthForm({ ...authForm, authorized_at: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Validade / Próxima Reavaliação
                  </label>
                  <input
                    type="date"
                    value={authForm.valid_until}
                    onChange={(e) => setAuthForm({ ...authForm, valid_until: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-800 text-[11px] uppercase">
                  Atividades Autorizadas — ISO/IEC 17025:2017 §6.2.6
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={authForm.can_execute}
                    onChange={(e) => setAuthForm({ ...authForm, can_execute: e.target.checked })}
                  />
                  <span>Executar calibrações/ensaios e preencher Folha de Coleta (§7.5)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={authForm.can_develop_validate}
                    onChange={(e) => setAuthForm({ ...authForm, can_develop_validate: e.target.checked })}
                  />
                  <span>Desenvolver, modificar, verificar e validar métodos (§6.2.6 a)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={authForm.can_analyze_conformity}
                    onChange={(e) => setAuthForm({ ...authForm, can_analyze_conformity: e.target.checked })}
                  />
                  <span>Analisar resultados e declarar conformidade (§6.2.6 b)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={authForm.can_opinions}
                    onChange={(e) => setAuthForm({ ...authForm, can_opinions: e.target.checked })}
                  />
                  <span>Emitir opiniões e interpretações em certificados (§6.2.6 b / §7.8.7.1)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-900">
                  <input
                    type="checkbox"
                    checked={authForm.can_authorize_results}
                    onChange={(e) => setAuthForm({ ...authForm, can_authorize_results: e.target.checked })}
                  />
                  <span>Signatário Autorizado: análise crítica e liberação/emissão de certificados (§6.2.6 c)</span>
                </label>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações / Restrições</label>
                <textarea
                  rows={2}
                  value={authForm.notes}
                  onChange={(e) => setAuthForm({ ...authForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Salvar Autorização
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar Treinamento / Supervisão / Monitoramento (§6.2.5) */}
      {trainModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Registrar Formação, Treinamento ou Monitoramento (§6.2.5)
              </h3>
              <button onClick={() => setTrainModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateTraining} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Colaborador *</label>
                  <select
                    required
                    value={trainForm.user_id}
                    onChange={(e) => setTrainForm({ ...trainForm, user_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecione...</option>
                    {(data?.users || []).map((u) => (
                      <option key={String(u.id)} value={String(u.id)}>
                        {String(u.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo de Registro</label>
                  <select
                    value={trainForm.record_type}
                    onChange={(e) => setTrainForm({ ...trainForm, record_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {TRAINING_RECORD_TYPES.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Título / Descrição *</label>
                <input
                  required
                  value={trainForm.title}
                  onChange={(e) => setTrainForm({ ...trainForm, title: e.target.value })}
                  placeholder="Ex.: Cálculo de Incerteza GUM em Temperatura / Supervisão PTD-012"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Instrutor / Instituição</label>
                  <input
                    value={trainForm.provider}
                    onChange={(e) => setTrainForm({ ...trainForm, provider: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Setor</label>
                  <select
                    value={trainForm.sector}
                    onChange={(e) => setTrainForm({ ...trainForm, sector: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="TODOS">Geral / SGQ</option>
                    {SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Carga Horária (h)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={trainForm.hours}
                    onChange={(e) => setTrainForm({ ...trainForm, hours: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data Realização</label>
                  <input
                    type="date"
                    value={trainForm.completed_date}
                    onChange={(e) => setTrainForm({ ...trainForm, completed_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Validade / Reciclagem</label>
                  <input
                    type="date"
                    value={trainForm.valid_until}
                    onChange={(e) => setTrainForm({ ...trainForm, valid_until: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Eficácia</label>
                  <select
                    value={trainForm.efficacy_status}
                    onChange={(e) => setTrainForm({ ...trainForm, efficacy_status: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {EFFICACY_STATUSES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nº Certificado / Evidência</label>
                  <input
                    value={trainForm.certificate_ref}
                    onChange={(e) => setTrainForm({ ...trainForm, certificate_ref: e.target.value })}
                    placeholder="Ex.: TR-DM-26-05"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Procedimento Vinculado</label>
                  <input
                    value={trainForm.procedure_code}
                    onChange={(e) => setTrainForm({ ...trainForm, procedure_code: e.target.value })}
                    placeholder="Ex.: PTD-012"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Evidência de Eficácia / Parecer</label>
                <textarea
                  rows={2}
                  value={trainForm.efficacy_notes}
                  onChange={(e) => setTrainForm({ ...trainForm, efficacy_notes: e.target.value })}
                  placeholder="Ex.: Calibração supervisionada com |En| = 0,21..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTrainModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Gravar Registro §6.2.5
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
