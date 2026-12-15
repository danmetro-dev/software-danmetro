'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  TrendingUp,
  Plus,
  X,
  CheckCircle2,
  AlertTriangle,
  Activity,
  Award,
  CalendarCheck2,
  ShieldAlert,
} from 'lucide-react';
import { SECTORS, VALIDITY_METHOD_TYPES } from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';
import { parsePtNumber } from '@/lib/gum';
import { useAuth } from '@/components/AuthProvider';

function ControlChartSvg({
  checks,
}: {
  checks: Array<Record<string, unknown>>;
}) {
  if (checks.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
        Nenhum ponto registrado na Carta de Controle para este padrão. Lance a primeira leitura abaixo (§7.7.1 d).
      </div>
    );
  }

  const values = checks.map((c) => Number(c.mean_value ?? 0));
  const lics = checks
    .map((c) => (c.limit_lower != null ? Number(c.limit_lower) : null))
    .filter((v): v is number => v !== null);
  const lscs = checks
    .map((c) => (c.limit_upper != null ? Number(c.limit_upper) : null))
    .filter((v): v is number => v !== null);

  const lic = lics.length > 0 ? lics[lics.length - 1] : null;
  const lsc = lscs.length > 0 ? lscs[lscs.length - 1] : null;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;

  const allY = [...values, ...(lic !== null ? [lic] : []), ...(lsc !== null ? [lsc] : []), avg];
  const rawMin = Math.min(...allY);
  const rawMax = Math.max(...allY);
  const pad = rawMax === rawMin ? Math.max(Math.abs(rawMax) * 0.1, 0.05) : (rawMax - rawMin) * 0.2;
  const minY = rawMin - pad;
  const maxY = rawMax + pad;

  const W = 720;
  const H = 240;
  const padL = 62;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const mapX = (i: number) =>
    checks.length === 1 ? padL + plotW / 2 : padL + (i / (checks.length - 1)) * plotW;
  const mapY = (v: number) => padT + ((maxY - v) / (maxY - minY)) * plotH;

  const polyPoints = checks.map((c, i) => `${mapX(i).toFixed(1)},${mapY(Number(c.mean_value ?? 0)).toFixed(1)}`).join(' ');

  const warnUpper =
    lic !== null && lsc !== null ? (lic + lsc) / 2 + ((lsc - lic) / 2) * 0.8 : null;
  const warnLower =
    lic !== null && lsc !== null ? (lic + lsc) / 2 - ((lsc - lic) / 2) * 0.8 : null;

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[540px] h-auto select-none">
        {/* Background plot */}
        <rect x={padL} y={padT} width={plotW} height={plotH} fill="#f8fafc" stroke="#e2e8f0" rx={6} />

        {/* Alert zone bands (80% of limits) */}
        {warnUpper !== null && lsc !== null && (
          <rect
            x={padL}
            y={mapY(lsc)}
            width={plotW}
            height={Math.max(0, mapY(warnUpper) - mapY(lsc))}
            fill="#fef3c7"
            opacity={0.55}
          />
        )}
        {warnLower !== null && lic !== null && (
          <rect
            x={padL}
            y={mapY(warnLower)}
            width={plotW}
            height={Math.max(0, mapY(lic) - mapY(warnLower))}
            fill="#fef3c7"
            opacity={0.55}
          />
        )}

        {/* LSC line */}
        {lsc !== null && (
          <>
            <line
              x1={padL}
              x2={W - padR}
              y1={mapY(lsc)}
              y2={mapY(lsc)}
              stroke="#e11d48"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
            <text x={padL - 6} y={mapY(lsc) + 3} textAnchor="end" fontSize={10} fill="#be123c" fontWeight={700}>
              LSC {lsc}
            </text>
          </>
        )}

        {/* LIC line */}
        {lic !== null && (
          <>
            <line
              x1={padL}
              x2={W - padR}
              y1={mapY(lic)}
              y2={mapY(lic)}
              stroke="#e11d48"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
            <text x={padL - 6} y={mapY(lic) + 3} textAnchor="end" fontSize={10} fill="#be123c" fontWeight={700}>
              LIC {lic}
            </text>
          </>
        )}

        {/* Mean line */}
        <line
          x1={padL}
          x2={W - padR}
          y1={mapY(avg)}
          y2={mapY(avg)}
          stroke="#64748b"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        <text x={padL - 6} y={mapY(avg) + 3} textAnchor="end" fontSize={10} fill="#475569">
          x̄ {avg.toFixed(3)}
        </text>

        {/* Trend polyline */}
        <polyline fill="none" stroke="#0f172a" strokeWidth={2} points={polyPoints} />

        {/* Points */}
        {checks.map((c, i) => {
          const val = Number(c.mean_value ?? 0);
          const cx = mapX(i);
          const cy = mapY(val);
          const fill =
            c.result === 'NAO_CONFORME'
              ? '#e11d48'
              : c.result === 'ALERTA'
              ? '#d97706'
              : '#059669';
          return (
            <g key={String(c.id)}>
              <circle cx={cx} cy={cy} r={5} fill={fill} stroke="#ffffff" strokeWidth={1.5}>
                <title>
                  {formatDateBR(String(c.check_date))} — Média: {val} ({String(c.result)}) — {String(c.notes || '')}
                </title>
              </circle>
              <text x={cx} y={cy - 9} textAnchor="middle" fontSize={9.5} fill="#0f172a" fontWeight={600}>
                {val}
              </text>
              <text x={cx} y={H - 12} textAnchor="middle" fontSize={9.5} fill="#64748b">
                {formatDateBR(String(c.check_date)).slice(0, 5)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function ValidadePage() {
  const { can } = useAuth();
  const canManage = can('validity:manage');

  const [tab, setTab] = useState<'cartas' | 'ep' | 'plano'>('cartas');
  const [selectedStdId, setSelectedStdId] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [data, setData] = useState<{
    standards: Array<Record<string, unknown>>;
    controlChecks: Array<Record<string, unknown>>;
    proficiencyTests: Array<Record<string, unknown>>;
    plans: Array<Record<string, unknown>>;
    providers: Array<Record<string, unknown>>;
    summary: {
      totalChecks: number;
      outOfLimitChecks: number;
      totalEp: number;
      unsatisfactoryEp: number;
      satisfactoryRate: number;
      activePlans: number;
      overduePlans: number;
    };
  } | null>(null);

  const [epModalOpen, setEpModalOpen] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);

  const [pointForm, setPointForm] = useState({
    check_date: new Date().toISOString().slice(0, 10),
    reference_used: '',
    readings_text: '',
    limit_lower: '',
    limit_upper: '',
    notes: '',
  });

  const [epForm, setEpForm] = useState({
    program_name: '',
    comparison_type: 'ENSAIO_PROFICIENCIA',
    provider_id: '',
    provider_name: '',
    sector: 'Temperatura e Umidade',
    measurand: '',
    unit: '°C',
    round_date: new Date().toISOString().slice(0, 10),
    lab_value: '',
    lab_uncertainty: '',
    ref_value: '',
    ref_uncertainty: '',
    z_score: '',
    action_plan: '',
    auto_open_fnc: true,
    notes: '',
  });

  const [planForm, setPlanForm] = useState({
    year: String(new Date().getFullYear()),
    sector: 'Temperatura e Umidade',
    method_type: 'CARTA_CONTROLE',
    title: '',
    standard_id: '',
    frequency: 'Mensal',
    acceptance_criteria: 'Dentro dos limites da carta de controle / |En| ≤ 1,00',
    next_due_date: '',
    notes: '',
  });

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  };

  const load = useCallback(async () => {
    const res = await fetch('/api/validity');
    if (!res.ok) return;
    const json = await res.json();
    setData(json);
    if (!selectedStdId && json.standards?.length > 0) {
      // Prefer a standard that already has checks for immediate chart visibility
      const firstWithCheck = json.controlChecks?.[0]?.standard_id;
      setSelectedStdId(String(firstWithCheck || json.standards[0].id));
    }
  }, [selectedStdId]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredChecks = useMemo(() => {
    if (!data) return [];
    if (!selectedStdId) return data.controlChecks;
    return data.controlChecks.filter((c) => String(c.standard_id) === selectedStdId);
  }, [data, selectedStdId]);

  // Pre-fill limits when switching standard
  useEffect(() => {
    if (filteredChecks.length > 0) {
      const last = filteredChecks[filteredChecks.length - 1];
      setPointForm((prev) => ({
        ...prev,
        reference_used: String(last.reference_used || ''),
        limit_lower: last.limit_lower != null ? String(last.limit_lower) : '',
        limit_upper: last.limit_upper != null ? String(last.limit_upper) : '',
      }));
    } else {
      setPointForm((prev) => ({
        ...prev,
        reference_used: '',
        limit_lower: '',
        limit_upper: '',
      }));
    }
  }, [selectedStdId, filteredChecks]);

  // Live preview of En inside EP modal
  const liveEn = useMemo(() => {
    const xl = parsePtNumber(epForm.lab_value);
    const ul = parsePtNumber(epForm.lab_uncertainty);
    const xr = parsePtNumber(epForm.ref_value);
    const ur = parsePtNumber(epForm.ref_uncertainty);
    if (xl === null || ul === null || xr === null || ur === null) return null;
    const denom = Math.sqrt(Math.max(0, ul) ** 2 + Math.max(0, ur) ** 2);
    if (denom <= 0) return null;
    const en = Math.round(((xl - xr) / denom) * 100) / 100;
    return { en, ok: Math.abs(en) <= 1.0 };
  }, [epForm.lab_value, epForm.lab_uncertainty, epForm.ref_value, epForm.ref_uncertainty]);

  const handleAddControlPoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStdId) return;
    const res = await fetch('/api/validity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_control_point',
        standard_id: Number(selectedStdId),
        ...pointForm,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao gravar ponto na carta de controle.');
      return;
    }
    setPointForm((prev) => ({ ...prev, readings_text: '', notes: '' }));
    showNotice(
      json.result === 'CONFORME' ? 'success' : 'error',
      `Ponto gravado na Carta de Controle (§7.7.1 d): média ${Number(json.mean).toFixed(4)} → ${json.result}.`
    );
    load();
  };

  const handleCreateEp = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/validity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_proficiency_test',
        ...epForm,
        provider_id: epForm.provider_id ? Number(epForm.provider_id) : null,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao registrar Ensaio de Proficiência.');
      return;
    }
    setEpModalOpen(false);
    setEpForm({
      program_name: '',
      comparison_type: 'ENSAIO_PROFICIENCIA',
      provider_id: '',
      provider_name: '',
      sector: 'Temperatura e Umidade',
      measurand: '',
      unit: '°C',
      round_date: new Date().toISOString().slice(0, 10),
      lab_value: '',
      lab_uncertainty: '',
      ref_value: '',
      ref_uncertainty: '',
      z_score: '',
      action_plan: '',
      auto_open_fnc: true,
      notes: '',
    });
    showNotice(
      json.result === 'INSATISFATORIO' ? 'error' : 'success',
      `Rodada ${json.code} registrada: En = ${json.en} (${json.result})${
        json.fncNumber ? ` • FNC ${json.fncNumber} aberta automaticamente (§7.7.3)!` : ''
      }`
    );
    load();
  };

  const handleOpenFncFromEp = async (epId: number) => {
    const res = await fetch('/api/validity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'open_fnc_from_ep', proficiency_test_id: epId }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Não foi possível abrir FNC.');
      return;
    }
    showNotice('error', `FNC ${json.fncNumber} aberta e vinculada ao EP insatisfatório (§7.7.3 / §7.10)!`);
    load();
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/validity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_plan',
        ...planForm,
        year: Number(planForm.year),
        standard_id: planForm.standard_id ? Number(planForm.standard_id) : null,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao adicionar atividade ao plano.');
      return;
    }
    setPlanModalOpen(false);
    setPlanForm({
      year: String(new Date().getFullYear()),
      sector: 'Temperatura e Umidade',
      method_type: 'CARTA_CONTROLE',
      title: '',
      standard_id: '',
      frequency: 'Mensal',
      acceptance_criteria: 'Dentro dos limites da carta de controle / |En| ≤ 1,00',
      next_due_date: '',
      notes: '',
    });
    showNotice('success', `Atividade ${json.code} incluída no Plano de Garantia da Validade (§7.7.1)!`);
    load();
  };

  const handleMarkPlanStatus = async (planId: number, last_status: string) => {
    const res = await fetch('/api/validity', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: planId, last_status }),
    });
    if (res.ok) {
      showNotice('success', `Status da atividade atualizado para ${last_status}.`);
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <TrendingUp className="w-6 h-6 text-[#cf8415]" />
            Garantia da Validade, Cartas de Controle & EP (ISO/IEC 17025 §7.7)
          </h1>
          <p className="text-sm text-slate-500">
            Monitoramento estatístico de tendências em padrões de referência, cálculo automático de Erro Normalizado (En) em Ensaios de Proficiência e abertura de FNC (§7.7.3).
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setPlanModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800"
            >
              <CalendarCheck2 className="w-4 h-4 text-[#cf8415]" />
              Nova Atividade no Plano
            </button>
            <button
              onClick={() => setEpModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
            >
              <Plus className="w-4 h-4 text-[#edb94f]" />
              Registrar EP / Interlab (§7.7.2)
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
            <div className="text-[11px] font-semibold uppercase text-slate-400">Desempenho em EP (§7.7.2)</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{data.summary.satisfactoryRate}%</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.summary.totalEp - data.summary.unsatisfactoryEp} de {data.summary.totalEp} satisfatórios (|En| ≤ 1)
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">EP Fora do Critério</div>
            <div
              className={`text-2xl font-bold mt-1 ${
                data.summary.unsatisfactoryEp > 0 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {data.summary.unsatisfactoryEp}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">|En| &gt; 1,00 — requer ação §7.7.3</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Pontos Carta de Controle</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{data.summary.totalChecks}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.summary.outOfLimitChecks} em alerta ou fora do limite
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Plano Anual (§7.7.1)</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{data.summary.activePlans}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.summary.overduePlans} atividade(s) atrasada(s)
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        <button
          onClick={() => setTab('cartas')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'cartas' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          Cartas de Controle (§7.7.1 d)
        </button>
        <button
          onClick={() => setTab('ep')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'ep' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          Ensaios de Proficiência & En (§7.7.2)
        </button>
        <button
          onClick={() => setTab('plano')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'plano' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          Plano de Monitoramento (§7.7.1)
        </button>
      </div>

      {/* TAB 1: CARTAS DE CONTROLE */}
      {tab === 'cartas' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#cf8415]" />
                <h2 className="text-sm font-bold text-slate-900">
                  Gráfico de Tendência — Padrão de Referência / Checagem Intermediária
                </h2>
              </div>
              <select
                value={selectedStdId}
                onChange={(e) => setSelectedStdId(e.target.value)}
                className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
              >
                {(data?.standards || []).map((s) => (
                  <option key={String(s.id)} value={String(s.id)}>
                    {String(s.tag)} — {String(s.name)} ({String(s.sector)})
                  </option>
                ))}
              </select>
            </div>

            <ControlChartSvg checks={filteredChecks} />

            <div className="flex items-center gap-4 text-[11px] text-slate-500 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" /> Conforme
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-600" /> Alerta (≥ 80% do limite)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Fora do Limite (LSC / LIC)
              </span>
              <span className="text-slate-400">
                Sincronizado automaticamente com as Checagens Intermediárias em Agenda & Padrões (zero retrabalho).
              </span>
            </div>
          </div>

          {canManage && selectedStdId && (
            <form
              onSubmit={handleAddControlPoint}
              className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs"
            >
              <div className="font-bold text-slate-900">
                Lançar Novo Ponto na Carta de Controle (§7.7.1 d / §6.4.10)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Data</label>
                  <input
                    type="date"
                    value={pointForm.check_date}
                    onChange={(e) => setPointForm({ ...pointForm, check_date: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Leituras (separadas por espaço) *</label>
                  <input
                    required
                    value={pointForm.readings_text}
                    onChange={(e) => setPointForm({ ...pointForm, readings_text: e.target.value })}
                    placeholder="Ex.: 0,02 0,03 0,02"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">LIC (Limite Inf.)</label>
                  <input
                    value={pointForm.limit_lower}
                    onChange={(e) => setPointForm({ ...pointForm, limit_lower: e.target.value })}
                    placeholder="-0,05"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">LSC (Limite Sup.)</label>
                  <input
                    value={pointForm.limit_upper}
                    onChange={(e) => setPointForm({ ...pointForm, limit_upper: e.target.value })}
                    placeholder="0,05"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                  >
                    + Plotar Ponto
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={pointForm.reference_used}
                  onChange={(e) => setPointForm({ ...pointForm, reference_used: e.target.value })}
                  placeholder="Referência / Ponto de checagem (ex.: Banho ponto de gelo 0,00 °C)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
                <input
                  value={pointForm.notes}
                  onChange={(e) => setPointForm({ ...pointForm, notes: e.target.value })}
                  placeholder="Observações de tendência ou estabilidade..."
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: ENSAIOS DE PROFICIÊNCIA & INTERLABORATORIAIS (§7.7.2) */}
      {tab === 'ep' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Rodada / Programa</th>
                  <th className="px-4 py-3">Grandeza / Mensurando</th>
                  <th className="px-4 py-3">Lab (x ± U) vs. Ref (x ± U)</th>
                  <th className="px-4 py-3">Erro Normalizado (En)</th>
                  <th className="px-4 py-3">Resultado & Ação (§7.7.3)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.proficiencyTests || []).map((ep) => {
                  const en = Number(ep.en_value || 0);
                  const absEn = Math.abs(en);
                  const isOk = ep.result === 'SATISFATORIO';
                  const pct = Math.min(100, Math.max(0, ((en + 1.5) / 3.0) * 100));
                  return (
                    <tr key={String(ep.id)} className={isOk ? 'hover:bg-slate-50/70' : 'bg-rose-50/40'}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900">{String(ep.code)}</span>
                          <span className="text-[10px] text-slate-400">{formatDateBR(String(ep.round_date))}</span>
                        </div>
                        <div className="font-semibold text-slate-800 mt-0.5 max-w-xs">{String(ep.program_name)}</div>
                        <div className="text-[10px] text-slate-500">{String(ep.provider_name)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                          {String(ep.sector)}
                        </span>
                        <div className="text-slate-700 mt-1">{String(ep.measurand)}</div>
                        <div className="text-[10px] text-slate-400">Resp.: {String(ep.responsible_name)}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                        <div className="text-slate-900">
                          Lab: <strong>{String(ep.lab_value)}</strong> ± {String(ep.lab_uncertainty)} {String(ep.unit)}
                        </div>
                        <div className="text-slate-500">
                          Ref: <strong>{String(ep.ref_value)}</strong> ± {String(ep.ref_uncertainty)} {String(ep.unit)}
                        </div>
                      </td>
                      <td className="px-4 py-3 min-w-[160px]">
                        <div className="flex items-center justify-between font-mono text-xs font-bold">
                          <span className={isOk ? 'text-emerald-700' : 'text-rose-700'}>
                            En = {en >= 0 ? `+${en.toFixed(2)}` : en.toFixed(2)}
                          </span>
                          {ep.z_score != null && (
                            <span className="text-[10px] text-slate-400">z = {String(ep.z_score)}</span>
                          )}
                        </div>
                        <div className="relative h-2 rounded-full bg-rose-100 mt-1.5 overflow-hidden">
                          {/* Safe zone [-1, +1] inside [-1.5, +1.5] = 16.7% to 83.3% */}
                          <div className="absolute inset-y-0 left-[16.7%] right-[16.7%] bg-emerald-200" />
                          <div
                            className={`absolute top-0 bottom-0 w-2 -ml-1 rounded-full ${
                              isOk ? 'bg-emerald-700' : 'bg-rose-700'
                            }`}
                            style={{ left: `${pct}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[9px] text-slate-400 mt-0.5 font-mono">
                          <span>-1.5</span>
                          <span>-1</span>
                          <span>0</span>
                          <span>+1</span>
                          <span>+1.5</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            isOk
                              ? absEn >= 0.8
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-300'
                          }`}
                        >
                          {isOk ? (
                            <>
                              <Award className="w-3 h-3" />
                              {absEn >= 0.8 ? 'SATISFATÓRIO (Alerta)' : 'SATISFATÓRIO'}
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="w-3 h-3" />
                              INSATISFATÓRIO (|En| &gt; 1)
                            </>
                          )}
                        </span>
                        {Boolean(ep.fnc_number) && (
                          <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-900 font-mono text-[10px] font-bold">
                            <ShieldAlert className="w-3 h-3" />
                            {String(ep.fnc_number)} ({String(ep.fnc_status)})
                          </div>
                        )}
                        {!isOk && !ep.fnc_number && canManage && (
                          <div className="mt-1.5">
                            <button
                              onClick={() => handleOpenFncFromEp(Number(ep.id))}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[10px] font-semibold"
                            >
                              <ShieldAlert className="w-3 h-3" />
                              Abrir FNC (§7.7.3)
                            </button>
                          </div>
                        )}
                        {Boolean(ep.action_plan) && (
                          <div className="text-[10px] text-slate-600 mt-1 max-w-xs">{String(ep.action_plan)}</div>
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

      {/* TAB 3: PLANO DE MONITORAMENTO (§7.7.1) */}
      {tab === 'plano' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Código / Ano</th>
                  <th className="px-4 py-3">Atividade & Método (§7.7.1)</th>
                  <th className="px-4 py-3">Frequência / Critério</th>
                  <th className="px-4 py-3">Última / Próxima</th>
                  <th className="px-4 py-3">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.plans || []).map((pl) => (
                  <tr key={String(pl.id)} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {String(pl.code)}
                      <div className="text-[10px] font-sans text-slate-400">{String(pl.year)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{String(pl.title)}</div>
                      <div className="text-[11px] text-slate-500">
                        {String(pl.sector)} •{' '}
                        {VALIDITY_METHOD_TYPES.find((m) => m.code === pl.method_type)?.label ||
                          String(pl.method_type)}
                        {Boolean(pl.standard_tag) && ` • Padrão ${String(pl.standard_tag)}`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div className="font-semibold">{String(pl.frequency)}</div>
                      <div className="text-[11px] text-slate-500">{String(pl.acceptance_criteria)}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-600">
                      <div>Última: {formatDateBR(pl.last_executed_date as string | null)}</div>
                      <div>Próxima: {formatDateBR(pl.next_due_date as string | null)}</div>
                      <div className="text-[10px] text-slate-400">{String(pl.responsible_name)}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {canManage ? (
                        <select
                          value={String(pl.last_status)}
                          onChange={(e) => handleMarkPlanStatus(Number(pl.id), e.target.value)}
                          className={`px-2 py-1 rounded-full border text-[10px] font-bold ${
                            pl.last_status === 'CONFORME' || pl.last_status === 'NO_PRAZO'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          <option value="NO_PRAZO">No Prazo</option>
                          <option value="CONFORME">Executado — Conforme</option>
                          <option value="FORA_CRITERIO">Fora de Critério (§7.7.3)</option>
                          <option value="ATRASADO">Atrasado</option>
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {String(pl.last_status)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Registrar EP / Interlaboratorial (§7.7.2) */}
      {epModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Registrar Ensaio de Proficiência / Interlaboratorial (§7.7.2)
              </h3>
              <button onClick={() => setEpModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateEp} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nome do Programa / Rodada *</label>
                <input
                  required
                  value={epForm.program_name}
                  onChange={(e) => setEpForm({ ...epForm, program_name: e.target.value })}
                  placeholder="Ex.: PEP Temperatura 2026 — Ponto 50 °C"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Provedor (ISO 17043 / Interlab)</label>
                  <select
                    value={epForm.provider_id}
                    onChange={(e) => {
                      const found = data?.providers.find((p) => String(p.id) === e.target.value);
                      setEpForm({
                        ...epForm,
                        provider_id: e.target.value,
                        provider_name: found ? String(found.name) : epForm.provider_name,
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Outro / Digitar abaixo</option>
                    {(data?.providers || []).map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        {String(p.code)} — {String(p.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Grandeza / Setor</label>
                  <select
                    value={epForm.sector}
                    onChange={(e) => setEpForm({ ...epForm, sector: e.target.value })}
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
                  <label className="block font-semibold text-slate-700 mb-1">Mensurando / Ponto *</label>
                  <input
                    required
                    value={epForm.measurand}
                    onChange={(e) => setEpForm({ ...epForm, measurand: e.target.value })}
                    placeholder="Ex.: Temperatura a 50,0 °C"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Unidade</label>
                    <input
                      value={epForm.unit}
                      onChange={(e) => setEpForm({ ...epForm, unit: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Data</label>
                    <input
                      type="date"
                      value={epForm.round_date}
                      onChange={(e) => setEpForm({ ...epForm, round_date: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="font-bold text-slate-800 text-[11px] uppercase">
                  Cálculo Automático do Erro Normalizado: En = (x_lab − x_ref) / √(U_lab² + U_ref²)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">x_lab *</label>
                    <input
                      required
                      value={epForm.lab_value}
                      onChange={(e) => setEpForm({ ...epForm, lab_value: e.target.value })}
                      placeholder="50,08"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">U_lab *</label>
                    <input
                      required
                      value={epForm.lab_uncertainty}
                      onChange={(e) => setEpForm({ ...epForm, lab_uncertainty: e.target.value })}
                      placeholder="0,18"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">x_ref *</label>
                    <input
                      required
                      value={epForm.ref_value}
                      onChange={(e) => setEpForm({ ...epForm, ref_value: e.target.value })}
                      placeholder="50,02"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">U_ref *</label>
                    <input
                      required
                      value={epForm.ref_uncertainty}
                      onChange={(e) => setEpForm({ ...epForm, ref_uncertainty: e.target.value })}
                      placeholder="0,05"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                    />
                  </div>
                </div>
                {liveEn && (
                  <div
                    className={`px-3 py-2 rounded-lg border font-mono font-bold flex items-center justify-between ${
                      liveEn.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-300 text-rose-800'
                    }`}
                  >
                    <span>Prévia En = {liveEn.en >= 0 ? `+${liveEn.en.toFixed(2)}` : liveEn.en.toFixed(2)}</span>
                    <span>{liveEn.ok ? 'SATISFATÓRIO (|En| ≤ 1,00)' : 'INSATISFATÓRIO (|En| > 1,00) — FNC §7.7.3'}</span>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={epForm.auto_open_fnc}
                  onChange={(e) => setEpForm({ ...epForm, auto_open_fnc: e.target.checked })}
                />
                <span>Abrir FNC automaticamente se |En| &gt; 1,00 (§7.7.3)</span>
              </label>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Plano de Ação / Análise Crítica</label>
                <textarea
                  rows={2}
                  value={epForm.action_plan}
                  onChange={(e) => setEpForm({ ...epForm, action_plan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEpModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Salvar Rodada EP
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nova Atividade no Plano (§7.7.1) */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Nova Atividade — Plano de Garantia da Validade (§7.7.1)</h3>
              <button onClick={() => setPlanModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreatePlan} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Descrição da Atividade *</label>
                <input
                  required
                  value={planForm.title}
                  onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })}
                  placeholder="Ex.: Reensaio de item retido de pressão"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Setor / Grandeza</label>
                  <select
                    value={planForm.sector}
                    onChange={(e) => setPlanForm({ ...planForm, sector: e.target.value })}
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
                  <label className="block font-semibold text-slate-700 mb-1">Técnica (§7.7.1)</label>
                  <select
                    value={planForm.method_type}
                    onChange={(e) => setPlanForm({ ...planForm, method_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {VALIDITY_METHOD_TYPES.map((m) => (
                      <option key={m.code} value={m.code}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Frequência</label>
                  <input
                    value={planForm.frequency}
                    onChange={(e) => setPlanForm({ ...planForm, frequency: e.target.value })}
                    placeholder="Mensal / Semestral / Anual"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Próxima Execução</label>
                  <input
                    type="date"
                    value={planForm.next_due_date}
                    onChange={(e) => setPlanForm({ ...planForm, next_due_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Critério de Aceitação</label>
                <input
                  value={planForm.acceptance_criteria}
                  onChange={(e) => setPlanForm({ ...planForm, acceptance_criteria: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Adicionar ao Plano
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
