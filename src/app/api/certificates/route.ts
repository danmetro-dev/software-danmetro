import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextDocumentNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'os:view');
  if (error) return error;

  const db = getDb();
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const status = req.nextUrl.searchParams.get('status') || '';

  const conds: string[] = [];
  const params: string[] = [];
  if (q) {
    conds.push('(cc.number LIKE ? OR so.number LIKE ? OR c.legal_name LIKE ? OR c.trade_name LIKE ? OR e.name LIKE ? OR e.tag LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  if (status) {
    conds.push('cc.status = ?');
    params.push(status);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const certificates = db.prepare(`
    SELECT cc.*,
      so.number as os_number,
      c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
      e.name as equipment_name, e.tag as equipment_tag, e.serial_number as equipment_serial, e.qr_token as equipment_qr
    FROM calibration_certificates cc
    JOIN customers c ON c.id = cc.customer_id
    LEFT JOIN service_orders so ON so.id = cc.service_order_id
    LEFT JOIN equipment e ON e.id = cc.equipment_id
    ${where}
    ORDER BY cc.id DESC
  `).all(...params);

  const sequences = db.prepare('SELECT * FROM document_sequences ORDER BY doc_type ASC').all();

  return NextResponse.json({ certificates, sequences });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:create']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  let customerId = body.customer_id ? Number(body.customer_id) : 0;
  let equipmentId = body.equipment_id ? Number(body.equipment_id) : null;
  let sector = body.sector || 'Calibrações diversas';
  let calibrationType = body.calibration_type || 'Calibração rastreável';
  let location = body.location || 'Laboratório DANMETRO';
  let executorName = body.executor_name || auth.user.name;
  let standardsJson = '[]';

  if (body.service_order_id) {
    const os = db.prepare('SELECT * FROM service_orders WHERE id = ?').get(Number(body.service_order_id)) as Record<string, string | number | null> | undefined;
    if (os) {
      customerId = Number(os.customer_id);
      equipmentId = os.equipment_id ? Number(os.equipment_id) : equipmentId;
      sector = String(os.sector || sector);
      calibrationType = String(os.service_type || calibrationType);
      location = String(os.execution_location || location);
      executorName = String(os.technician_name || executorName);
      const stds = db.prepare(`
        SELECT sr.tag, sr.name, sr.certificate_number, sr.valid_until
        FROM service_order_standards sos JOIN standard_resources sr ON sr.id = sos.standard_id
        WHERE sos.service_order_id = ?
      `).all(Number(os.id));
      standardsJson = JSON.stringify(stds);
    }
  }

  if (!customerId) {
    return NextResponse.json({ error: 'Selecione uma O.S. ou um Cliente.' }, { status: 400 });
  }

  const number = nextDocumentNumber(db, 'CERT');
  const today = new Date().toISOString().slice(0, 10);
  const validObj = new Date();
  validObj.setDate(validObj.getDate() + 365);

  const info = db.prepare(`
    INSERT INTO calibration_certificates (
      number, revision, service_order_id, customer_id, equipment_id, template_code,
      sector, calibration_type, calibration_date, valid_until, location,
      ambient_temp, ambient_humidity, standards_json, executor_name, typist_name, status, notes
    ) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RASCUNHO', ?)
  `).run(
    number,
    body.service_order_id ? Number(body.service_order_id) : null,
    customerId,
    equipmentId,
    body.template_code || 'FCA.023',
    sector,
    calibrationType,
    body.calibration_date || today,
    body.valid_until || validObj.toISOString().slice(0, 10),
    location,
    body.ambient_temp || null,
    body.ambient_humidity || null,
    standardsJson,
    executorName,
    auth.user.name,
    body.notes || null
  );

  const certId = Number(info.lastInsertRowid);

  // Auto-link certificate_number back to the Service Order!
  if (body.service_order_id) {
    db.prepare("UPDATE service_orders SET certificate_number = ?, updated_at = datetime('now') WHERE id = ?")
      .run(number, Number(body.service_order_id));
  }

  logAudit(db, {
    entityType: 'CERTIFICATE',
    entityId: certId,
    entityCode: number,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Certificado de Calibração ${number} iniciado (${sector} — ${calibrationType}).`,
  });

  const cert = db.prepare('SELECT * FROM calibration_certificates WHERE id = ?').get(certId);
  return NextResponse.json({ certificate: cert }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['os:edit', 'os:create']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();
  const id = Number(body.id);
  const existing = db.prepare('SELECT * FROM calibration_certificates WHERE id = ?').get(id) as Record<string, string | number | null> | undefined;
  if (!existing) return NextResponse.json({ error: 'Certificado não encontrado.' }, { status: 404 });

  const newStatus = body.status ?? existing.status;
  db.prepare(`
    UPDATE calibration_certificates SET
      status = ?, ambient_temp = ?, ambient_humidity = ?, calibration_date = ?, valid_until = ?,
      executor_name = ?, typist_name = ?, verifier_name = ?, notes = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    newStatus,
    body.ambient_temp !== undefined ? body.ambient_temp : existing.ambient_temp,
    body.ambient_humidity !== undefined ? body.ambient_humidity : existing.ambient_humidity,
    body.calibration_date ?? existing.calibration_date,
    body.valid_until ?? existing.valid_until,
    body.executor_name ?? existing.executor_name,
    body.typist_name !== undefined ? body.typist_name : existing.typist_name,
    body.verifier_name !== undefined ? body.verifier_name : existing.verifier_name,
    body.notes !== undefined ? body.notes : existing.notes,
    id
  );

  logAudit(db, {
    entityType: 'CERTIFICATE',
    entityId: id,
    entityCode: String(existing.number),
    action: newStatus !== existing.status ? 'STATUS_CHANGED' : 'UPDATED',
    actorName: auth.user.name,
    fieldChanged: newStatus !== existing.status ? 'status' : null,
    oldValue: newStatus !== existing.status ? String(existing.status) : null,
    newValue: newStatus !== existing.status ? String(newStatus) : null,
    summary: `Certificado ${existing.number} atualizado (${newStatus}).`,
  });

  return NextResponse.json({ ok: true });
}
