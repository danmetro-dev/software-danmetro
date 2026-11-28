'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Printer, Save, CheckCircle2 } from 'lucide-react';
import { DANMETRO_COMPANY, EXECUTION_ORDER_STATUSES } from '@/lib/constants';
import { formatBRL, formatDateBR } from '@/lib/utils';
import { SignaturePad } from '@/components/SignaturePad';

interface OEItem {
  item_index: number;
  os_id: number | null;
  os_number: string;
  description: string;
  sector: string;
  execution_location: string;
  service_type: string;
  executed: 'SIM' | 'NAO' | null;
  observation: string;
}

export default function OrdemExecucaoDetailPage() {
  const params = useParams();
  const id = String(params.id);

  const [oe, setOe] = useState<Record<string, unknown> | null>(null);
  const [items, setItems] = useState<OEItem[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/execution-orders/${id}`);
    if (!res.ok) return;
    const json = await res.json();
    const row = json.executionOrder;
    setOe(row);
    try {
      setItems(JSON.parse(String(row.items_json || '[]')));
    } catch {
      setItems([]);
    }
    setForm({
      status: String(row.status || 'ABERTA'),
      contact_name: String(row.contact_name || ''),
      contact_phone: String(row.contact_phone || ''),
      service_address: String(row.service_address || ''),
      delivery_term: String(row.delivery_term || ''),
      planning_summary: String(row.planning_summary || ''),
      technical_notes: String(row.technical_notes || ''),
      execution_date: String(row.execution_date || ''),
      billing_date: String(row.billing_date || ''),
      billing_responsible: String(row.billing_responsible || ''),
      boleto_date: String(row.boleto_date || ''),
      boleto_responsible: String(row.boleto_responsible || ''),
      satisfaction_date: String(row.satisfaction_date || ''),
      satisfaction_responsible: String(row.satisfaction_responsible || ''),
      invoice_number: String(row.invoice_number || ''),
      mobilization_fee: String(row.mobilization_fee || '0'),
      daily_rate_fee: String(row.daily_rate_fee || '0'),
      discount_value: String(row.discount_value || '0'),
      total_value: String(row.total_value || '0'),
      payment_date: String(row.payment_date || ''),
    });
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await fetch(`/api/execution-orders/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          items,
          mobilization_fee: Number(form.mobilization_fee || 0),
          daily_rate_fee: Number(form.daily_rate_fee || 0),
          discount_value: Number(form.discount_value || 0),
          total_value: Number(form.total_value || 0),
        }),
      });
      await load();
      setNotice('Ordem de Execução salva com sucesso!');
      setTimeout(() => setNotice(''), 2500);
    } finally {
      setSaving(false);
    }
  };

  if (!oe) return <div className="p-8 text-sm text-slate-500">Carregando Ordem de Execução...</div>;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link href="/ordens-execucao" className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4 text-slate-600" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold font-mono text-slate-900">{String(oe.number)}</h1>
              {Boolean(oe.quote_number) && (
                <Link href={`/cotacoes/${oe.quote_id}`} className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 hover:underline">
                  Cotação {String(oe.quote_number)}
                </Link>
              )}
            </div>
            <p className="text-xs text-slate-500">{String(oe.customer_name)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={form.status || 'ABERTA'}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
          >
            {EXECUTION_ORDER_STATUSES.map((s) => (
              <option key={s.code} value={s.code}>Status: {s.label}</option>
            ))}
          </select>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#cf8415] hover:bg-[#b06510] text-white"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Salvando...' : 'Salvar O.E.'}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white"
          >
            <Printer className="w-3.5 h-3.5 text-[#edb94f]" /> Gerar PDF (Modelo Danmetro)
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4" /> {notice}
        </div>
      )}

      {/* PAGE 1: Official Danmetro N48_CotOSExt Operational Layout */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 text-xs">
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            <div className="text-xl font-extrabold text-slate-900">{DANMETRO_COMPANY.tradeName}</div>
            <div className="text-[11px] font-semibold text-[#b06510] uppercase">{DANMETRO_COMPANY.tagline}</div>
            <div className="text-[10px] text-slate-500 mt-1">CNPJ: {DANMETRO_COMPANY.cnpj} • {DANMETRO_COMPANY.city}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase font-bold text-slate-500">Ordem de Execução (Cotação + O.S.)</div>
            <div className="text-xl font-extrabold font-mono text-slate-900">{String(oe.number)}</div>
            {Boolean(oe.quote_number) && (
              <div className="text-[11px] text-slate-600">Cotação Ref.: <strong>{String(oe.quote_number)}</strong></div>
            )}
          </div>
        </div>

        {/* Dados do Cliente + Resumo e Planejamento */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase text-slate-400">Dados do Cliente</div>
            <div><strong>Empresa:</strong> {String(oe.customer_name)}</div>
            <div><strong>CNPJ / IE:</strong> {String(oe.customer_cnpj || '—')} • IE: {String(oe.customer_ie || '—')}</div>
            <div className="grid grid-cols-2 gap-2 no-print">
              <input value={form.contact_name || ''} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} placeholder="Contato" className="px-2 py-1 border border-slate-200 rounded bg-white" />
              <input value={form.contact_phone || ''} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} placeholder="Telefone" className="px-2 py-1 border border-slate-200 rounded bg-white" />
            </div>
            <div className="hidden print-only"><strong>Contato / Tel:</strong> {form.contact_name || '—'} • {form.contact_phone || '—'}</div>
            <div className="no-print">
              <label className="text-[10px] text-slate-500">Endereço de Serviço:</label>
              <input value={form.service_address || ''} onChange={(e) => setForm({ ...form, service_address: e.target.value })} className="w-full px-2 py-1 border border-slate-200 rounded bg-white" />
            </div>
            <div className="hidden print-only"><strong>Endereço de Serviço:</strong> {form.service_address || '—'}</div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-slate-400">Resumo e Planejamento (da Cotação)</span>
              <span className="text-[11px] font-semibold text-slate-700">Prazo: {form.delivery_term || '—'}</span>
            </div>
            <textarea
              rows={4}
              value={form.planning_summary || ''}
              onChange={(e) => setForm({ ...form, planning_summary: e.target.value })}
              className="w-full p-2 border border-slate-200 rounded bg-white no-print"
            />
            <div className="hidden print-only whitespace-pre-line text-slate-800">{form.planning_summary || '—'}</div>
          </div>
        </div>

        {/* Itens a Serem Executados (Cotação + Nº O.S.) */}
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase text-slate-500">Dados do Serviço — Itens a Serem Executados</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-900 text-white text-[11px]">
                <tr>
                  <th className="px-2.5 py-2">Item</th>
                  <th className="px-2.5 py-2">Nº O.S.</th>
                  <th className="px-2.5 py-2">Descrição</th>
                  <th className="px-2.5 py-2 text-center">Executada?</th>
                  <th className="px-2.5 py-2">Observação</th>
                  <th className="px-2.5 py-2">Localização / Tipo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td className="px-2.5 py-2 font-bold text-slate-500">{it.item_index}</td>
                    <td className="px-2.5 py-2 font-mono font-bold whitespace-nowrap">
                      {it.os_id ? (
                        <Link href={`/ordens-servico/${it.os_id}`} className="text-[#b06510] hover:underline">{it.os_number}</Link>
                      ) : (
                        it.os_number
                      )}
                    </td>
                    <td className="px-2.5 py-2 font-medium text-slate-900">{it.description}</td>
                    <td className="px-2.5 py-2 text-center whitespace-nowrap">
                      <div className="inline-flex gap-2 no-print">
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="radio"
                            name={`exec-${idx}`}
                            checked={it.executed === 'SIM'}
                            onChange={() => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], executed: 'SIM' };
                              setItems(copy);
                            }}
                          />
                          Sim
                        </label>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="radio"
                            name={`exec-${idx}`}
                            checked={it.executed === 'NAO'}
                            onChange={() => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], executed: 'NAO' };
                              setItems(copy);
                            }}
                          />
                          Não
                        </label>
                      </div>
                      <span className="hidden print-only font-mono">
                        ({it.executed === 'SIM' ? 'X' : ' '}) Sim ({it.executed === 'NAO' ? 'X' : ' '}) Não
                      </span>
                    </td>
                    <td className="px-2.5 py-2">
                      <input
                        value={it.observation || ''}
                        onChange={(e) => {
                          const copy = [...items];
                          copy[idx] = { ...copy[idx], observation: e.target.value };
                          setItems(copy);
                        }}
                        placeholder="Obs..."
                        className="w-full px-2 py-1 border border-slate-200 rounded no-print"
                      />
                      <span className="hidden print-only">{it.observation || '—'}</span>
                    </td>
                    <td className="px-2.5 py-2 text-[11px] text-slate-600">
                      <div>{it.execution_location}</div>
                      <div className="text-slate-400">{it.service_type}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Parecer Técnico */}
        <div className="space-y-1">
          <div className="text-[10px] font-bold uppercase text-slate-500">Observações Adicionais / Parecer Técnico</div>
          <textarea
            rows={3}
            value={form.technical_notes || ''}
            onChange={(e) => setForm({ ...form, technical_notes: e.target.value })}
            placeholder="Registre ocorrências de campo, pendências ou parecer técnico..."
            className="w-full p-2.5 border border-slate-200 rounded-lg no-print"
          />
          <div className="hidden print-only min-h-[56px] border border-slate-300 rounded p-2 whitespace-pre-line">
            {form.technical_notes || ''}
          </div>
        </div>

        {/* Print Signatures */}
        <div className="hidden print-only grid-cols-2 gap-6 pt-4 print-break-inside-avoid" style={{ display: undefined }}>
          <div className="grid grid-cols-2 gap-6">
            <div className="border border-slate-300 rounded p-3 text-center">
              <div className="h-16 flex items-center justify-center">
                {Boolean(oe.tech_signature_data) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={String(oe.tech_signature_data)} alt="Assinatura Técnico" className="max-h-14" />
                )}
              </div>
              <div className="border-t border-slate-400 pt-1 font-semibold">Assinatura do Técnico</div>
            </div>
            <div className="border border-slate-300 rounded p-3 text-center">
              <div className="h-16 flex items-center justify-center">
                {Boolean(oe.client_signature_data) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={String(oe.client_signature_data)} alt="Assinatura Cliente" className="max-h-14" />
                )}
              </div>
              <div className="border-t border-slate-400 pt-1 font-semibold">Assinatura do Cliente</div>
            </div>
          </div>
        </div>
      </div>

      {/* PAGE 2: Danmetro Acompanhamento & Resumo Financeiro (N48_CotOSExt Page 2!) */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 text-xs print-break-inside-avoid">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-2">
          Acompanhamento Operacional & Fechamento Financeiro (Modelo Danmetro)
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Acompanhamento */}
          <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-100 text-[11px] text-slate-700">
              <tr>
                <th className="px-3 py-2 text-left">ACOMPANHAMENTO</th>
                <th className="px-3 py-2 text-left">DATA</th>
                <th className="px-3 py-2 text-left">RESPONSÁVEL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="px-3 py-2 font-bold">FATURAMENTO</td>
                <td className="px-3 py-2">
                  <input type="date" value={form.billing_date || ''} onChange={(e) => setForm({ ...form, billing_date: e.target.value })} className="px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{formatDateBR(form.billing_date)}</span>
                </td>
                <td className="px-3 py-2">
                  <input value={form.billing_responsible || ''} onChange={(e) => setForm({ ...form, billing_responsible: e.target.value })} placeholder="Nome" className="w-full px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{form.billing_responsible || '—'}</span>
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold">ENVIO BOLETO</td>
                <td className="px-3 py-2">
                  <input type="date" value={form.boleto_date || ''} onChange={(e) => setForm({ ...form, boleto_date: e.target.value })} className="px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{formatDateBR(form.boleto_date)}</span>
                </td>
                <td className="px-3 py-2">
                  <input value={form.boleto_responsible || ''} onChange={(e) => setForm({ ...form, boleto_responsible: e.target.value })} placeholder="Nome" className="w-full px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{form.boleto_responsible || '—'}</span>
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold">PESQUISA SATISF.</td>
                <td className="px-3 py-2">
                  <input type="date" value={form.satisfaction_date || ''} onChange={(e) => setForm({ ...form, satisfaction_date: e.target.value })} className="px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{formatDateBR(form.satisfaction_date)}</span>
                </td>
                <td className="px-3 py-2">
                  <input value={form.satisfaction_responsible || ''} onChange={(e) => setForm({ ...form, satisfaction_responsible: e.target.value })} placeholder="Nome" className="w-full px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{form.satisfaction_responsible || '—'}</span>
                </td>
              </tr>
            </tbody>
          </table>

          {/* Right: Financial Summary */}
          <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="px-3 py-2 font-bold bg-slate-50 w-48">NOTA FISCAL</td>
                <td className="px-3 py-2">
                  <input value={form.invoice_number || ''} onChange={(e) => setForm({ ...form, invoice_number: e.target.value })} placeholder="Nº NFS-e / NF-e" className="w-full px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{form.invoice_number || '—'}</span>
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold bg-slate-50">TAXA DE MOBILIZAÇÃO</td>
                <td className="px-3 py-2">
                  <input type="number" step="0.01" value={form.mobilization_fee || '0'} onChange={(e) => setForm({ ...form, mobilization_fee: e.target.value })} className="w-full px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{formatBRL(Number(form.mobilization_fee))}</span>
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold bg-slate-50">DIÁRIA TÉCNICA</td>
                <td className="px-3 py-2">
                  <input type="number" step="0.01" value={form.daily_rate_fee || '0'} onChange={(e) => setForm({ ...form, daily_rate_fee: e.target.value })} className="w-full px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{formatBRL(Number(form.daily_rate_fee))}</span>
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold bg-slate-50">DESCONTO</td>
                <td className="px-3 py-2">
                  <input type="number" step="0.01" value={form.discount_value || '0'} onChange={(e) => setForm({ ...form, discount_value: e.target.value })} className="w-full px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{formatBRL(Number(form.discount_value))}</span>
                </td>
              </tr>
              <tr className="bg-[#fdf8eb]">
                <td className="px-3 py-2 font-extrabold text-slate-900">VALOR TOTAL</td>
                <td className="px-3 py-2 font-extrabold text-slate-900">
                  <input type="number" step="0.01" value={form.total_value || '0'} onChange={(e) => setForm({ ...form, total_value: e.target.value })} className="w-full px-2 py-1 border border-amber-300 rounded bg-white font-bold no-print" />
                  <span className="hidden print-only">{formatBRL(Number(form.total_value))}</span>
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold bg-slate-50">DATA DE PAGAMENTO</td>
                <td className="px-3 py-2">
                  <input type="date" value={form.payment_date || ''} onChange={(e) => setForm({ ...form, payment_date: e.target.value })} className="px-2 py-1 border border-slate-200 rounded no-print" />
                  <span className="hidden print-only">{formatDateBR(form.payment_date)}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Screen Signature Pads */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 no-print">
        <SignaturePad
          title="Assinatura Digital — Técnico DANMETRO"
          defaultSignerName=""
          existingSignature={oe.tech_signature_data as string | null}
          existingSignedBy={oe.tech_signed_by as string | null}
          existingSignedAt={oe.tech_signed_at as string | null}
          onSave={async (dataUrl, signerName) => {
            await fetch(`/api/execution-orders/${id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'save_signature', role: 'tech', signature_data: dataUrl, signed_by: signerName }),
            });
            await load();
          }}
        />
        <SignaturePad
          title="Assinatura Digital — Cliente"
          defaultSignerName={form.contact_name || ''}
          existingSignature={oe.client_signature_data as string | null}
          existingSignedBy={oe.client_signed_by as string | null}
          existingSignedAt={oe.client_signed_at as string | null}
          onSave={async (dataUrl, signerName) => {
            await fetch(`/api/execution-orders/${id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'save_signature', role: 'client', signature_data: dataUrl, signed_by: signerName }),
            });
            await load();
          }}
        />
      </div>
    </div>
  );
}
