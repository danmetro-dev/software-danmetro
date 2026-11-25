import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const status = req.nextUrl.searchParams.get('status') || '';

  const conds: string[] = [];
  const params: string[] = [];
  if (q) {
    conds.push('(c.code LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR c.cnpj LIKE ? OR c.city LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (status) {
    conds.push('c.status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const customers = db.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM equipment e WHERE e.customer_id = c.id) as equipment_count,
      (SELECT COUNT(*) FROM service_orders so WHERE so.customer_id = c.id) as os_count,
      (SELECT COUNT(*) FROM quotes q WHERE q.customer_id = c.id) as quotes_count
    FROM customers c
    ${where}
    ORDER BY c.legal_name ASC
  `).all(...params);

  return NextResponse.json({ customers });
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const body = await req.json();

  if (!body.legal_name?.trim()) {
    return NextResponse.json({ error: 'Razão Social é obrigatória.' }, { status: 400 });
  }

  const maxCode = (db.prepare('SELECT MAX(CAST(code AS INTEGER)) as m FROM customers').get() as { m: number | null }).m || 650;
  const code = body.code?.trim() || String(maxCode + 1);

  const info = db.prepare(`
    INSERT INTO customers (
      code, legal_name, trade_name, cnpj, ie, category, phone, email, address, city, state, seller_name, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    code,
    body.legal_name.trim(),
    body.trade_name?.trim() || null,
    body.cnpj?.trim() || null,
    body.ie?.trim() || null,
    body.category || 'Serviço',
    body.phone?.trim() || null,
    body.email?.trim() || null,
    body.address?.trim() || null,
    body.city?.trim() || null,
    body.state?.trim() || null,
    body.seller_name || 'Mayara Tamires',
    body.status || 'ATIVO',
    body.notes?.trim() || null
  );

  const id = Number(info.lastInsertRowid);

  if (body.contact_name?.trim()) {
    db.prepare(`
      INSERT INTO customer_contacts (customer_id, name, department, phone, email, is_primary)
      VALUES (?, ?, ?, ?, ?, 1)
    `).run(
      id,
      body.contact_name.trim(),
      body.contact_department?.trim() || null,
      body.contact_phone?.trim() || body.phone?.trim() || null,
      body.contact_email?.trim() || body.email?.trim() || null
    );
  }

  logAudit(db, {
    entityType: 'CUSTOMER',
    entityId: id,
    entityCode: `${code} - ${body.trade_name || body.legal_name}`,
    action: 'CREATED',
    actorName: body.actorName || 'Mayara Tamires',
    summary: `Cliente ${code} (${body.legal_name.trim()}) cadastrado.`,
  });

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  return NextResponse.json({ customer }, { status: 201 });
}
