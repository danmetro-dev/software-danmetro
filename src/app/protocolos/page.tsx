'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  PackageCheck,
  Plus,
  X,
  CheckCircle2,
  Printer,
  PackageOpen,
  Search,
  AlertTriangle,
  Paperclip,
} from 'lucide-react';
import {
  DANMETRO_COMPANY,
  RECEIPT_METHODS,
  RECEIPT_DOC_TYPES,
  RECEIPT_CONDITIONS,
  CLIENT_DEVIATION_DECISIONS,
  getReceiptConditionConfig,
} from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';
import { AttachmentPanel, type AttachmentItem } from '@/components/AttachmentPanel';

export default function ProtocolosPage() {
  const router = useRouter();
  const [protocols, setProtocols] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<
    Array<{ id: number; code: string; legal_name: string; trade_name: string | null }>
  >([]);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);

  // Modal de Desvios (§7.4.3) e Anexos por protocolo
  const [deviationModal, setDeviationModal] = useState<Record<string, unknown> | null>(null);
  const [devForm, setDevForm] = useState({
    receipt_condition: 'CONFORME',
    receipt_deviations: '',
    client_consulted_at: '',
    client_decision: 'PENDENTE_RETORNO',
    certificate_disclaimer: '',
  });
  const [devAttachments, setDevAttachments] = useState<AttachmentItem[]>([]);

  const [form, setForm] = useState({
    customer_id: '',
    receipt_method: 'Cliente (Presencial)',
    receipt_doc_type: 'NF-e',
    nfe_entry_number: '',
    packaging_description: '',
    entry_date: new Date().toISOString().slice(0, 10),
    due_date: '',
    delivered_by: '',
    items_summary: '',
    notes: '',
    receipt_condition: 'CONFORME',
    receipt_deviations: '',
    client_decision: 'PENDENTE_RETORNO',
  });

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    const res = await fetch(`/api/protocols?${sp.toString()}`);
    const data = await res.json();
    setProtocols(data.protocols || []);
  }, [q]);

  const loadProtocolAttachments = useCallback(async (protocolId: number) => {
    const res = await fetch(`/api/attachments?entityType=PROTOCOL&entityId=${protocolId}`);
    if (res.ok) {
      const json = await res.json();
      setDevAttachments(json.attachments || []);
    }
  }, []);

  useEffect(() => {
    load();
    fetch('/api/meta')
      .then((r) => r.json())
      .then((m) => setCustomers(m.customers || []));
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id) return;
    await fetch('/api/protocols', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, customer_id: Number(form.customer_id) }),
    });
    setModalOpen(false);
    setForm({
      customer_id: '',
      receipt_method: 'Cliente (Presencial)',
      receipt_doc_type: 'NF-e',
      nfe_entry_number: '',
      packaging_description: '',
      entry_date: new Date().toISOString().slice(0, 10),
      due_date: '',
      delivered_by: '',
      items_summary: '',
      notes: '',
      receipt_condition: 'CONFORME',
      receipt_deviations: '',
      client_decision: 'PENDENTE_RETORNO',
    });
    load();
  };

  const openDeviationModal = async (p: Record<string, unknown>) => {
    setDeviationModal(p);
    setDevForm({
      receipt_condition: String(p.receipt_condition || 'CONFORME'),
      receipt_deviations: String(p.receipt_deviations || ''),
      client_consulted_at: String(p.client_consulted_at || ''),
      client_decision: String(p.client_decision || 'PENDENTE_RETORNO'),
      certificate_disclaimer: String(p.certificate_disclaimer || ''),
    });
    await loadProtocolAttachments(Number(p.id));
  };

  const handleSaveDeviation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviationModal) return;
    const res = await fetch('/api/protocols', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: Number(deviationModal.id),
        ...devForm,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      setDeviationModal(json.protocol || null);
      if (json.protocol) {
        setDevForm({
          receipt_condition: String(json.protocol.receipt_condition || 'CONFORME'),
          receipt_deviations: String(json.protocol.receipt_deviations || ''),
          client_consulted_at: String(json.protocol.client_consulted_at || ''),
          client_decision: String(json.protocol.client_decision || 'PENDENTE_RETORNO'),
          certificate_disclaimer: String(json.protocol.certificate_disclaimer || ''),
        });
      }
      await load();
    }
  };

  const toggleStatus = async (id: number, current: string) => {
    await fetch('/api/protocols', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: current === 'ABERTO' ? 'FINALIZADO' : 'ABERTO' }),
    });
    load();
  };

  const handleGenerateReturn = async (entryProtoId: number) => {
    const res = await fetch('/api/return-protocols', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry_protocol_id: entryProtoId }),
    });
    const data = await res.json();
    if (res.ok && data.returnProtocol?.id) {
      router.push(`/protocolos-devolucao/${data.returnProtocol.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <PackageCheck className="w-6 h-6 text-[#cf8415]" />
              Protocolos de Recebimento (§7.4)
            </h1>
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">
              PR-AA-NNNN
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Inspeção de entrada com registro de desvios (§7.4.3), consulta ao cliente, ressalva automática para o certificado e fotos de recebimento.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Protocolo (PR)
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3.5 no-print">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por número PR, NF-e ou cliente..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Protocolo</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Condição (§7.4.3)</th>
                <th className="px-4 py-3">Instrumentos / Embalagem</th>
                <th className="px-4 py-3">Entrada / Prazo</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {protocols.map((p) => {
                const condCfg = getReceiptConditionConfig(p.receipt_condition as string | null);
                return (
                  <tr key={String(p.id)} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {String(p.number)}
                      <div className="text-[10px] font-sans font-normal text-slate-400">
                        {String(p.linked_os_count || 0)} O.S. • {String(p.return_protocols_count || 0)} PD •{' '}
                        {String(p.attachments_count || 0)} Foto(s)
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {String(p.customer_trade_name || p.customer_name)}
                      <div className="text-[10px] text-slate-400">
                        {String(p.receipt_method || 'Cliente')} • {String(p.receipt_doc_type || 'NF-e')}:{' '}
                        {String(p.nfe_entry_number || '—')}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-block ${condCfg.color}`}
                      >
                        {String(p.receipt_condition || 'CONFORME')}
                      </span>
                      {Boolean(p.receipt_deviations) && (
                        <div className="text-[10px] text-amber-800 mt-0.5 line-clamp-2 max-w-[200px]">
                          {String(p.receipt_deviations)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-xs">
                      <div className="line-clamp-2">{String(p.items_summary || '—')}</div>
                      {Boolean(p.packaging_description) && (
                        <div className="text-[10px] text-slate-400">
                          Embalagem: {String(p.packaging_description)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      <div>Entrada: {formatDateBR(String(p.entry_date))}</div>
                      <div>Prazo: {formatDateBR(p.due_date as string | null)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                          p.status === 'ABERTO'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {String(p.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                      <button
                        onClick={() => openDeviationModal(p)}
                        title="Desvios (§7.4.3), Ressalva & Fotos"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[11px] font-semibold text-amber-900"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        §7.4.3 / <Paperclip className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleGenerateReturn(Number(p.id))}
                        title="Gerar Protocolo de Devolução herdando os dados desta entrada"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#fdf8eb] border border-[#f4d68c] hover:bg-[#faecc8] text-[11px] font-semibold text-[#8c4911]"
                      >
                        <PackageOpen className="w-3.5 h-3.5" />
                        Devolução
                      </button>
                      <button
                        onClick={() => toggleStatus(Number(p.id), String(p.status))}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      </button>
                      <button
                        onClick={() => {
                          setPreview(p);
                          setTimeout(() => window.print(), 150);
                        }}
                        title="Imprimir / Gerar PDF"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Print Layout */}
      {preview && (
        <div className="hidden print-only space-y-5 text-xs text-slate-900">
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
            <div>
              <div className="text-2xl font-extrabold">{DANMETRO_COMPANY.tradeName}</div>
              <div className="text-[11px] font-semibold text-[#b06510] uppercase">
                {DANMETRO_COMPANY.tagline}
              </div>
              <div className="text-[10px] text-slate-600 mt-1">
                {DANMETRO_COMPANY.legalName} • CNPJ: {DANMETRO_COMPANY.cnpj}
              </div>
              <div className="text-[10px] text-slate-600">{DANMETRO_COMPANY.address}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase text-slate-500 font-bold">
                Protocolo de Recebimento
              </div>
              <div className="text-xl font-extrabold font-mono">{String(preview.number)}</div>
              <div className="text-[11px]">Status: {String(preview.status)}</div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 border border-slate-300 rounded-lg p-3">
            <div className="col-span-2">
              <strong>Cliente:</strong> {String(preview.customer_name)}
            </div>
            <div>
              <strong>Data Entrada:</strong> {formatDateBR(String(preview.entry_date))}
            </div>
            <div>
              <strong>Prazo:</strong> {formatDateBR(preview.due_date as string | null)}
            </div>
          </div>

          <div className="border border-slate-300 rounded-lg p-3 space-y-1.5">
            <div className="font-bold uppercase text-[10px] text-slate-500">
              Dados da Entrada & Inspeção de Recebimento (§7.4.3)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <strong>Forma do recebimento:</strong> {String(preview.receipt_method || 'Cliente')}
              </div>
              <div>
                <strong>Documento:</strong> {String(preview.receipt_doc_type || 'NF-e')} —{' '}
                {String(preview.nfe_entry_number || '—')}
              </div>
              <div>
                <strong>Entregue por:</strong> {String(preview.delivered_by || '—')}
              </div>
              <div>
                <strong>Recebido por:</strong> {String(preview.received_by || '—')}
              </div>
              <div className="col-span-2">
                <strong>Condição física (§7.4.3):</strong> {String(preview.receipt_condition || 'CONFORME')}
              </div>
              {Boolean(preview.receipt_deviations) && (
                <div className="col-span-2">
                  <strong>Desvios registrados:</strong> {String(preview.receipt_deviations)}
                </div>
              )}
              {Boolean(preview.certificate_disclaimer) && (
                <div className="col-span-2 p-2 border border-slate-400 rounded">
                  <strong>{String(preview.certificate_disclaimer)}</strong>
                </div>
              )}
              <div className="col-span-2">
                <strong>Descrição da embalagem:</strong> {String(preview.packaging_description || '—')}
              </div>
              <div className="col-span-2">
                <strong>Instrumentos recebidos:</strong> {String(preview.items_summary || '—')}
              </div>
              <div className="col-span-2">
                <strong>Observações gerais:</strong> {String(preview.notes || '—')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-12">
            <div className="border-t border-slate-500 pt-1 text-center">
              Responsável pela Entrega (Cliente)
            </div>
            <div className="border-t border-slate-500 pt-1 text-center">
              Recebimento — {DANMETRO_COMPANY.tradeName}
            </div>
          </div>
        </div>
      )}

      {/* Modal Desvios §7.4.3 & Fotos */}
      {deviationModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          onClick={() => setDeviationModal(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Inspeção de Recebimento (§7.4.3) & Fotos — {String(deviationModal.number)}
                </h3>
                <p className="text-slate-500">{String(deviationModal.customer_name || '')}</p>
              </div>
              <button
                onClick={() => setDeviationModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleSaveDeviation} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Condição de Recebimento (§7.4.3)
                </label>
                <select
                  value={devForm.receipt_condition}
                  onChange={(e) => setDevForm({ ...devForm, receipt_condition: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {RECEIPT_CONDITIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              {devForm.receipt_condition !== 'CONFORME' && (
                <>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Descrição do Desvio / Avaria / Falta de Acessório
                    </label>
                    <textarea
                      rows={2}
                      value={devForm.receipt_deviations}
                      onChange={(e) => setDevForm({ ...devForm, receipt_deviations: e.target.value })}
                      placeholder="Ex.: Visor trincado, ausência de fonte de alimentação, ponteiro empenado..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Data da Consulta ao Cliente
                      </label>
                      <input
                        type="date"
                        value={devForm.client_consulted_at}
                        onChange={(e) =>
                          setDevForm({ ...devForm, client_consulted_at: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Decisão Formal do Cliente (§7.4.3)
                      </label>
                      <select
                        value={devForm.client_decision}
                        onChange={(e) => setDevForm({ ...devForm, client_decision: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        {CLIENT_DEVIATION_DECISIONS.map((d) => (
                          <option key={d.code} value={d.code}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Ressalva Automática para o Certificado (propagada para O.S. e Certificado)
                    </label>
                    <textarea
                      rows={2}
                      value={devForm.certificate_disclaimer}
                      onChange={(e) =>
                        setDevForm({ ...devForm, certificate_disclaimer: e.target.value })
                      }
                      placeholder="Deixe vazio para gerar automaticamente o texto padrão §7.4.3 ao salvar."
                      className="w-full px-3 py-2 border border-amber-200 bg-amber-50/40 rounded-lg"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Salvar Inspeção §7.4.3
                </button>
              </div>
            </form>

            <div className="pt-3 border-t border-slate-100">
              <AttachmentPanel
                entityType="PROTOCOL"
                entityId={Number(deviationModal.id)}
                attachments={devAttachments}
                onChanged={() => loadProtocolAttachments(Number(deviationModal.id))}
                compact
              />
            </div>
          </div>
        </div>
      )}

      {/* Create Protocol Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Novo Protocolo de Recebimento (PR)</h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                <select
                  required
                  value={form.customer_id}
                  onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Selecione...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.trade_name || c.legal_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Forma do Recebimento</label>
                  <select
                    value={form.receipt_method}
                    onChange={(e) => setForm({ ...form, receipt_method: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {RECEIPT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Documento do Recebimento</label>
                  <select
                    value={form.receipt_doc_type}
                    onChange={(e) => setForm({ ...form, receipt_doc_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {RECEIPT_DOC_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Número Documento / NF-e</label>
                  <input
                    value={form.nfe_entry_number}
                    onChange={(e) => setForm({ ...form, nfe_entry_number: e.target.value })}
                    placeholder="Ex.: NF-e 004891"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Entregue por</label>
                  <input
                    value={form.delivered_by}
                    onChange={(e) => setForm({ ...form, delivered_by: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Data de Entrada</label>
                  <input
                    type="date"
                    value={form.entry_date}
                    onChange={(e) => setForm({ ...form, entry_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prazo Previsto</label>
                  <input
                    type="date"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-amber-50/60 border border-amber-200 space-y-2">
                <label className="block font-bold text-slate-800">
                  Condição de Recebimento (§7.4.3)
                </label>
                <select
                  value={form.receipt_condition}
                  onChange={(e) => setForm({ ...form, receipt_condition: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {RECEIPT_CONDITIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                {form.receipt_condition !== 'CONFORME' && (
                  <>
                    <textarea
                      rows={2}
                      value={form.receipt_deviations}
                      onChange={(e) => setForm({ ...form, receipt_deviations: e.target.value })}
                      placeholder="Descreva o desvio encontrado na inspeção de entrada..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    />
                    <select
                      value={form.client_decision}
                      onChange={(e) => setForm({ ...form, client_decision: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      {CLIENT_DEVIATION_DECISIONS.map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Descrição da Embalagem</label>
                <input
                  value={form.packaging_description}
                  onChange={(e) => setForm({ ...form, packaging_description: e.target.value })}
                  placeholder="Ex.: Estojo plástico original / Caixa de papelão com plástico bolha"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Instrumentos & Acessórios Recebidos *
                </label>
                <textarea
                  required
                  rows={3}
                  value={form.items_summary}
                  onChange={(e) => setForm({ ...form, items_summary: e.target.value })}
                  placeholder="Ex.: 2x Paquímetros em estojo + 1x Balança com fonte..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Observações Gerais</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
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
                  Registrar Protocolo PR
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
