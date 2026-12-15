import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { hasPermission } from '@/lib/rbac';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'search:use');
  if (error) return error;

  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  if (q.length < 1) {
    return NextResponse.json({ results: [] });
  }

  const db = getDb();
  const like = `%${q}%`;
  const role = auth.user.role;

  const orders = hasPermission(role, 'os:view')
    ? (db.prepare(`
    SELECT so.id, so.number, so.status, so.sector, c.legal_name as customer_name, e.name as equipment_name, e.tag as equipment_tag
    FROM service_orders so
    JOIN customers c ON c.id = so.customer_id
    LEFT JOIN equipment e ON e.id = so.equipment_id
    WHERE so.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR e.tag LIKE ? OR e.name LIKE ? OR so.certificate_number LIKE ?
    ORDER BY so.id DESC LIMIT 6
  `).all(like, like, like, like, like, like) as Array<Record<string, unknown>>)
    : [];

  const quotes = hasPermission(role, 'quotes:view')
    ? (db.prepare(`
    SELECT q.id, q.number, q.status, q.total_value, c.legal_name as customer_name
    FROM quotes q
    JOIN customers c ON c.id = q.customer_id
    WHERE q.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ?
    ORDER BY q.id DESC LIMIT 5
  `).all(like, like, like) as Array<Record<string, unknown>>)
    : [];

  const executionOrders = hasPermission(role, 'os:view')
    ? (db.prepare(`
    SELECT oe.id, oe.number, oe.status, c.legal_name as customer_name, qt.number as quote_number
    FROM execution_orders oe
    JOIN customers c ON c.id = oe.customer_id
    LEFT JOIN quotes qt ON qt.id = oe.quote_id
    WHERE oe.number LIKE ? OR qt.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ?
    ORDER BY oe.id DESC LIMIT 4
  `).all(like, like, like, like) as Array<Record<string, unknown>>)
    : [];

  const certificates = hasPermission(role, 'os:view')
    ? (db.prepare(`
    SELECT cc.id, cc.number, cc.status, cc.sector, c.legal_name as customer_name
    FROM calibration_certificates cc
    JOIN customers c ON c.id = cc.customer_id
    WHERE cc.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ?
    ORDER BY cc.id DESC LIMIT 4
  `).all(like, like, like) as Array<Record<string, unknown>>)
    : [];

  const equipment = hasPermission(role, 'equipment:view')
    ? (db.prepare(`
    SELECT e.id, e.name, e.tag, e.serial_number, e.patrimony, e.qr_token, c.legal_name as customer_name
    FROM equipment e
    JOIN customers c ON c.id = e.customer_id
    WHERE e.name LIKE ? OR e.tag LIKE ? OR e.serial_number LIKE ? OR e.patrimony LIKE ? OR e.qr_token LIKE ?
    ORDER BY e.id DESC LIMIT 6
  `).all(like, like, like, like, like) as Array<Record<string, unknown>>)
    : [];

  const customers = hasPermission(role, 'customers:view')
    ? (db.prepare(`
    SELECT id, code, legal_name, trade_name, cnpj, city, state
    FROM customers
    WHERE code LIKE ? OR legal_name LIKE ? OR trade_name LIKE ? OR cnpj LIKE ?
    ORDER BY id DESC LIMIT 5
  `).all(like, like, like, like) as Array<Record<string, unknown>>)
    : [];

  const protocols = hasPermission(role, 'protocols:view')
    ? (db.prepare(`
    SELECT p.id, p.number, p.nfe_entry_number, p.status, c.legal_name as customer_name
    FROM entry_protocols p
    JOIN customers c ON c.id = p.customer_id
    WHERE p.number LIKE ? OR p.nfe_entry_number LIKE ? OR c.legal_name LIKE ?
    ORDER BY p.id DESC LIMIT 4
  `).all(like, like, like) as Array<Record<string, unknown>>)
    : [];

  const returnProtocols = hasPermission(role, 'protocols:view')
    ? (db.prepare(`
    SELECT rp.id, rp.number, rp.status, c.legal_name as customer_name
    FROM return_protocols rp
    JOIN customers c ON c.id = rp.customer_id
    WHERE rp.number LIKE ? OR c.legal_name LIKE ? OR rp.receiver_name LIKE ?
    ORDER BY rp.id DESC LIMIT 4
  `).all(like, like, like) as Array<Record<string, unknown>>)
    : [];

  const standards = hasPermission(role, 'standards:view')
    ? (db.prepare(`
    SELECT id, tag, name, sector, certificate_number
    FROM standard_resources
    WHERE tag LIKE ? OR name LIKE ? OR certificate_number LIKE ?
    ORDER BY id DESC LIMIT 4
  `).all(like, like, like) as Array<Record<string, unknown>>)
    : [];

  const documents = hasPermission(role, 'documents:view')
    ? (db.prepare(`
    SELECT id, code, title, doc_category, sector, revision, status
    FROM controlled_documents
    WHERE code LIKE ? OR title LIKE ? OR sector LIKE ? OR external_reference LIKE ?
    ORDER BY CASE WHEN status = 'VIGENTE' THEN 0 ELSE 1 END, id DESC LIMIT 5
  `).all(like, like, like, like) as Array<Record<string, unknown>>)
    : [];

  const providers = hasPermission(role, 'providers:view')
    ? (db.prepare(`
    SELECT id, code, name, cnpj, provider_type, qualification_status, accreditation_code
    FROM external_providers
    WHERE code LIKE ? OR name LIKE ? OR cnpj LIKE ? OR accreditation_code LIKE ? OR scope_services LIKE ?
    ORDER BY id DESC LIMIT 4
  `).all(like, like, like, like, like) as Array<Record<string, unknown>>)
    : [];

  const results = [
    ...orders.map((o) => ({
      type: 'OS',
      id: o.id,
      title: `${o.number} — ${o.equipment_name || o.sector}`,
      subtitle: `${o.customer_name}${o.equipment_tag ? ` • TAG: ${o.equipment_tag}` : ''}`,
      badge: String(o.status),
      href: `/ordens-servico/${o.id}`,
    })),
    ...executionOrders.map((oe) => ({
      type: 'OE',
      id: oe.id,
      title: `${oe.number} — ${oe.customer_name}`,
      subtitle: oe.quote_number ? `Ordem de Execução • Cotação ${oe.quote_number}` : 'Ordem de Execução',
      badge: String(oe.status),
      href: `/ordens-execucao/${oe.id}`,
    })),
    ...certificates.map((cc) => ({
      type: 'CERT',
      id: cc.id,
      title: `${cc.number} — ${cc.customer_name}`,
      subtitle: `Certificado de Calibração • ${cc.sector}`,
      badge: String(cc.status),
      href: `/certificados/${cc.id}`,
    })),
    ...quotes.map((qt) => ({
      type: 'COTACAO',
      id: qt.id,
      title: `${qt.number} — ${qt.customer_name}`,
      subtitle: `Cotação Comercial`,
      badge: String(qt.status),
      href: `/cotacoes/${qt.id}`,
    })),
    ...protocols.map((pr) => ({
      type: 'PR',
      id: pr.id,
      title: `${pr.number} — ${pr.customer_name}`,
      subtitle: pr.nfe_entry_number ? `Recebimento • Doc: ${pr.nfe_entry_number}` : 'Protocolo de Recebimento',
      badge: String(pr.status),
      href: `/protocolos`,
    })),
    ...returnProtocols.map((rp) => ({
      type: 'PD',
      id: rp.id,
      title: `${rp.number} — ${rp.customer_name}`,
      subtitle: 'Protocolo de Devolução',
      badge: String(rp.status),
      href: `/protocolos-devolucao/${rp.id}`,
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
    ...standards.map((st) => ({
      type: 'PADRAO',
      id: st.id,
      title: `${st.tag} — ${st.name}`,
      subtitle: `${st.sector} • Cert: ${st.certificate_number || '—'}`,
      badge: 'Padrão Lab',
      href: `/agendamento`,
    })),
    ...documents.map((doc) => ({
      type: 'DOCUMENTO',
      id: doc.id,
      title: `${doc.code} Rev.${String(doc.revision).padStart(2, '0')} — ${doc.title}`,
      subtitle: `${doc.doc_category}${doc.sector ? ` • ${doc.sector}` : ''} (§8.3)`,
      badge: String(doc.status),
      href: `/documentos`,
    })),
    ...providers.map((prov) => ({
      type: 'PROVEDOR',
      id: prov.id,
      title: `${prov.code} — ${prov.name}`,
      subtitle: `${prov.provider_type}${prov.accreditation_code ? ` • ${prov.accreditation_code}` : ''}${prov.cnpj ? ` • ${prov.cnpj}` : ''}`,
      badge: String(prov.qualification_status),
      href: `/provedores`,
    })),
  ];

  return NextResponse.json({ results });
}
