'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Printer, Save, CheckCircle2 } from 'lucide-react';
import { DANMETRO_COMPANY, DELIVERY_METHODS, DELIVERY_DOC_TYPES } from '@/lib/constants';
import { formatDateBR } from '@/lib/utils';
import { SignaturePad } from '@/components/SignaturePad';

export default function ProtocoloDevolucaoDetailPage() {
  const params = useParams();
  const id = String(params.id);
  const [data, setData] = useState<{
    protocol: Record<string, unknown>;
    linkedOrders: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
  } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/return-protocols/${id}`);
    if (!res.ok) return;
    const json = await res.json();
    setData(json);
    const p = json.protocol;
    setForm({
      delivery_method: String(p.delivery_method || 'Entrega Empresa'),
      delivery_doc_type: String(p.delivery_doc_type || 'Recibo de Devolução'),
      delivery_doc_number: String(p.delivery_doc_number || ''),
      carrier_name: String(p.carrier_name || ''),
      tracking_code: String(p.tracking_code || ''),
      packaging_description: String(p.packaging_description || ''),
      return_date: String(p.return_date || ''),
      received_at_client_date: String(p.received_at_client_date || ''),
      receiver_name: String(p.receiver_name || ''),
      receiver_cpf: String(p.receiver_cpf || ''),
      notes: String(p.notes || ''),
    });
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    await fetch(`/api/return-protocols/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    await load();
    setNotice('Dados da devolução salvos!');
    setTimeout(() => setNotice(''), 2500);
  };

  if (!data) return <div className="p-8 text-sm text-slate-500">Carregando Protocolo de Devolução...</div>;

  const { protocol, linkedOrders } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link href="/protocolos-devolucao" className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4 text-slate-600" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold font-mono text-slate-900">{String(protocol.number)}</h1>
              <span className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${
                protocol.status === 'DEVOLVIDO' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                {protocol.status === 'DEVOLVIDO' ? 'Devolvido & Assinado' : 'Pendente Assinatura'}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {String(protocol.customer_name)} {protocol.entry_protocol_number ? `• Origem: ${protocol.entry_protocol_number}` : ''}
            </p>
          </div>
        </div>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
        >
          <Printer className="w-4 h-4 text-[#edb94f]" /> Gerar PDF Devolução
        </button>
      </div>

      {notice && (
        <div className="px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4" /> {notice}
        </div>
      )}

      {/* Official Document Layout (HEX_serProtocoloDev model — renders cleanly on screen & A4 PDF!) */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 text-xs">
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            <div className="text-xl font-extrabold text-slate-900">{DANMETRO_COMPANY.tradeName}</div>
            <div className="text-[11px] font-semibold text-[#b06510] uppercase">{DANMETRO_COMPANY.tagline}</div>
            <div className="text-[10px] text-slate-500 mt-1">{DANMETRO_COMPANY.legalName} • CNPJ: {DANMETRO_COMPANY.cnpj}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase font-bold text-slate-500">Protocolo de Devolução</div>
            <div className="text-xl font-extrabold font-mono text-slate-900">{String(protocol.number)}</div>
            {Boolean(protocol.entry_protocol_number) && (
              <div className="text-[11px] text-slate-600">Ref. Entrada: <strong>{String(protocol.entry_protocol_number)}</strong></div>
            )}
          </div>
        </div>

        {/* Boxed Header Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
          <div className="sm:col-span-2">
            <span className="text-[10px] uppercase text-slate-400 block font-semibold">Cliente</span>
            <strong>{String(protocol.customer_name)}</strong>
            <div className="text-[11px] text-slate-500">CNPJ: {String(protocol.customer_cnpj || '—')}</div>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-400 block font-semibold">Data Entrada</span>
            <strong>{formatDateBR(protocol.entry_date as string | null)}</strong>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-400 block font-semibold">Data Devolução</span>
            <strong>{formatDateBR(String(protocol.return_date))}</strong>
          </div>
        </div>

        {/* Inherited Dados da Entrada */}
        {Boolean(protocol.entry_protocol_number) && (
          <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
            <div className="text-[10px] font-bold uppercase text-slate-500">Dados da Entrada (Herdados de {String(protocol.entry_protocol_number)})</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div><strong>Forma recebimento:</strong> {String(protocol.entry_receipt_method || 'Cliente')}</div>
              <div><strong>Documento:</strong> {String(protocol.entry_receipt_doc_type || 'NF-e')} {String(protocol.entry_nfe || '')}</div>
              <div><strong>Embalagem entrada:</strong> {String(protocol.entry_packaging || '—')}</div>
            </div>
          </div>
        )}

        {/* Linked Equipment / O.S. */}
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase text-slate-500">Equipamentos / Ordens de Serviço Devolvidos</div>
          {linkedOrders.length > 0 ? (
            <table className="w-full text-left border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-900 text-white text-[11px]">
                <tr>
                  <th className="px-3 py-2">O.S.</th>
                  <th className="px-3 py-2">Equipamento / TAG / Série</th>
                  <th className="px-3 py-2">Certificado</th>
                  <th className="px-3 py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {linkedOrders.map((os) => (
                  <tr key={String(os.id)}>
                    <td className="px-3 py-2 font-mono font-bold">
                      <Link href={`/ordens-servico/${os.id}`} className="hover:underline">{String(os.number)}</Link>
                    </td>
                    <td className="px-3 py-2">
                      <strong>{String(os.equipment_name || '—')}</strong>
                      {Boolean(os.equipment_tag) && ` • TAG: ${os.equipment_tag}`}
                      {Boolean(os.equipment_serial) && ` • Série: ${os.equipment_serial}`}
                    </td>
                    <td className="px-3 py-2 font-mono">{String(os.certificate_number || '—')}</td>
                    <td className="px-3 py-2 font-semibold text-emerald-700">Devolvido</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              {String(protocol.items_summary || 'Nenhum item discriminado.')}
            </div>
          )}
        </div>

        {/* Dados de Saída (Editable on screen, clean text on print) */}
        <div className="border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="text-[10px] font-bold uppercase text-slate-500">Dados de Saída</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Forma de Saída</label>
              <select value={form.delivery_method || ''} onChange={(e) => setForm({ ...form, delivery_method: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white">
                {DELIVERY_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Documento Entrega</label>
              <select value={form.delivery_doc_type || ''} onChange={(e) => setForm({ ...form, delivery_doc_type: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white">
                {DELIVERY_DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nº Doc. Entrega</label>
              <input value={form.delivery_doc_number || ''} onChange={(e) => setForm({ ...form, delivery_doc_number: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Transportador</label>
              <input value={form.carrier_name || ''} onChange={(e) => setForm({ ...form, carrier_name: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Localizador / Rastreio</label>
              <input value={form.tracking_code || ''} onChange={(e) => setForm({ ...form, tracking_code: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Data Recebimento Cliente</label>
              <input type="date" value={form.received_at_client_date || ''} onChange={(e) => setForm({ ...form, received_at_client_date: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nome Completo Recebedor</label>
              <input value={form.receiver_name || ''} onChange={(e) => setForm({ ...form, receiver_name: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">CPF do Recebedor</label>
              <input value={form.receiver_cpf || ''} onChange={(e) => setForm({ ...form, receiver_cpf: e.target.value })} placeholder="000.000.000-00" className="w-full px-2.5 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Embalagem Saída</label>
              <input value={form.packaging_description || ''} onChange={(e) => setForm({ ...form, packaging_description: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div className="sm:col-span-3">
              <label className="block font-semibold text-slate-700 mb-1">Observações Gerais</label>
              <textarea rows={2} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-2.5 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <button onClick={handleSave} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                <Save className="w-4 h-4 text-[#edb94f]" /> Salvar Dados de Saída
              </button>
            </div>
          </div>

          {/* Print Summary of Saída + Signature Box */}
          <div className="hidden print-only space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <div><strong>Forma de Saída:</strong> {form.delivery_method}</div>
              <div><strong>Documento:</strong> {form.delivery_doc_type} {form.delivery_doc_number}</div>
              <div><strong>Transportador / Localizador:</strong> {form.carrier_name || '—'} {form.tracking_code ? `(${form.tracking_code})` : ''}</div>
              <div><strong>Data de recebimento:</strong> {form.received_at_client_date ? formatDateBR(form.received_at_client_date) : '____/____/______'}</div>
              <div className="col-span-2"><strong>Embalagem:</strong> {form.packaging_description || '—'}</div>
              <div className="col-span-2"><strong>Observações:</strong> {form.notes || '—'}</div>
            </div>
            <div className="border border-slate-400 rounded-lg p-4 mt-4 print-break-inside-avoid">
              <div className="h-20 flex items-center justify-center">
                {Boolean(protocol.receiver_signature_data) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={String(protocol.receiver_signature_data)} alt="Assinatura Recebimento" className="max-h-16 object-contain" />
                ) : (
                  <span className="text-slate-300">Assinatura do Responsável pelo Recebimento</span>
                )}
              </div>
              <div className="border-t border-slate-400 pt-2 grid grid-cols-2 gap-4 text-[11px]">
                <div><strong>Nome completo:</strong> {form.receiver_name || '________________________________'}</div>
                <div><strong>CPF:</strong> {form.receiver_cpf || '________________________'}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Digital Signature Pad (Screen Only) */}
      <div className="no-print">
        <SignaturePad
          title="Assinatura Digital — Responsável pelo Recebimento (Cliente)"
          defaultSignerName={form.receiver_name || ''}
          existingSignature={protocol.receiver_signature_data as string | null}
          existingSignedBy={protocol.receiver_name as string | null}
          existingSignedAt={protocol.received_at_client_date as string | null}
          onSave={async (dataUrl, signerName) => {
            await fetch(`/api/return-protocols/${id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'save_signature',
                signature_data: dataUrl,
                receiver_name: signerName,
                receiver_cpf: form.receiver_cpf,
              }),
            });
            await load();
            setNotice('Assinatura de devolução confirmada e Protocolo de Entrada finalizado!');
          }}
        />
      </div>
    </div>
  );
}
