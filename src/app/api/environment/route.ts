import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { parsePtNumber } from '@/lib/gum';

export const runtime = 'nodejs';

function checkLimits(
  room: Record<string, unknown> | undefined,
  tempC: number | null,
  humPct: number | null,
  pressHpa: number | null
): { withinLimits: number; alertNote: string | null } {
  if (!room) return { withinLimits: 1, alertNote: null };
  const alerts: string[] = [];

  if (tempC !== null) {
    if (room.temp_min != null && tempC < Number(room.temp_min)) {
      alerts.push(`Temp. ${tempC}°C abaixo do mínimo (${room.temp_min}°C)`);
    }
    if (room.temp_max != null && tempC > Number(room.temp_max)) {
      alerts.push(`Temp. ${tempC}°C acima do máximo (${room.temp_max}°C)`);
    }
  }
  if (humPct !== null) {
    if (room.humidity_min != null && humPct < Number(room.humidity_min)) {
      alerts.push(`UR ${humPct}% abaixo do mínimo (${room.humidity_min}%)`);
    }
    if (room.humidity_max != null && humPct > Number(room.humidity_max)) {
      alerts.push(`UR ${humPct}% acima do máximo (${room.humidity_max}%)`);
    }
  }
  if (pressHpa !== null) {
    if (room.pressure_min != null && pressHpa < Number(room.pressure_min)) {
      alerts.push(`Pressão ${pressHpa} hPa abaixo do mínimo (${room.pressure_min} hPa)`);
    }
    if (room.pressure_max != null && pressHpa > Number(room.pressure_max)) {
      alerts.push(`Pressão ${pressHpa} hPa acima do máximo (${room.pressure_max} hPa)`);
    }
  }

  return {
    withinLimits: alerts.length === 0 ? 1 : 0,
    alertNote: alerts.length > 0 ? alerts.join(' • ') : null,
  };
}

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'standards:view');
  if (error) return error;

  const db = getDb();
  const roomId = req.nextUrl.searchParams.get('roomId') || '';
  const serviceOrderId = req.nextUrl.searchParams.get('serviceOrderId') || '';
  const limit = Math.min(200, Math.max(10, Number(req.nextUrl.searchParams.get('limit') || 80)));

  const rooms = db
    .prepare(
      `SELECT r.*,
        th.tag as thermohygrometer_tag, th.name as thermohygrometer_name, th.valid_until as thermohygrometer_valid_until,
        br.tag as barometer_tag, br.name as barometer_name,
        (SELECT el.temp_c FROM environmental_logs el WHERE el.room_id = r.id ORDER BY el.recorded_at DESC, el.id DESC LIMIT 1) as latest_temp_c,
        (SELECT el.humidity_pct FROM environmental_logs el WHERE el.room_id = r.id ORDER BY el.recorded_at DESC, el.id DESC LIMIT 1) as latest_humidity_pct,
        (SELECT el.pressure_hpa FROM environmental_logs el WHERE el.room_id = r.id ORDER BY el.recorded_at DESC, el.id DESC LIMIT 1) as latest_pressure_hpa,
        (SELECT el.recorded_at FROM environmental_logs el WHERE el.room_id = r.id ORDER BY el.recorded_at DESC, el.id DESC LIMIT 1) as latest_recorded_at,
        (SELECT el.within_limits FROM environmental_logs el WHERE el.room_id = r.id ORDER BY el.recorded_at DESC, el.id DESC LIMIT 1) as latest_within_limits
       FROM lab_rooms r
       LEFT JOIN standard_resources th ON th.id = r.thermohygrometer_standard_id
       LEFT JOIN standard_resources br ON br.id = r.barometer_standard_id
       WHERE r.active = 1
       ORDER BY r.id ASC`
    )
    .all();

  const conds: string[] = [];
  const params: (string | number)[] = [];
  if (roomId) {
    conds.push('el.room_id = ?');
    params.push(Number(roomId));
  }
  if (serviceOrderId) {
    conds.push('el.service_order_id = ?');
    params.push(Number(serviceOrderId));
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const logs = db
    .prepare(
      `SELECT el.*, r.code as room_code, r.name as room_name, so.number as os_number
       FROM environmental_logs el
       LEFT JOIN lab_rooms r ON r.id = el.room_id
       LEFT JOIN service_orders so ON so.id = el.service_order_id
       ${where}
       ORDER BY el.recorded_at DESC, el.id DESC
       LIMIT ?`
    )
    .all(...params, limit);

  const standards = db
    .prepare('SELECT id, tag, name, sector, certificate_number, valid_until, status FROM standard_resources ORDER BY tag ASC')
    .all();

  return NextResponse.json({ rooms, logs, standards });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['standards:reserve', 'standards:write', 'os:edit']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  // 1. Cadastrar nova sala/local monitorado (§6.3)
  if (body.action === 'create_room') {
    if (!body.code?.trim() || !body.name?.trim()) {
      return NextResponse.json({ error: 'Código e nome da sala são obrigatórios.' }, { status: 400 });
    }
    const code = body.code.trim().toUpperCase();
    const info = db
      .prepare(
        `INSERT INTO lab_rooms (
          code, name, sector, temp_min, temp_max, humidity_min, humidity_max,
          pressure_min, pressure_max, thermohygrometer_standard_id, barometer_standard_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        body.name.trim(),
        body.sector || 'Calibrações diversas',
        parsePtNumber(body.temp_min) ?? 18,
        parsePtNumber(body.temp_max) ?? 25,
        parsePtNumber(body.humidity_min) ?? 30,
        parsePtNumber(body.humidity_max) ?? 70,
        parsePtNumber(body.pressure_min) ?? 950,
        parsePtNumber(body.pressure_max) ?? 1050,
        body.thermohygrometer_standard_id ? Number(body.thermohygrometer_standard_id) : null,
        body.barometer_standard_id ? Number(body.barometer_standard_id) : null
      );

    const id = Number(info.lastInsertRowid);
    logAudit(db, {
      entityType: 'ENVIRONMENT',
      entityId: id,
      entityCode: code,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `Sala monitorada ${code} (${body.name.trim()}) cadastrada (§6.3).`,
    });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  // 2. Importação em lote via CSV de Datalogger (§6.3.3)
  if (body.action === 'import_csv') {
    const csvText = String(body.csv_text || '').trim();
    const roomId = body.room_id ? Number(body.room_id) : null;
    if (!csvText) {
      return NextResponse.json({ error: 'Cole os dados CSV do datalogger para importar.' }, { status: 400 });
    }
    const room = roomId
      ? (db.prepare('SELECT * FROM lab_rooms WHERE id = ?').get(roomId) as Record<string, unknown> | undefined)
      : undefined;

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const ins = db.prepare(
      `INSERT INTO environmental_logs (
        room_id, recorded_at, shift, location_label, temp_c, temp_uncertainty,
        humidity_pct, humidity_uncertainty, pressure_hpa, thermohygrometer_tag,
        within_limits, alert_note, recorded_by, notes
      ) VALUES (?, ?, 'DATALOGGER', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    let imported = 0;
    let outOfLimits = 0;
    for (const line of lines) {
      const sep = line.includes(';') ? ';' : ',';
      const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length < 2) continue;
      // Skip header lines
      const tempVal = parsePtNumber(cols[1]);
      if (tempVal === null) continue;
      const humVal = cols[2] !== undefined ? parsePtNumber(cols[2]) : null;
      const pressVal = cols[3] !== undefined ? parsePtNumber(cols[3]) : null;
      const recAt = cols[0] && /\d{4}-\d{2}-\d{2}/.test(cols[0])
        ? cols[0].replace(' ', 'T')
        : new Date().toISOString().slice(0, 19);

      const { withinLimits, alertNote } = checkLimits(room, tempVal, humVal, pressVal);
      if (withinLimits === 0) outOfLimits++;

      ins.run(
        roomId,
        recAt,
        room ? String(room.name) : body.location_label || 'Datalogger',
        tempVal,
        body.temp_uncertainty || '0,2',
        humVal,
        body.humidity_uncertainty || '3',
        pressVal,
        body.thermohygrometer_tag || 'DM-0182',
        withinLimits,
        alertNote,
        auth.user.name,
        'Importado via CSV Datalogger'
      );
      imported++;
    }

    logAudit(db, {
      entityType: 'ENVIRONMENT',
      entityId: roomId || 0,
      entityCode: room ? String(room.code) : 'CSV',
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `Importação CSV de datalogger (§6.3): ${imported} leitura(s) registrada(s) (${outOfLimits} fora dos limites).`,
    });

    return NextResponse.json({ ok: true, imported, outOfLimits }, { status: 201 });
  }

  // 3. Lançamento individual por turno ou in loco (§6.3 / §6.3.5)
  const roomId = body.room_id ? Number(body.room_id) : null;
  const room = roomId
    ? (db.prepare('SELECT * FROM lab_rooms WHERE id = ?').get(roomId) as Record<string, unknown> | undefined)
    : undefined;

  const tempC = parsePtNumber(body.temp_c);
  const humPct = parsePtNumber(body.humidity_pct);
  const pressHpa = parsePtNumber(body.pressure_hpa);

  if (tempC === null && humPct === null && pressHpa === null) {
    return NextResponse.json(
      { error: 'Informe ao menos Temperatura (°C), Umidade (%UR) ou Pressão (hPa).' },
      { status: 400 }
    );
  }

  const { withinLimits, alertNote } = checkLimits(room, tempC, humPct, pressHpa);
  const recordedAt = body.recorded_at || new Date().toISOString().slice(0, 16);

  const info = db
    .prepare(
      `INSERT INTO environmental_logs (
        room_id, service_order_id, recorded_at, shift, location_label,
        temp_c, temp_uncertainty, humidity_pct, humidity_uncertainty, pressure_hpa,
        thermohygrometer_tag, barometer_tag, within_limits, alert_note, recorded_by, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      roomId,
      body.service_order_id ? Number(body.service_order_id) : null,
      recordedAt,
      body.shift || 'MANHA',
      body.location_label || (room ? String(room.name) : 'Laboratório DANMETRO'),
      tempC,
      body.temp_uncertainty || '0,2',
      humPct,
      body.humidity_uncertainty || '3',
      pressHpa,
      body.thermohygrometer_tag || 'DM-0182',
      body.barometer_tag || null,
      withinLimits,
      alertNote,
      auth.user.name,
      body.notes || null
    );

  const id = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'ENVIRONMENT',
    entityId: id,
    entityCode: room ? String(room.code) : 'IN_LOCO',
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Condições ambientais (§6.3) registradas (${body.shift || 'MANHA'}): ${
      tempC !== null ? `${tempC}°C` : '—'
    } / ${humPct !== null ? `${humPct}%UR` : '—'}${pressHpa !== null ? ` / ${pressHpa} hPa` : ''}${
      withinLimits === 0 ? ` — ALERTA FORA DOS LIMITES: ${alertNote}` : ' — Conforme'
    }.`,
  });

  const log = db.prepare('SELECT * FROM environmental_logs WHERE id = ?').get(id);
  return NextResponse.json({ ok: true, log, withinLimits, alertNote }, { status: 201 });
}
