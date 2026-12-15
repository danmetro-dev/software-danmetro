'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  Check,
  Plus,
  X,
  ShieldCheck,
  AlertTriangle,
  Ban,
  Activity,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { SECTORS, getOsStatusConfig, getStandardStatusConfig } from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';
import { useAuth } from '@/components/AuthProvider';

export default function AgendamentoPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [tab, setTab] = useState<'padroes' | 'fila' | 'fnc'>('padroes');
  const [data, setData] = useState<{
    standards: Array<Record<string, unknown>>;
    reservations: Array<Record<string, unknown>>;
    scheduledOrders: Array<Record<string, unknown>>;
    nonConformities: Array<Record<string, unknown>>;
  } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [alertMsg, setAlertMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const [newStd, setNewStd] = useState({
    tag: '',
    name: '',
    sector: 'Dimensional',
    range_text: '',
    certificate_number: '',
    valid_until: '',
    calibrating_lab: '',
    rbc_accreditation_code: '',
    expanded_uncertainty: '',
    coverage_factor_k: '2,00',
    uncertainty_unit: '',
    manufacturer: '',
    model: '',
    serial_number: '',
    acceptance_criteria: '',
    maintenance_plan: '',
  });

  // Standard 17025 Detail Drawer/Modal
  const [selectedStd, setSelectedStd] = useState<{
    standard: Record<string, unknown>;
    intermediateChecks: Array<Record<string, unknown>>;
    impact: {
      sinceDate: string | null;
      affectedOrders: Array<Record<string, unknown>>;
      affectedCertificates: Array<Record<string, unknown>>;
    };
    nonConformities: Array<Record<string, unknown>>;
  } | null>(null);

  const [editStdForm, setEditStdForm] = useState<Record<string, string>>({});
  const [pciForm, setPciForm] = useState({
    check_date: new Date().toISOString().slice(0, 10),
    reference_used: '',
    visual_condition: 'Sem avarias aparentes',
    readings_text: '',
    limit_lower: '',
    limit_upper: '',
    notes: '',
  });
  const [quarantineReason, setQuarantineReason] = useState('');
  const [openFncOnQuarantine, setOpenFncOnQuarantine] = useState(true);

  const showAlert = (type: 'error' | 'success', text: string) => {
    setAlertMsg({ type, text });
    setTimeout(() => setAlertMsg(null), 5000);
  };

  const load = useCallback(async () => {
    const res = await fetch(`/api/standards?month=${month}`);
    if (res.ok) setData(await res.json());
  }, [month]);

  const openStandardDetail = useCallback(async (stdId: number) => {
    const res = await fetch(`/api/standards/${stdId}`);
    if (!res.ok) return;
    const json = await res.json();
    setSelectedStd(json);
    const s = json.standard;
    setEditStdForm({
      name: String(s.name || ''),
      sector: String(s.sector || 'Dimensional'),
      range_text: String(s.range_text || ''),
      certificate_number: String(s.certificate_number || ''),
      valid_until: String(s.valid_until || ''),
      status: String(s.status || 'DISPONIVEL'),
      manufacturer: String(s.manufacturer || ''),
      model: String(s.model || ''),
      serial_number: String(s.serial_number || ''),
      firmware_version: String(s.firmware_version || ''),
      calibrating_lab: String(s.calibrating_lab || ''),
      rbc_accreditation_code: String(s.rbc_accreditation_code || ''),
      expanded_uncertainty: String(s.expanded_uncertainty || ''),
      coverage_factor_k: String(s.coverage_factor_k || ''),
      uncertainty_unit: String(s.uncertainty_unit || ''),
      correction_notes: String(s.correction_notes || ''),
      acceptance_criteria: String(s.acceptance_criteria || ''),
      maintenance_plan: String(s.maintenance_plan || ''),
      next_check_date: String(s.next_check_date || ''),
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const [yearNum, monthNum] = month.split('-').map(Number);
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const todayIso = new Date().toISOString().slice(0, 10);

  const toggleDay = async (stdId: number, day: number, alreadyReserved: boolean) => {
    const dateStr = `${month}-${String(day).padStart(2, '0')}`;
    const res = await fetch('/api/standards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        standard_id: stdId,
        reservation_date: dateStr,
        remove: alreadyReserved,
        technician_name: user?.name || 'Técnico',
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showAlert('error', json.error || 'Não foi possível reservar este padrão.');
      return;
    }
    load();
  };

  const handleCreateStandard = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/standards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create_standard', ...newStd }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showAlert('error', json.error || 'Erro ao cadastrar padrão.');
      return;
    }
    setModalOpen(false);
    setNewStd({
      tag: '',
      name: '',
      sector: 'Dimensional',
      range_text: '',
      certificate_number: '',
      valid_until: '',
      calibrating_lab: '',
      rbc_accreditation_code: '',
      expanded_uncertainty: '',
      coverage_factor_k: '2,00',
      uncertainty_unit: '',
      manufacturer: '',
      model: '',
      serial_number: '',
      acceptance_criteria: '',
      maintenance_plan: '',
    });
    showAlert('success', 'Padrão cadastrado com rastreabilidade ISO 17025 (§6.4 / §6.5).');
    load();
  };

  const handleSaveStandardEdit = async () => {
    if (!selectedStd) return;
    const stdId = Number(selectedStd.standard.id);
    const res = await fetch(`/api/standards/${stdId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editStdForm),
    });
    if (res.ok) {
      await openStandardDetail(stdId);
      await load();
      showAlert('success', 'Ficha metrológica do padrão atualizada!');
    }
  };

  const handleAddPciCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStd) return;
    const stdId = Number(selectedStd.standard.id);
    const res = await fetch(`/api/standards/${stdId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add_intermediate_check', ...pciForm }),
    });
    const json = await res.json();
    if (res.ok) {
      setPciForm({
        check_date: new Date().toISOString().slice(0, 10),
        reference_used: '',
        visual_condition: 'Sem avarias aparentes',
        readings_text: '',
        limit_lower: '',
        limit_upper: '',
        notes: '',
      });
      await openStandardDetail(stdId);
      await load();
      showAlert(
        json.result === 'NAO_CONFORME' ? 'error' : 'success',
        `Checagem intermediária (PCI) registrada: ${json.result}.`
      );
    }
  };

  const handleOutOfService = async () => {
    if (!selectedStd || !quarantineReason.trim()) {
      showAlert('error', 'Informe o motivo para colocar o padrão fora de serviço (§6.4.9).');
      return;
    }
    const stdId = Number(selectedStd.standard.id);
    const res = await fetch(`/api/standards/${stdId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'out_of_service',
        reason: quarantineReason,
        open_fnc: openFncOnQuarantine,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setQuarantineReason('');
      await openStandardDetail(stdId);
      await load();
      showAlert(
        'success',
        `Padrão colocado FORA DE SERVIÇO (§6.4.9).${
          json.createdFnc ? ` FNC ${json.createdFnc.number} aberta automaticamente (§7.10)!` : ''
        }`
      );
    } else {
      showAlert('error', json.error || 'Erro ao colocar padrão fora de serviço.');
    }
  };

  const handleReturnToService = async () => {
    if (!selectedStd) return;
    const stdId = Number(selectedStd.standard.id);
    const res = await fetch(`/api/standards/${stdId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'return_to_service',
        certificate_number: editStdForm.certificate_number,
        valid_until: editStdForm.valid_until,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showAlert('error', json.error || 'Erro ao reativar padrão.');
      return;
    }
    await openStandardDetail(stdId);
    await load();
    showAlert('success', 'Padrão liberado para retorno ao serviço (§6.4.9).');
  };

  const handleOpenFncOnly = async () => {
    if (!selectedStd) return;
    const stdId = Number(selectedStd.standard.id);
    const res = await fetch(`/api/standards/${stdId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'open_fnc' }),
    });
    const json = await res.json();
    if (res.ok && json.fnc) {
      await openStandardDetail(stdId);
      await load();
      showAlert('success', `FNC ${json.fnc.number} (§7.10) aberta com análise de impacto!`);
    }
  };

  const resMap = new Map<string, Record<string, unknown>>();
  for (const r of data?.reservations || []) {
    resMap.set(`${r.standard_id}-${r.reservation_date}`, r);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <CalendarClock className="w-6 h-6 text-[#cf8415]" />
            Padrões RBC (ISO 17025 §6.4 / §6.5) & Agenda Técnica
          </h1>
          <p className="text-sm text-slate-500">
            Controle de validade com bloqueio automático (§6.4.6), checagem intermediária (PCI), quarentena com análise de impacto (§6.4.9) e abertura de FNC (§7.10).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
          />
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white"
          >
            <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Padrão
          </button>
        </div>
      </div>

      {alertMsg && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            alertMsg.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {alertMsg.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          {alertMsg.text}
        </div>
      )}

      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 flex-wrap">
        <button
          onClick={() => setTab('padroes')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'padroes' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          Matriz de Padrões ({data?.standards.length || 0})
        </button>
        <button
          onClick={() => setTab('fila')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'fila' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          Fila de Agendamento de O.S. ({data?.scheduledOrders.length || 0})
        </button>
        <button
          onClick={() => setTab('fnc')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
            tab === 'fnc' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          FNC / Trabalho Não Conforme (§7.10) ({data?.nonConformities?.length || 0})
        </button>
      </div>

      {tab === 'padroes' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 text-xs text-slate-600 flex items-center justify-between flex-wrap gap-2">
            <span>
              Clique no <strong>nome do padrão</strong> para abrir a ficha ISO 17025 (PCI, rastreabilidade e Quarentena §6.4.9) ou clique no dia para reservar ({user?.name || 'usuário logado'}).
            </span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-300 inline-block" /> Livre
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-[#cf8415] inline-block" /> Reservado
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-rose-100 border border-rose-300 inline-block" /> Bloqueado (§6.4.6/9)
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 sticky left-0 bg-slate-50 z-10 min-w-[270px]">
                    Padrão / Certificado RBC / Validade
                  </th>
                  {days.map((d) => (
                    <th key={d} className="px-1 py-2 text-center font-semibold text-slate-500 min-w-[28px]">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.standards || []).map((std) => {
                  const stCfg = getStandardStatusConfig(String(std.status || 'DISPONIVEL'));
                  const validUntil = std.valid_until ? String(std.valid_until).slice(0, 10) : null;
                  const isExpired = Boolean(validUntil && validUntil < todayIso);
                  const isBlocked =
                    isExpired || std.status === 'FORA_DE_SERVICO' || std.status === 'CALIBRACAO_EXTERNA';
                  return (
                    <tr key={String(std.id)} className={isBlocked ? 'bg-rose-50/30' : 'hover:bg-slate-50/50'}>
                      <td className="px-3 py-2.5 sticky left-0 bg-white z-10 border-r border-slate-100">
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => openStandardDetail(Number(std.id))}
                            className="font-bold text-slate-900 hover:text-[#cf8415] hover:underline flex items-center gap-1.5 text-left"
                          >
                            <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${isBlocked ? 'text-rose-600' : 'text-[#cf8415]'}`} />
                            {String(std.tag)} — {String(std.name)}
                          </button>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{String(std.sector)}</span>
                          <span>• Cert: {String(std.certificate_number || '—')}</span>
                          {Boolean(std.calibrating_lab) && <span>({String(std.calibrating_lab)})</span>}
                          <span className={isExpired ? 'text-rose-700 font-bold' : ''}>
                            • Val: {formatDateBR(validUntil)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className={`px-1.5 py-0.2 rounded border text-[9px] font-bold ${stCfg.color}`}>
                            {stCfg.label}
                          </span>
                          {isExpired && (
                            <span className="px-1.5 py-0.2 rounded border bg-rose-100 text-rose-800 border-rose-300 text-[9px] font-bold">
                              VENCIDO (§6.4.6)
                            </span>
                          )}
                          {Number(std.checks_count || 0) > 0 && (
                            <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[9px]">
                              {String(std.checks_count)} PCI
                            </span>
                          )}
                        </div>
                      </td>
                      {days.map((d) => {
                        const dateStr = `${month}-${String(d).padStart(2, '0')}`;
                        const res = resMap.get(`${std.id}-${dateStr}`);
                        return (
                          <td key={d} className="p-0.5 text-center">
                            <button
                              onClick={() => toggleDay(Number(std.id), d, Boolean(res))}
                              title={
                                isBlocked
                                  ? `Padrão bloqueado (${isExpired ? 'Certificado vencido' : stCfg.label}) — clique para ver regra ISO 17025`
                                  : res
                                  ? `Reservado: ${res.os_number || res.technician_name || 'Em uso'}`
                                  : `Disponível em ${dateStr}`
                              }
                              className={`w-6 h-6 rounded flex items-center justify-center mx-auto transition-colors ${
                                res
                                  ? 'bg-[#cf8415] text-white font-bold shadow-2xs'
                                  : isBlocked
                                  ? 'bg-rose-50 text-rose-400 border border-rose-200 hover:bg-rose-100'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/70'
                              }`}
                            >
                              {res ? 'R' : isBlocked ? <Ban className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'fila' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">O.S.</th>
                  <th className="px-4 py-3">Cliente / Equipamento</th>
                  <th className="px-4 py-3">Faixa & Critério</th>
                  <th className="px-4 py-3">Técnico</th>
                  <th className="px-4 py-3">Agendamento</th>
                  <th className="px-4 py-3">Prazo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.scheduledOrders || []).map((os) => {
                  const st = getOsStatusConfig(String(os.status));
                  return (
                    <tr key={String(os.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Link
                          href={`/ordens-servico/${os.id}`}
                          className="font-bold text-slate-900 hover:text-[#cf8415] hover:underline"
                        >
                          {String(os.number)}
                        </Link>
                        <span className={`ml-2 px-1.5 py-0.5 rounded border text-[10px] font-bold ${st.color}`}>
                          {st.code}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {String(os.customer_trade_name || os.customer_name)}
                        </div>
                        <div className="text-[11px] text-slate-500">{String(os.equipment_name || os.sector)}</div>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        <div>
                          {os.range_min || os.range_max
                            ? `${os.range_min ?? '—'} até ${os.range_max ?? '—'} ${os.unit ?? ''}`
                            : '—'}
                        </div>
                        <div className="text-slate-400">{String(os.acceptance_criteria || '')}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{String(os.technician_name || '—')}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {formatDateBR(os.scheduled_date as string | null)}
                      </td>
                      <td className="px-4 py-3">{formatDateBR(os.due_date as string | null)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'fnc' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">FNC Nº</th>
                  <th className="px-4 py-3">Padrão / Origem</th>
                  <th className="px-4 py-3">Descrição & Análise de Impacto</th>
                  <th className="px-4 py-3">Aberto por</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.nonConformities || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      Nenhuma FNC (§7.10) aberta até o momento.
                    </td>
                  </tr>
                ) : (
                  (data?.nonConformities || []).map((fnc) => (
                    <tr key={String(fnc.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-rose-700 whitespace-nowrap">
                        {String(fnc.number)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {fnc.standard_tag ? `${fnc.standard_tag} — ${fnc.standard_name}` : String(fnc.source)}
                        </div>
                        <div className="text-[10px] text-slate-400">{String(fnc.source)}</div>
                      </td>
                      <td className="px-4 py-3 max-w-md">
                        <div className="font-semibold text-slate-800">{String(fnc.title)}</div>
                        <div className="text-slate-600">{String(fnc.description)}</div>
                        {Boolean(fnc.impact_analysis) && (
                          <div className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded mt-1">
                            {String(fnc.impact_analysis)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">{String(fnc.opened_by)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full border bg-rose-50 text-rose-700 border-rose-200 text-[11px] font-bold">
                          {String(fnc.status)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Standard 17025 Detail Modal (Ficha + PCI + Quarentena §6.4.9 + Impacto) */}
      {selectedStd && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedStd(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl p-5 space-y-5 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                    {String(selectedStd.standard.tag)}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">{String(selectedStd.standard.name)}</h3>
                </div>
                <p className="text-slate-500 mt-0.5">
                  Gestão Metrológica Completa — ABNT NBR ISO/IEC 17025:2017 (§6.4 / §6.5 / §6.4.9 / §6.4.10)
                </p>
              </div>
              <button
                onClick={() => setSelectedStd(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {/* §6.4.9 Quarantine & Impact Panel */}
            <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/50 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="font-bold text-rose-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  Controle Fora de Serviço & Análise de Impacto (§6.4.9 / §7.10)
                </div>
                <div className="text-[11px] font-semibold text-rose-800">
                  Impacto rastreado ({selectedStd.impact.sinceDate ? `desde ${formatDateBR(selectedStd.impact.sinceDate)}` : 'histórico total'}):{' '}
                  <strong>{selectedStd.impact.affectedOrders.length} O.S.</strong> •{' '}
                  <strong>{selectedStd.impact.affectedCertificates.length} Certificado(s)</strong>
                </div>
              </div>

              {selectedStd.standard.status === 'FORA_DE_SERVICO' ? (
                <div className="space-y-2">
                  <div className="p-2.5 rounded-lg bg-white border border-rose-200 text-rose-900">
                    <strong>Em quarentena desde:</strong> {String(selectedStd.standard.out_of_service_at || '—')} por{' '}
                    <strong>{String(selectedStd.standard.out_of_service_by || '—')}</strong>
                    <div>
                      <strong>Motivo:</strong> {String(selectedStd.standard.out_of_service_reason || '—')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleOpenFncOnly}
                      className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold"
                    >
                      Abrir FNC (§7.10) com Impacto
                    </button>
                    <button
                      type="button"
                      onClick={handleReturnToService}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Liberar Retorno ao Serviço
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
                  <input
                    value={quarantineReason}
                    onChange={(e) => setQuarantineReason(e.target.value)}
                    placeholder="Motivo da quarentena (ex.: queda, erro fora da tolerância na checagem PCI, falha na calibração externa)..."
                    className="flex-1 w-full px-3 py-2 border border-rose-200 rounded-lg bg-white"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-900 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={openFncOnQuarantine}
                      onChange={(e) => setOpenFncOnQuarantine(e.target.checked)}
                    />
                    Abrir FNC (§7.10)
                  </label>
                  <button
                    type="button"
                    onClick={handleOutOfService}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold whitespace-nowrap"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Colocar Fora de Serviço
                  </button>
                </div>
              )}

              {(selectedStd.impact.affectedOrders.length > 0 ||
                selectedStd.impact.affectedCertificates.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                  <div className="p-2.5 rounded-lg bg-white border border-rose-100 max-h-32 overflow-y-auto">
                    <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                      O.S. que utilizaram este padrão ({selectedStd.impact.affectedOrders.length})
                    </div>
                    {selectedStd.impact.affectedOrders.map((o) => (
                      <div key={String(o.id)} className="flex justify-between py-0.5 border-b border-slate-100 last:border-0">
                        <Link href={`/ordens-servico/${o.id}`} className="font-bold text-[#b06510] hover:underline">
                          {String(o.number)}
                        </Link>
                        <span className="text-slate-600 truncate max-w-[180px]">
                          {String(o.customer_trade_name || o.customer_name)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-rose-100 max-h-32 overflow-y-auto">
                    <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Certificados impactados ({selectedStd.impact.affectedCertificates.length})
                    </div>
                    {selectedStd.impact.affectedCertificates.map((c) => (
                      <div key={String(c.id)} className="flex justify-between py-0.5 border-b border-slate-100 last:border-0">
                        <span className="font-mono font-bold text-slate-900">{String(c.number)}</span>
                        <span className="text-slate-600">{formatDateBR(c.calibration_date as string | null)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 17025 Standard Specs Form (§6.4 / §6.5) */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="font-bold text-slate-900">Dados Metrológicos & Rastreabilidade SI (§6.4 / §6.5)</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Descrição</label>
                  <input
                    value={editStdForm.name || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, name: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Órgão Calibrador (RBC)</label>
                  <input
                    value={editStdForm.calibrating_lab || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, calibrating_lab: e.target.value })}
                    placeholder="Ex.: Laboratório RBC Acreditado"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cód. Acreditação RBC</label>
                  <input
                    value={editStdForm.rbc_accreditation_code || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, rbc_accreditation_code: e.target.value })}
                    placeholder="Ex.: CAL 0123"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nº Certificado</label>
                  <input
                    value={editStdForm.certificate_number || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, certificate_number: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Validade</label>
                  <input
                    type="date"
                    value={editStdForm.valid_until || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, valid_until: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Incerteza Expandida (U)</label>
                  <input
                    value={editStdForm.expanded_uncertainty || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, expanded_uncertainty: e.target.value })}
                    placeholder="Ex.: 0,2"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Fator k</label>
                    <input
                      value={editStdForm.coverage_factor_k || ''}
                      onChange={(e) => setEditStdForm({ ...editStdForm, coverage_factor_k: e.target.value })}
                      placeholder="2,00"
                      className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Unid. U</label>
                    <input
                      value={editStdForm.uncertainty_unit || ''}
                      onChange={(e) => setEditStdForm({ ...editStdForm, uncertainty_unit: e.target.value })}
                      placeholder="°C, mm"
                      className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fabricante</label>
                  <input
                    value={editStdForm.manufacturer || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, manufacturer: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Modelo</label>
                  <input
                    value={editStdForm.model || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, model: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nr. de Série</label>
                  <input
                    value={editStdForm.serial_number || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, serial_number: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Critério de Aceitação</label>
                  <input
                    value={editStdForm.acceptance_criteria || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, acceptance_criteria: e.target.value })}
                    placeholder="Ex.: Erro + U <= EMA"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Fatores de Correção / Observações</label>
                  <input
                    value={editStdForm.correction_notes || ''}
                    onChange={(e) => setEditStdForm({ ...editStdForm, correction_notes: e.target.value })}
                    placeholder="Ex.: Aplicar correção da tabela do certificado RBC"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Plano de Manutenção / Próx. Checagem</label>
                  <div className="flex gap-2">
                    <input
                      value={editStdForm.maintenance_plan || ''}
                      onChange={(e) => setEditStdForm({ ...editStdForm, maintenance_plan: e.target.value })}
                      placeholder="Ex.: Limpeza semestral + conferência visual"
                      className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleSaveStandardEdit}
                      className="px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                    >
                      Salvar Ficha
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Checagem Intermediária (PCI — §6.4.10) */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#cf8415]" />
                Checagens Intermediárias — PCI (§6.4.10 / PTD-041) ({selectedStd.intermediateChecks.length})
              </div>

              <form onSubmit={handleAddPciCheck} className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <input
                  type="date"
                  value={pciForm.check_date}
                  onChange={(e) => setPciForm({ ...pciForm, check_date: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={pciForm.reference_used}
                  onChange={(e) => setPciForm({ ...pciForm, reference_used: e.target.value })}
                  placeholder="Referência (ex.: DM-0191)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  required
                  value={pciForm.readings_text}
                  onChange={(e) => setPciForm({ ...pciForm, readings_text: e.target.value })}
                  placeholder="Leituras X1..Xn (ex.: 10.01; 10.02; 10.00)"
                  className="col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={pciForm.limit_lower}
                  onChange={(e) => setPciForm({ ...pciForm, limit_lower: e.target.value })}
                  placeholder="Lim. Inf. (-3σ)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={pciForm.limit_upper}
                  onChange={(e) => setPciForm({ ...pciForm, limit_upper: e.target.value })}
                  placeholder="Lim. Sup. (+3σ)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={pciForm.visual_condition}
                  onChange={(e) => setPciForm({ ...pciForm, visual_condition: e.target.value })}
                  placeholder="Avarias aparentes / inspeção visual"
                  className="col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <input
                  value={pciForm.notes}
                  onChange={(e) => setPciForm({ ...pciForm, notes: e.target.value })}
                  placeholder="Observações da checagem"
                  className="col-span-3 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[11px]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold text-[11px]"
                >
                  Registrar PCI
                </button>
              </form>

              {selectedStd.intermediateChecks.length > 0 && (
                <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-100 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-1.5">Data</th>
                        <th className="px-2.5 py-1.5">Referência</th>
                        <th className="px-2.5 py-1.5">Média / Desvio (σ)</th>
                        <th className="px-2.5 py-1.5">Limites</th>
                        <th className="px-2.5 py-1.5">Resultado</th>
                        <th className="px-2.5 py-1.5">Responsável</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedStd.intermediateChecks.map((c) => (
                        <tr key={String(c.id)}>
                          <td className="px-2.5 py-1.5">{formatDateBR(String(c.check_date))}</td>
                          <td className="px-2.5 py-1.5">{String(c.reference_used || '—')}</td>
                          <td className="px-2.5 py-1.5 font-mono">
                            {c.mean_value != null ? Number(c.mean_value).toFixed(4) : '—'} ±{' '}
                            {c.std_dev != null ? Number(c.std_dev).toFixed(4) : '—'}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono">
                            [{String(c.limit_lower ?? '—')} ; {String(c.limit_upper ?? '—')}]
                          </td>
                          <td className="px-2.5 py-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                                c.result === 'CONFORME'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {String(c.result)}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5">{String(c.performed_by)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Standard Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Cadastrar Padrão de Laboratório (ISO/IEC 17025 §6.4 / §6.5)
              </h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateStandard} className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">TAG do Padrão *</label>
                <input
                  required
                  value={newStd.tag}
                  onChange={(e) => setNewStd({ ...newStd, tag: e.target.value })}
                  placeholder="Ex.: DM-0182"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Setor / Grandeza</label>
                <select
                  value={newStd.sector}
                  onChange={(e) => setNewStd({ ...newStd, sector: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Descrição *</label>
                <input
                  required
                  value={newStd.name}
                  onChange={(e) => setNewStd({ ...newStd, name: e.target.value })}
                  placeholder="Ex.: Termohigrômetro Padrão Digital"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Órgão Calibrador (RBC)</label>
                <input
                  value={newStd.calibrating_lab}
                  onChange={(e) => setNewStd({ ...newStd, calibrating_lab: e.target.value })}
                  placeholder="Ex.: LRM, FEINMESS, ZURICH"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cód. Acreditação RBC</label>
                <input
                  value={newStd.rbc_accreditation_code}
                  onChange={(e) => setNewStd({ ...newStd, rbc_accreditation_code: e.target.value })}
                  placeholder="Ex.: CAL 0123"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Certificado RBC</label>
                <input
                  value={newStd.certificate_number}
                  onChange={(e) => setNewStd({ ...newStd, certificate_number: e.target.value })}
                  placeholder="Ex.: R35450/24"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Validade</label>
                <input
                  type="date"
                  value={newStd.valid_until}
                  onChange={(e) => setNewStd({ ...newStd, valid_until: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Faixa</label>
                <input
                  value={newStd.range_text}
                  onChange={(e) => setNewStd({ ...newStd, range_text: e.target.value })}
                  placeholder="Ex.: 0 até 50 °C / 10 a 90 %UR"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">U</label>
                  <input
                    value={newStd.expanded_uncertainty}
                    onChange={(e) => setNewStd({ ...newStd, expanded_uncertainty: e.target.value })}
                    placeholder="0,2"
                    className="w-full px-2 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">k</label>
                  <input
                    value={newStd.coverage_factor_k}
                    onChange={(e) => setNewStd({ ...newStd, coverage_factor_k: e.target.value })}
                    className="w-full px-2 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unid.</label>
                  <input
                    value={newStd.uncertainty_unit}
                    onChange={(e) => setNewStd({ ...newStd, uncertainty_unit: e.target.value })}
                    placeholder="°C"
                    className="w-full px-2 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fabricante / Modelo</label>
                <input
                  value={newStd.manufacturer}
                  onChange={(e) => setNewStd({ ...newStd, manufacturer: e.target.value })}
                  placeholder="Ex.: Testo / Fluke"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nr. de Série</label>
                <input
                  value={newStd.serial_number}
                  onChange={(e) => setNewStd({ ...newStd, serial_number: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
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
                  Salvar Padrão
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
