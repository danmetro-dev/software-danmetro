import { NextRequest, NextResponse } from 'next/server';
import { getDb, generateQrToken, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'equipment:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const customerId = req.nextUrl.searchParams.get('customerId') || '';
  const sector = req.nextUrl.searchParams.get('sector') || '';
  const status = req.nextUrl.searchParams.get('status') || '';

  const conds: string[] = [];
  const params: (string | number)[] = [];

  if (q) {
    conds.push('(e.name LIKE ? OR e.tag LIKE ? OR e.serial_number LIKE ? OR e.patrimony LIKE ? OR e.qr_token LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like, like);
  }
  if (customerId) {
    conds.push('e.customer_id = ?');
    params.push(Number(customerId));
  }
  if (sector) {
    conds.push('e.sector = ?');
    params.push(sector);
  }
  if (status) {
    conds.push('e.status = ?');
    params.push(status);
  }

  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const equipment = db.prepare(`
    SELECT e.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
      (SELECT COUNT(*) FROM service_orders so WHERE so.equipment_id = e.id) as os_count,
      (SELECT so.number FROM service_orders so WHERE so.equipment_id = e.id ORDER BY so.id DESC LIMIT 1) as last_os_number
    FROM equipment e
    JOIN customers c ON c.id = e.customer_id
    ${where}
    ORDER BY e.id DESC
  `).all(...params);

  return NextResponse.json({ equipment });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, 'equipment:write');
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  if (!body.customer_id || !body.name?.trim()) {
    return NextResponse.json({ error: 'Cliente e descrição do equipamento são obrigatórios.' }, { status: 400 });
  }

  const qrToken = generateQrToken('DM');
  let nextCal = body.next_calibration_date || null;
  if (!nextCal && body.last_calibration_date && body.periodicity_days) {
    const d = new Date(`${body.last_calibration_date}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      d.setDate(d.getDate() + Number(body.periodicity_days));
      nextCal = d.toISOString().slice(0, 10);
    }
  }

  const info = db.prepare(`
    INSERT INTO equipment (
      customer_id, qr_token, name, tag, serial_number, patrimony, model, manufacturer,
      location, sector, range_min, range_max, unit, calibration_points, acceptance_criteria,
      periodicity_days, last_calibration_date, next_calibration_date, contract_name, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    Number(body.customer_id),
    qrToken,
    body.name.trim(),
    body.tag?.trim() || null,
    body.serial_number?.trim() || null,
    body.patrimony?.trim() || null,
    body.model?.trim() || null,
    body.manufacturer?.trim() || null,
    body.location?.trim() || null,
    body.sector || 'Calibrações diversas',
    body.range_min?.trim() || null,
    body.range_max?.trim() || null,
    body.unit?.trim() || null,
    body.calibration_points?.trim() || null,
    body.acceptance_criteria?.trim() || null,
    Number(body.periodicity_days || 365),
    body.last_calibration_date || null,
    nextCal,
    body.contract_name?.trim() || null,
    body.status || 'ATIVO',
    body.notes?.trim() || null
  );

  const id = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'EQUIPMENT',
    entityId: id,
    entityCode: body.tag?.trim() || qrToken,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Equipamento "${body.name.trim()}" cadastrado com etiqueta QR ${qrToken}.`,
  });

  const item = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
  return NextResponse.json({ equipment: item }, { status: 201 });
}
