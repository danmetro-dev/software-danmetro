import { NextRequest, NextResponse } from 'next/server';
import { getDb, logAudit, nextSequentialNumber } from '@/lib/db';
import { requireAuth } from '@/lib/auth-server';
import { hasPermission } from '@/lib/rbac';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req, 'tickets:view');
  if (error) return error;

  const db = getDb();
  const status = req.nextUrl.searchParams.get('status') || '';
  const priority = req.nextUrl.searchParams.get('priority') || '';

  const conds: string[] = [];
  const params: string[] = [];
  if (status) {
    conds.push('t.status = ?');
    params.push(status);
  }
  if (priority) {
    conds.push('t.priority = ?');
    params.push(priority);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const tickets = db.prepare(`
    SELECT t.*, c.code as customer_code, c.legal_name as customer_name, c.trade_name as customer_trade_name,
           e.name as equipment_name, e.tag as equipment_tag,
           so.number as linked_os_number
    FROM tickets t
    JOIN customers c ON c.id = t.customer_id
    LEFT JOIN equipment e ON e.id = t.equipment_id
    LEFT JOIN service_orders so ON so.id = t.service_order_id
    ${where}
    ORDER BY t.id DESC
  `).all(...params);

  return NextResponse.json({ tickets });
}

export async function POST(req: NextRequest) {
  const { auth, error } = await requireAuth(req, ['tickets:write', 'tickets:convert']);
  if (error) return error;

  const db = getDb();
  const body = await req.json();

  if (body.action === 'convert_to_os' && body.ticket_id) {
    if (!hasPermission(auth.user.role, 'tickets:convert')) {
      return NextResponse.json(
        { error: 'Você não tem permissão para realizar esta ação.' },
        { status: 403 }
      );
    }

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(Number(body.ticket_id)) as Record<string, unknown> | undefined;
    if (!ticket) return NextResponse.json({ error: 'Chamado não encontrado.' }, { status: 404 });

    const osNumber = nextSequentialNumber(db, 'service_orders', 'OS');
    const today = new Date().toISOString().slice(0, 10);
    const info = db.prepare(`
      INSERT INTO service_orders (
        number, customer_id, equipment_id, ticket_id, status, service_type, sector,
        execution_location, technician_name, seller_name, summary, problem_description, opened_at
      ) VALUES (?, ?, ?, ?, 'ABT', 'Manutenção corretiva', ?, 'No cliente', ?, ?, ?, ?, ?)
    `).run(
      osNumber,
      Number(ticket.customer_id),
      ticket.equipment_id ? Number(ticket.equipment_id) : null,
      Number(ticket.id),
      String(ticket.sector || 'Assistência Técnica'),
      String(ticket.responsible_name || 'Não atribuído'),
      auth.user.name,
      String(ticket.title),
      `Originado do Chamado ${ticket.number}: ${ticket.description || ''}`,
      today
    );
    const osId = Number(info.lastInsertRowid);
    db.prepare("UPDATE tickets SET status = 'Convertido em O.S.', service_order_id = ?, updated_at = datetime('now') WHERE id = ?").run(osId, Number(ticket.id));

    logAudit(db, {
      entityType: 'TICKET',
      entityId: Number(ticket.id),
      entityCode: String(ticket.number),
      action: 'CONVERTED',
      actorName: auth.user.name,
      summary: `Chamado ${ticket.number} convertido na Ordem de Serviço ${osNumber}.`,
    });
    logAudit(db, {
      entityType: 'OS',
      entityId: osId,
      entityCode: osNumber,
      action: 'CREATED',
      actorName: auth.user.name,
      summary: `O.S. ${osNumber} gerada a partir do Chamado ${ticket.number}.`,
    });

    return NextResponse.json({ osId, osNumber }, { status: 201 });
  }

  if (!hasPermission(auth.user.role, 'tickets:write')) {
    return NextResponse.json(
      { error: 'Você não tem permissão para realizar esta ação.' },
      { status: 403 }
    );
  }

  if (!body.customer_id || !body.title?.trim()) {
    return NextResponse.json({ error: 'Cliente e título do chamado são obrigatórios.' }, { status: 400 });
  }

  const number = nextSequentialNumber(db, 'tickets', 'CHM');
  const info = db.prepare(`
    INSERT INTO tickets (
      number, customer_id, equipment_id, requester_name, responsible_name, title,
      description, sector, category, origin, priority, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Novo')
  `).run(
    number,
    Number(body.customer_id),
    body.equipment_id ? Number(body.equipment_id) : null,
    body.requester_name || null,
    body.responsible_name || auth.user.name,
    body.title.trim(),
    body.description || null,
    body.sector || 'Não Definido',
    body.category || 'Atendimento ao cliente',
    body.origin || 'Cliente',
    body.priority || 'Normal'
  );

  const id = Number(info.lastInsertRowid);
  logAudit(db, {
    entityType: 'TICKET',
    entityId: id,
    entityCode: number,
    action: 'CREATED',
    actorName: auth.user.name,
    summary: `Chamado ${number} aberto (${body.priority || 'Normal'}): ${body.title.trim()}.`,
  });

  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
  return NextResponse.json({ ticket }, { status: 201 });
}
