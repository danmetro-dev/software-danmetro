'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Award, Plus, Search, X, ShieldCheck, Hash, Sparkles } from 'lucide-react';
import { CERTIFICATE_STATUSES, DOCUMENT_NUMBERING_OVERVIEW } from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';

export default function CertificadosPage() {
  const [certs, setCerts] = useState<Array<Record<string, unknown>>>([]);
  const [sequences, setSequences] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    service_order_id: '',
    template_code: 'FCA.023',
    ambient_temp: '22,0 °C ± 1,0 °C',
    ambient_humidity: '50 %UR ± 10 %UR',
    notes: '',
  });

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    const res = await fetch(`/api/certificates?${sp.toString()}`);
    const data = await res.json();
    setCerts(data.certificates || []);
    setSequences(data.sequences || []);
  }, [q]);

  useEffect(() => {
    load();
    fetch('/api/service-orders').then((r) => r.json()).then((d) => setOrders(d.orders || []));
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.service_order_id) return;
    await fetch('/api/certificates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, service_order_id: Number(form.service_order_id) }),
    });
    setModalOpen(false);
    setForm({ service_order_id: '', template_code: 'FCA.023', ambient_temp: '22,0 °C ± 1,0 °C', ambient_humidity: '50 %UR ± 10 %UR', notes: '' });
    load();
  };

  const handleStatusChange = async (id: number, status: string) => {
    await fetch('/api/certificates', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    load();
  };

  const getSt = (code: string) =>
    CERTIFICATE_STATUSES.find((s) => s.code === code) || CERTIFICATE_STATUSES[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Award className="w-6 h-6 text-[#cf8415]" />
              Certificados de Calibração
            </h1>
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">CERT-AA-NNNNN</span>
          </div>
          <p className="text-sm text-slate-500">
            Núcleo metrológico da Danmetro — rastreável à O.S., Equipamento QR e Padrões RBC.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Iniciar Certificado (via O.S.)
        </button>
      </div>

      {/* Banner: Ready for User's Custom Certificate Templates */}
      <div className="p-4 rounded-xl bg-[#fdf8eb] border border-[#f4d68c] flex items-start gap-3 text-xs text-[#733b15]">
        <Sparkles className="w-5 h-5 text-[#cf8415] shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-[#603217]">Base preparada para os modelos oficiais de Certificado da Danmetro</div>
          <p className="mt-0.5 leading-relaxed">
            A numeração sequencial (<span className="font-mono font-semibold">CERT-26-XXXXX</span>), o vínculo automático com a O.S., o equipamento (QR Code), os padrões RBC e o fluxo (<strong>Rascunho → Digitação → Verificação → Emitido → Enviado</strong>) já estão ativos. Quando você me enviar seus documentos/modelos de certificado, acoplamos as tabelas de medição, cálculo de incerteza e o layout PDF exato aqui dentro!
          </p>
        </div>
      </div>

      {/* Unified Numbering Registry Overview */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
          <Hash className="w-4 h-4 text-[#cf8415]" />
          Controle Central de Numeração Documental (6 Documentos Oficiais)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {DOCUMENT_NUMBERING_OVERVIEW.map((doc) => {
            const seq = sequences.find((s) => s.doc_type === doc.type);
            const last = seq ? `${seq.prefix}-${seq.year_yy}-${String(seq.last_number).padStart(Number(seq.pad_length || 4), '0')}` : doc.example;
            return (
              <div key={doc.type} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold text-[#b06510] uppercase">{doc.type}</div>
                <div className="font-semibold text-slate-800 truncate">{doc.name}</div>
                <div className="font-mono text-[11px] text-slate-500 mt-1">Último: <strong className="text-slate-900">{last}</strong></div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Search */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por número do certificado, O.S., cliente ou TAG..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
      </div>

      {/* Certificates Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Nº Certificado</th>
                <th className="px-4 py-3">O.S. Origem</th>
                <th className="px-4 py-3">Cliente / Equipamento</th>
                <th className="px-4 py-3">Setor / Tipo</th>
                <th className="px-4 py-3">Padrões RBC</th>
                <th className="px-4 py-3">Calibração / Validade</th>
                <th className="px-4 py-3">Etapa do Fluxo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {certs.map((cc) => {
                const st = getSt(String(cc.status));
                let stds: Array<{ tag: string }> = [];
                try {
                  stds = JSON.parse(String(cc.standards_json || '[]'));
                } catch {
                  stds = [];
                }
                return (
                  <tr key={String(cc.id)} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {String(cc.number)}
                      <div className="text-[10px] font-sans text-slate-400">Modelo: {String(cc.template_code || 'Base')}</div>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {cc.service_order_id ? (
                        <Link href={`/ordens-servico/${cc.service_order_id}`} className="font-bold text-[#b06510] hover:underline">
                          {String(cc.os_number)}
                        </Link>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{String(cc.customer_trade_name || cc.customer_name)}</div>
                      <div className="text-[11px] text-slate-500">
                        {String(cc.equipment_name || '—')} {cc.equipment_tag ? `• TAG: ${cc.equipment_tag}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{String(cc.sector)}</div>
                      <div className="text-[11px] text-slate-400">{String(cc.calibration_type)}</div>
                    </td>
                    <td className="px-4 py-3">
                      {stds.length > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[11px] font-semibold">
                          <ShieldCheck className="w-3 h-3" />
                          {stds.map((s) => s.tag).join(', ')}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      <div>Cal.: {formatDateBR(cc.calibration_date as string | null)}</div>
                      <div className="text-emerald-700 font-semibold">Val.: {formatDateBR(cc.valid_until as string | null)}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <select
                        value={String(cc.status)}
                        onChange={(e) => handleStatusChange(Number(cc.id), e.target.value)}
                        className={`px-2 py-1 rounded-full border text-[11px] font-bold ${st.color}`}
                      >
                        {CERTIFICATE_STATUSES.map((opt) => (
                          <option key={opt.code} value={opt.code}>{opt.label}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Start Certificate from O.S. */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Iniciar Certificado de Calibração (CERT)</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3 text-xs">
              <p className="text-slate-500">
                Ao vincular a O.S., o certificado herda automaticamente cliente, instrumento, grandeza e padrões RBC utilizados, e já grava o número <span className="font-mono font-bold">CERT-26-XXXXX</span> de volta na O.S.
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ordem de Serviço *</label>
                <select
                  required
                  value={form.service_order_id}
                  onChange={(e) => setForm({ ...form, service_order_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecione a O.S....</option>
                  {orders.map((os) => (
                    <option key={String(os.id)} value={String(os.id)}>
                      {String(os.number)} — {String(os.customer_trade_name || os.customer_name)} ({String(os.equipment_name || os.sector)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Temperatura Ambiente</label>
                  <input value={form.ambient_temp} onChange={(e) => setForm({ ...form, ambient_temp: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Umidade Relativa</label>
                  <input value={form.ambient_humidity} onChange={(e) => setForm({ ...form, ambient_humidity: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações Técnicas</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Gerar Certificado CERT</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
