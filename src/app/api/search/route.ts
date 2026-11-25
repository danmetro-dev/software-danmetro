import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  if (q.length < 1) {
    return NextResponse.json({ results: [] });
  }

  const db = getDb();
  const like = `%${q}%`;

  const orders = db.prepare(`
    SELECT so.id, so.number, so.status, so.sector, c.legal_name as customer_name, e.name as equipment_name, e.tag as equipment_tag
    FROM service_orders so
    JOIN customers c ON c.id = so.customer_id
    LEFT JOIN equipment e ON e.id = so.equipment_id
    WHERE so.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR e.tag LIKE ? OR e.name LIKE ? OR so.certificate_number LIKE ?
    ORDER BY so.id DESC LIMIT 6
  `).all(like, like, like, like, like, like) as Array<Record<string, unknown>>;

  const quotes = db.prepare(`
    SELECT q.id, q.number, q.status, q.total_value, c.legal_name as customer_name
    FROM quotes q
    JOIN customers c ON c.id = q.customer_id
    WHERE q.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ?
    ORDER BY q.id DESC LIMIT 5
  `).all(like, like, like) as Array<Record<string, unknown>>;

  const equipment = db.prepare(`
    SELECT e.id, e.name, e.tag, e.serial_number, e.patrimony, e.qr_token, c.legal_name as customer_name
    FROM equipment e
    JOIN customers c ON c.id = e.customer_id
    WHERE e.name LIKE ? OR e.tag LIKE ? OR e.serial_number LIKE ? OR e.patrimony LIKE ? OR e.qr_token LIKE ?
    ORDER BY e.id DESC LIMIT 6
  `).all(like, like, like, like, like) as Array<Record<string, unknown>>;

  const customers = db.prepare(`
    SELECT id, code, legal_name, trade_name, cnpj, city, state
    FROM customers
    WHERE code LIKE ? OR legal_name LIKE ? OR trade_name LIKE ? OR cnpj LIKE ?
    ORDER BY id DESC LIMIT 5
  `).all(like, like, like, like) as Array<Record<string, unknown>>;

  const protocols = db.prepare(`
    SELECT p.id, p.number, p.nfe_entry_number, p.status, c.legal_name as customer_name
    FROM entry_protocols p
    JOIN customers c ON c.id = p.customer_id
    WHERE p.number LIKE ? OR p.nfe_entry_number LIKE ? OR c.legal_name LIKE ?
    ORDER BY p.id DESC LIMIT 4
  `).all(like, like, like) as Array<Record<string, unknown>>;

  const standards = db.prepare(`
    SELECT id, tag, name, sector, certificate_number
    FROM standard_resources
    WHERE tag LIKE ? OR name LIKE ? OR certificate_number LIKE ?
    ORDER BY id DESC LIMIT 4
  `).all(like, like, like) as Array<Record<string, unknown>>;

  const results = [
    ...orders.map((o) => ({
      type: 'OS',
      id: o.id,
      title: `${o.number} — ${o.equipment_name || o.sector}`,
      subtitle: `${o.customer_name}${o.equipment_tag ? ` • TAG: ${o.equipment_tag}` : ''}`,
      badge: String(o.status),
      href: `/ordens-servico/${o.id}`,
    })),
    ...quotes.map((qt) => ({
      type: 'COTACAO',
      id: qt.id,
      title: `${qt.number} — ${qt.customer_name}`,
      subtitle: `Cotação Comercial`,
      badge: String(qt.status),
      href: `/cotacoes/${qt.id}`,
    })),
    ...equipment.map((eq) => ({
      type: 'EQUIPAMENTO',
      id: eq.id,
      title: `${eq.name}${eq.tag ? ` (${eq.tag})` : ''}`,
      subtitle: `${eq.customer_name} • QR: ${eq.qr_token}`,
      badge: 'Equipamento',
      href: `/equipamentos?highlight=${eq.id}`,
    })),
    ...customers.map((cu) => ({
      type: 'CLIENTE',
      id: cu.id,
      title: `${cu.code} — ${cu.trade_name || cu.legal_name}`,
      subtitle: `${cu.cnpj || ''} • ${cu.city || ''}/${cu.state || ''}`,
      badge: 'Cliente',
      href: `/clientes?highlight=${cu.id}`,
    })),
    ...protocols.map((pr) => ({
      type: 'PROTOCOLO',
      id: pr.id,
      title: `${pr.number} — ${pr.customer_name}`,
      subtitle: pr.nfe_entry_number ? `NF-e: ${pr.nfe_entry_number}` : 'Protocolo de Entrada',
      badge: String(pr.status),
      href: `/protocolos`,
    })),
    ...standards.map((st) => ({
      type: 'PADRAO',
      id: st.id,
      title: `${st.tag} — ${st.name}`,
      subtitle: `${st.sector} • Cert: ${st.certificate_number || '—'}`,
      badge: 'Padrão Lab',
      href: `/agendamento`,
    })),
  ];

  return NextResponse.json({ results });
}
