'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ShieldCheck, CheckCircle2, Gauge, Calendar, Award, ArrowLeft } from 'lucide-react';
import { DANMETRO_COMPANY, getOsStatusConfig } from '@/lib/constants';
import { formatDateBR, formatDateTimeBR, getDueStatus } from '@/lib/utils';

export default function PublicQrTracePage() {
  const params = useParams();
  const token = String(params.token);
  const [data, setData] = useState<{
    equipment: Record<string, unknown>;
    serviceOrders: Array<Record<string, unknown>>;
    standardsByOs: Record<number, Array<Record<string, unknown>>>;
    auditLogs: Array<Record<string, unknown>>;
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/equipment/qr/${encodeURIComponent(token)}`)
      .then(async (r) => {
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
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#cf8415] hover:underline">
            <ArrowLeft className="w-3.5 h-3.5" /> Ir para o sistema Danmetro
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center text-sm text-slate-500">Consultando rastreabilidade metrológica...</div>;
  }

  const { equipment, serviceOrders, standardsByOs, auditLogs } = data;
  const due = getDueStatus(equipment.next_calibration_date as string | null);

  return (
    <div className="min-h-screen bg-[#f6f7f9] py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Header */}
        <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#edb94f]" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#edb94f]">
                Portal de Rastreabilidade Metrológica
              </span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight mt-1">{DANMETRO_COMPANY.tradeName}</h1>
            <p className="text-xs text-slate-300">{DANMETRO_COMPANY.tagline} • CNPJ {DANMETRO_COMPANY.cnpj}</p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-[10px] uppercase text-slate-400">Código QR Verificado</div>
            <div className="font-mono text-sm font-bold text-[#edb94f]">{String(equipment.qr_token)}</div>
          </div>
        </div>

        {/* Instrument Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#fdf8eb] border border-[#f4d68c] flex items-center justify-center shrink-0">
                <Gauge className="w-6 h-6 text-[#cf8415]" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">{String(equipment.name)}</h2>
                <p className="text-xs text-slate-500">
                  {String(equipment.customer_name)} • {String(equipment.customer_city || '')}/{String(equipment.customer_state || '')}
                </p>
              </div>
            </div>
            <span className={`px-3 py-1 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 self-start ${due.badgeClass}`}>
              <Calendar className="w-3.5 h-3.5" />
              Validade: {formatDateBR(equipment.next_calibration_date as string | null)}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div><span className="text-slate-400 block">TAG</span><strong>{String(equipment.tag || '—')}</strong></div>
            <div><span className="text-slate-400 block">Nr. Série</span><strong>{String(equipment.serial_number || '—')}</strong></div>
            <div><span className="text-slate-400 block">Patrimônio</span><strong>{String(equipment.patrimony || '—')}</strong></div>
            <div><span className="text-slate-400 block">Fabricante / Modelo</span><strong>{String(equipment.manufacturer || '—')} {String(equipment.model || '')}</strong></div>
            <div className="col-span-2"><span className="text-slate-400 block">Faixa de Medição</span><strong>{String(equipment.range_min || '—')} até {String(equipment.range_max || '—')} {String(equipment.unit || '')}</strong></div>
            <div><span className="text-slate-400 block">Última Calibração</span><strong>{formatDateBR(equipment.last_calibration_date as string | null)}</strong></div>
            <div><span className="text-slate-400 block">Critério</span><strong>{String(equipment.acceptance_criteria || '—')}</strong></div>
          </div>
        </div>

        {/* Calibration History + Standards */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-[#cf8415]" />
            Histórico de Serviços, Certificados e Padrões RBC ({serviceOrders.length})
          </h3>
          {serviceOrders.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhuma calibração registrada até o momento.</p>
          ) : (
            <div className="space-y-3">
              {serviceOrders.map((os) => {
                const st = getOsStatusConfig(String(os.status));
                const stds = standardsByOs[Number(os.id)] || [];
                return (
                  <div key={String(os.id)} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2 text-xs">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="font-bold text-slate-900">
                        {String(os.number)} — {String(os.service_type)}
                      </div>
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${st.color}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                      <span>Abertura: {formatDateBR(String(os.opened_at))}</span>
                      {Boolean(os.completed_at) && <span>Executado: {formatDateBR(String(os.completed_at))}</span>}
                      <span>Técnico: <strong>{String(os.technician_name || '—')}</strong></span>
                      {Boolean(os.certificate_number) && (
                        <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Certificado: {String(os.certificate_number)}
                        </span>
                      )}
                    </div>
                    {Boolean(os.service_performed) && (
                      <p className="text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200/80">
                        {String(os.service_performed)}
                      </p>
                    )}
                    {stds.length > 0 && (
                      <div className="pt-1">
                        <div className="text-[10px] font-bold uppercase text-violet-700 mb-1">Padrões de Referência Utilizados:</div>
                        <div className="flex flex-wrap gap-1.5">
                          {stds.map((s, idx) => (
                            <span key={idx} className="px-2 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-800 text-[11px] font-medium">
                              {String(s.tag)} • {String(s.name)} ({String(s.certificate_number || 'RBC')})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Audit Events */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3 shadow-2xs text-xs">
          <h3 className="text-sm font-bold text-slate-900">Trilha de Auditoria deste Equipamento</h3>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {auditLogs.map((l) => (
              <div key={String(l.id)} className="border-l-2 border-slate-200 pl-3 py-0.5">
                <div className="text-slate-800 font-medium">{String(l.summary)}</div>
                <div className="text-[10px] text-slate-400">{formatDateTimeBR(String(l.created_at))} • {String(l.actor_name)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
