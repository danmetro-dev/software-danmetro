'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ShieldCheck,
  CheckCircle2,
  Gauge,
  Calendar,
  Award,
  ArrowLeft,
  Lock,
  LogIn,
} from 'lucide-react';
import { DANMETRO_COMPANY, getOsStatusConfig } from '@/lib/constants';
import { formatDateBR, formatDateTimeBR, getDueStatus } from '@/lib/utils';

export default function PublicQrTracePage() {
  const params = useParams();
  const token = String(params.token);
  const [data, setData] = useState<{
    viewMode: 'RESTRICTED' | 'PUBLIC' | 'INTERNAL';
    restricted?: boolean;
    message?: string;
    equipment: Record<string, unknown>;
    ranges?: Array<Record<string, unknown>>;
    certificates?: Array<Record<string, unknown>>;
    serviceOrders: Array<Record<string, unknown>>;
    standardsByOs: Record<number, Array<Record<string, unknown>>>;
    auditLogs: Array<Record<string, unknown>>;
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/equipment/qr/${encodeURIComponent(token)}`).then(async (r) => {
      if (!r.ok) {
        setError('Etiqueta QR não localizada na base Danmetro.');
        return;
      }
      setData(await r.json());
    });
  }, [token]);

  if (error) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
        <div className="bg-white rounded-xl border border-slate-200 p-8 max-w-md text-center space-y-3">
          <div className="text-lg font-bold text-slate-900">{error}</div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#cf8415] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Ir para o sistema Danmetro
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center text-sm text-slate-500">
        Consultando rastreabilidade metrológica...
      </div>
    );
  }

  const { viewMode, equipment, ranges = [], certificates = [], serviceOrders, standardsByOs, auditLogs } = data;
  const intervalAgreed = Number(equipment.calibration_interval_agreed || 0) === 1;
  const due = intervalAgreed ? getDueStatus(equipment.next_calibration_date as string | null) : null;

  return (
    <div className="min-h-screen bg-[#f6f7f9] py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Header */}
        <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#edb94f]" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#edb94f]">
                Portal de Autenticidade & Rastreabilidade ISO/IEC 17025
              </span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight mt-1">{DANMETRO_COMPANY.tradeName}</h1>
            <p className="text-xs text-slate-300">
              {DANMETRO_COMPANY.tagline} • CNPJ {DANMETRO_COMPANY.cnpj}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-[10px] uppercase text-slate-400">Código QR Verificado</div>
            <div className="font-mono text-sm font-bold text-[#edb94f]">{String(equipment.qr_token)}</div>
            {viewMode === 'INTERNAL' && (
              <span className="inline-block mt-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">
                Visão Interna Autenticada
              </span>
            )}
          </div>
        </div>

        {/* RESTRICTED MODE (§4.2.1 Confidencialidade) */}
        {viewMode === 'RESTRICTED' ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-2xs">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7 text-[#cf8415]" />
            </div>
            <div className="space-y-1.5 max-w-lg mx-auto">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Etiqueta Autêntica Registrada na Danmetro
              </div>
              <h2 className="text-lg font-bold text-slate-900 pt-2">
                Acesso Restrito — Confidencialidade ISO/IEC 17025 (§4.2.1)
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">{data.message}</p>
            </div>
            <div className="pt-2">
              <Link
                href={`/login?next=/rastreio/${encodeURIComponent(token)}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <LogIn className="w-3.5 h-3.5 text-[#edb94f]" />
                Acessar com credenciais autorizadas
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Instrument Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#fdf8eb] border border-[#f4d68c] flex items-center justify-center shrink-0">
                    <Gauge className="w-6 h-6 text-[#cf8415]" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{String(equipment.name)}</h2>
                    {viewMode === 'INTERNAL' && Boolean(equipment.customer_name) && (
                      <p className="text-xs text-slate-500">
                        {String(equipment.customer_name)} • {String(equipment.customer_city || '')}/
                        {String(equipment.customer_state || '')}
                      </p>
                    )}
                    {viewMode === 'PUBLIC' && (
                      <p className="text-xs text-slate-500">
                        Consulta pública autorizada pelo cliente (ISO/IEC 17025 §4.2.1)
                      </p>
                    )}
                  </div>
                </div>
                {intervalAgreed && Boolean(equipment.next_calibration_date) && due ? (
                  <span
                    className={`px-3 py-1 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 self-start ${due.badgeClass}`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Validade (acordada): {formatDateBR(equipment.next_calibration_date as string)}
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full border border-slate-200 bg-slate-50 text-slate-600 text-xs font-medium self-start">
                    Intervalo a critério do cliente (§7.8.4.3)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <span className="text-slate-400 block">TAG</span>
                  <strong>{String(equipment.tag || '—')}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Nr. Série</span>
                  <strong>{String(equipment.serial_number || 'N/C')}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Fabricante / Modelo</span>
                  <strong>
                    {String(equipment.manufacturer || '—')} {String(equipment.model || '')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Última Calibração</span>
                  <strong>{formatDateBR(equipment.last_calibration_date as string | null)}</strong>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400 block">Faixa de Medição</span>
                  <strong>
                    {String(equipment.range_min || '—')} até {String(equipment.range_max || '—')}{' '}
                    {String(equipment.unit || '')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Resolução</span>
                  <strong>{String(equipment.resolution || '—')}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Indicação</span>
                  <strong>{String(equipment.reading_type || 'Digital')}</strong>
                </div>
              </div>

              {ranges.length > 0 && (
                <div className="pt-2 border-t border-slate-100 text-xs">
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                    Faixas Adicionais Cadastradas
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ranges.map((r) => (
                      <span
                        key={String(r.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px]"
                      >
                        <strong>{String(r.quantity)}:</strong> {String(r.range_min || '—')} a{' '}
                        {String(r.range_max || '—')} {String(r.unit || '')}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Emitted Certificates (Public & Internal) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-[#cf8415]" />
                Certificados de Calibração ({certificates.length})
              </h3>
              {certificates.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Nenhum certificado emitido registrado até o momento.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {certificates.map((cc) => (
                    <div
                      key={String(cc.id)}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="font-mono font-bold text-slate-900">
                          {String(cc.number)}
                          {Number(cc.revision || 0) > 0 ? ` Rev. ${cc.revision}` : ''}
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                          {String(cc.status)}
                        </span>
                      </div>
                      <div className="text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                        <span>Setor: {String(cc.sector)}</span>
                        <span>Data calibração: {formatDateBR(cc.calibration_date as string | null)}</span>
                        {Boolean(cc.valid_until) && (
                          <span className="text-emerald-700 font-semibold">
                            Validade (acordada): {formatDateBR(String(cc.valid_until))}
                          </span>
                        )}
                      </div>
                      {Boolean(cc.certificate_disclaimer) && (
                        <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                          {String(cc.certificate_disclaimer)}
                        </div>
                      )}
                      {Boolean(cc.integrity_hash) && (
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          SHA-256: {String(cc.integrity_hash)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Internal-only Service Orders & Audit Trail */}
            {viewMode === 'INTERNAL' && (
              <>
                <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Award className="w-4 h-4 text-[#cf8415]" />
                    Histórico Interno de O.S. e Padrões ({serviceOrders.length})
                  </h3>
                  {serviceOrders.length === 0 ? (
                    <p className="text-xs text-slate-400">Nenhuma O.S. registrada.</p>
                  ) : (
                    <div className="space-y-3">
                      {serviceOrders.map((os) => {
                        const st = getOsStatusConfig(String(os.status));
                        const stds = standardsByOs[Number(os.id)] || [];
                        return (
                          <div
                            key={String(os.id)}
                            className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2 text-xs"
                          >
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <div className="font-bold text-slate-900">
                                {String(os.number)} — {String(os.service_type)}
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${st.color}`}
                              >
                                {st.label}
                              </span>
                            </div>
                            <div className="text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                              <span>Abertura: {formatDateBR(String(os.opened_at))}</span>
                              <span>
                                Técnico: <strong>{String(os.technician_name || '—')}</strong>
                              </span>
                              {Boolean(os.certificate_number) && (
                                <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Certificado: {String(os.certificate_number)}
                                </span>
                              )}
                            </div>
                            {stds.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {stds.map((s, idx) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-800 text-[11px] font-medium"
                                  >
                                    {String(s.tag)} • {String(s.name)} ({String(s.certificate_number || 'RBC')})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3 shadow-2xs text-xs">
                  <h3 className="text-sm font-bold text-slate-900">
                    Trilha de Auditoria Interna (visível apenas para equipe Danmetro)
                  </h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {auditLogs.map((l) => (
                      <div key={String(l.id)} className="border-l-2 border-slate-200 pl-3 py-0.5">
                        <div className="text-slate-800 font-medium">{String(l.summary)}</div>
                        <div className="text-[10px] text-slate-400">
                          {formatDateTimeBR(String(l.created_at))} • {String(l.actor_name)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
