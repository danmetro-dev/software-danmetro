'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Printer,
  Wand2,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
  FileCheck2,
} from 'lucide-react';
import { DANMETRO_COMPANY, QUOTE_STATUSES, getQuoteStatusConfig, getOsStatusConfig } from '@/lib/constants';
import { formatBRL, formatDateBR, formatDateTimeBR } from '@/lib/utils';

export default function CotacaoDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id);
  const [data, setData] = useState<{
    quote: Record<string, unknown>;
    items: Array<Record<string, unknown>>;
    linkedOrders: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
  } | null>(null);
  const [converting, setConverting] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/quotes/${id}`);
    if (res.ok) setData(await res.json());
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStatusChange = async (newStatus: string) => {
    await fetch(`/api/quotes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    await load();
    setNotice('Status atualizado e registrado na auditoria!');
    setTimeout(() => setNotice(''), 2500);
  };

  const handleConvertToOS = async () => {
    setConverting(true);
    try {
      const res = await fetch(`/api/quotes/${id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (res.ok) {
        await load();
        setNotice(`Gerada(s) ${json.createdOrders.length} O.S. com vínculo automático à cotação!`);
      }
    } finally {
      setConverting(false);
    }
  };

  const handlePrintPdf = async () => {
    if (data?.quote) {
      await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'QUOTE',
          entityId: Number(data.quote.id),
          entityCode: String(data.quote.number),
          action: 'PDF_EXPORTED',
          summary: `PDF da Proposta Comercial ${data.quote.number} gerado/impresso.`,
        }),
      });
    }
    window.print();
  };

  if (!data) return <div className="p-8 text-sm text-slate-500">Carregando cotação...</div>;

  const { quote, items, linkedOrders, auditLogs } = data;
  const st = getQuoteStatusConfig(String(quote.status));

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link href="/cotacoes" className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4 text-slate-600" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900">
                {String(quote.number)} {Number(quote.revision || 0) > 0 ? `(Rev. ${quote.revision})` : ''}
              </h1>
              <span className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${st.color}`}>{st.label}</span>
            </div>
            <p className="text-xs text-slate-500">{String(quote.customer_trade_name || quote.customer_name)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={String(quote.status)}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
          >
            {QUOTE_STATUSES.map((s) => (
              <option key={s.code} value={s.code}>Status: {s.label}</option>
            ))}
          </select>

          <button
            onClick={handleConvertToOS}
            disabled={converting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#cf8415] hover:bg-[#b06510] text-white shadow-xs"
          >
            <Wand2 className="w-3.5 h-3.5" />
            {converting ? 'Gerando O.S....' : 'Aprovar e Gerar O.S.'}
          </button>

          <button
            onClick={async () => {
              const res = await fetch('/api/execution-orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ quote_id: Number(id) }),
              });
              const json = await res.json();
              if (res.ok && json.executionOrder?.id) {
                router.push(`/ordens-execucao/${json.executionOrder.id}`);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-[#cf8415]" />
            Gerar Ordem de Execução
          </button>

          <button
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Printer className="w-3.5 h-3.5 text-[#edb94f]" />
            Gerar PDF Proposta
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4" />
          {notice}
        </div>
      )}

      {/* Proposal Document Card (Works beautifully BOTH on screen AND in PDF Print!) */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 lg:p-8 shadow-2xs space-y-6">
        {/* Proposal Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-900 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-slate-900 flex items-center justify-center relative overflow-hidden">
                <div className="absolute inset-x-0 bottom-0 h-1 bg-[#cf8415]" />
                <span className="text-white font-bold text-sm">DM</span>
              </div>
              <div>
                <div className="text-xl font-extrabold tracking-tight text-slate-900">{DANMETRO_COMPANY.tradeName}</div>
                <div className="text-[11px] font-semibold text-[#b06510] uppercase tracking-wider">{DANMETRO_COMPANY.tagline}</div>
              </div>
            </div>
            <div className="text-xs text-slate-500 mt-2">
              {DANMETRO_COMPANY.legalName} • CNPJ: {DANMETRO_COMPANY.cnpj}
              <br />
              {DANMETRO_COMPANY.city} • {DANMETRO_COMPANY.phone} • {DANMETRO_COMPANY.email}
            </div>
          </div>

          <div className="sm:text-right">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Proposta Comercial</div>
            <div className="text-2xl font-extrabold text-slate-900">{String(quote.number)}</div>
            <div className="text-xs text-slate-500">
              Emissão: {formatDateBR(String(quote.created_at))} • Validade: <strong>{String(quote.validity_term)}</strong>
            </div>
            <div className="text-xs text-slate-500">Vendedor: {String(quote.seller_name)}</div>
          </div>
        </div>

        {/* Client & Commercial Conditions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-[10px] font-bold uppercase text-slate-400">Dados do Cliente</div>
            <div className="font-bold text-sm text-slate-900">{String(quote.customer_name)}</div>
            <div className="text-slate-600">CNPJ: {String(quote.customer_cnpj || '—')}</div>
            <div className="text-slate-600">
              {String(quote.customer_address || '')} — {String(quote.customer_city || '')}/{String(quote.customer_state || '')}
            </div>
            <div className="text-slate-600 pt-1">
              Contato: <strong>{String(quote.contact_name || '—')}</strong> • {String(quote.contact_phone || quote.customer_phone || '')} • {String(quote.contact_email || quote.customer_email || '')}
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 gap-2">
            <div className="col-span-2 text-[10px] font-bold uppercase text-slate-400">Condições Comerciais</div>
            <div><span className="text-slate-400 block">Tipo</span><strong>{String(quote.service_type)}</strong></div>
            <div><span className="text-slate-400 block">Pagamento</span><strong>{String(quote.payment_condition)}</strong></div>
            <div><span className="text-slate-400 block">Prazo de Entrega</span><strong>{String(quote.delivery_term)}</strong></div>
            <div><span className="text-slate-400 block">Transporte</span><strong>{String(quote.transport)}</strong></div>
          </div>
        </div>

        {/* Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-900 text-white">
              <tr>
                <th className="px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">Descrição do Serviço / Instrumento</th>
                <th className="px-3 py-2.5">Setor / Local</th>
                <th className="px-3 py-2.5 text-center">Qtd</th>
                <th className="px-3 py-2.5 text-right">Unitário</th>
                <th className="px-3 py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((it) => (
                <tr key={String(it.id)}>
                  <td className="px-3 py-3 font-bold text-slate-500">{String(it.item_index)}</td>
                  <td className="px-3 py-3">
                    <div className="font-semibold text-slate-900">{String(it.description)}</div>
                    <div className="text-[11px] text-slate-500">
                      {it.procedure_code ? `Procedimento ${it.procedure_code} • ` : ''}
                      Modalidade: {String(it.calibration_kind || 'Rastreável')}
                      {it.equipment_tag ? ` • TAG: ${it.equipment_tag}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="text-slate-800">{String(it.sector)}</div>
                    <div className="text-[11px] text-slate-500">{String(it.execution_location)}</div>
                  </td>
                  <td className="px-3 py-3 text-center font-semibold">{String(it.quantity)}</td>
                  <td className="px-3 py-3 text-right">{formatBRL(Number(it.unit_price))}</td>
                  <td className="px-3 py-3 text-right font-bold text-slate-900">{formatBRL(Number(it.total_price))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#fdf8eb] border-t-2 border-[#cf8415]">
                <td colSpan={5} className="px-3 py-3 text-right font-bold text-slate-900 uppercase">
                  Valor Total da Proposta
                </td>
                <td className="px-3 py-3 text-right text-base font-extrabold text-slate-900">
                  {formatBRL(Number(quote.total_value))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {Boolean(quote.notes) && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Observações & Escopo</div>
            <p className="text-slate-700 whitespace-pre-line">{String(quote.notes)}</p>
          </div>
        )}
      </div>

      {/* Linked Service Orders + Audit Trail (Screen Only) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 no-print">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#cf8415]" />
            Ordens de Serviço Geradas ({linkedOrders.length})
          </h3>
          {linkedOrders.length === 0 ? (
            <p className="text-slate-400">Nenhuma O.S. gerada ainda. Clique em &ldquo;Aprovar e Gerar O.S.&rdquo; acima.</p>
          ) : (
            <div className="space-y-2">
              {linkedOrders.map((os) => {
                const osSt = getOsStatusConfig(String(os.status));
                return (
                  <Link
                    key={String(os.id)}
                    href={`/ordens-servico/${os.id}`}
                    className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-[#cf8415]"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{String(os.number)} (Item {String(os.quote_item_index || '—')})</div>
                      <div className="text-slate-500">{String(os.summary || os.sector)}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${osSt.color}`}>{osSt.code}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#cf8415]" />
            Auditoria da Cotação
          </h3>
          <div className="space-y-2.5 max-h-60 overflow-y-auto">
            {auditLogs.map((log) => (
              <div key={String(log.id)} className="border-l-2 border-slate-200 pl-3">
                <div className="font-semibold text-slate-800">{String(log.summary)}</div>
                <div className="text-[11px] text-slate-400">
                  {String(log.actor_name)} • {formatDateTimeBR(String(log.created_at))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
