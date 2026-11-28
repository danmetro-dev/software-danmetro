import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'dashboard:view');
  if (error) return error;

  const db = getDb();
  const users = db
    .prepare(
      'SELECT id, name, email, role, sector, phone, company_id, job_title, is_technician, is_seller, active FROM users WHERE active = 1 ORDER BY name'
    )
    .all();
  const companies = db
    .prepare(
      'SELECT id, code, trade_name, legal_name, cnpj, city, state, is_default FROM companies WHERE active = 1 ORDER BY is_default DESC, trade_name'
    )
    .all();
  const catalog = db.prepare('SELECT * FROM service_catalog WHERE active = 1 ORDER BY code ASC').all();
  const standards = db.prepare('SELECT * FROM standard_resources ORDER BY sector ASC, tag ASC').all();
  const customers = db.prepare('SELECT id, code, legal_name, trade_name, cnpj, city, state, phone, email, seller_name, status FROM customers ORDER BY legal_name ASC').all();
  const protocols = db.prepare(`
    SELECT p.id, p.number, p.customer_id, p.status, c.legal_name as customer_name
    FROM entry_protocols p
    JOIN customers c ON c.id = p.customer_id
    ORDER BY p.id DESC
  `).all();

  return NextResponse.json({ users, companies, catalog, standards, customers, protocols });
}
