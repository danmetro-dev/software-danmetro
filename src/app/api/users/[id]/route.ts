import { NextRequest, NextResponse } from 'next/server';
import { getDb, getSecuritySettings, logAudit } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { validatePasswordPolicy } from '@/lib/security-password';
import {
  getClientIp,
  getSafeUserById,
  requireAuth,
  revokeAllUserSessions,
  setSessionCookie,
} from '@/lib/auth-server';
import { getRolePermissions, isValidRole, type Role } from '@/lib/rbac';
import { getRoleMeta } from '@/lib/rbac-labels';

export const runtime = 'nodejs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toFlag(value: unknown): number {
  return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
}

function optText(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { error } = await requireAuth(req, 'users:view');
  if (error) return error;

  const { id } = await ctx.params;
  const user = getSafeUserById(getDb(), Number(id));
  if (!user) {
    return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  }
  return NextResponse.json({ user, permissions: getRolePermissions(user.role) });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { auth, error } = await requireAuth(req, 'users:manage');
  if (error) return error;

  const { id } = await ctx.params;
  const targetId = Number(id);
  const db = getDb();

  const raw = db
    .prepare('SELECT id, role, active, company_id, token_version FROM users WHERE id = ?')
    .get(targetId) as
    | { id: number; role: string; active: number; company_id: number | null; token_version: number | null }
    | undefined;
  const target = raw ? getSafeUserById(db, targetId) : null;
  if (!raw || !target) {
    return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
  }

  const isSelf = target.id === auth.user.id;
  const actorIsAdmin = auth.user.role === 'ADMIN';

  // ---- Trava RBAC: GESTOR não gerencia contas ADMIN ----
  if (!actorIsAdmin && target.role === 'ADMIN') {
    return NextResponse.json(
      { error: 'Somente Administradores podem editar contas com perfil Administrador.' },
      { status: 403 }
    );
  }

  // ---- Normalização dos campos ----
  let newRole: Role = target.role;
  if (body.role !== undefined) {
    const r = String(body.role || '').trim();
    if (!isValidRole(r)) {
      return NextResponse.json({ error: 'Perfil de acesso inválido.' }, { status: 400 });
    }
    newRole = r;
  }
  if (newRole === 'ADMIN' && target.role !== 'ADMIN' && !actorIsAdmin) {
    return NextResponse.json(
      { error: 'Somente Administradores podem promover contas a Administrador.' },
      { status: 403 }
    );
  }

  const newActive = body.active !== undefined ? toFlag(body.active) : target.active ? 1 : 0;

  // ---- Travas de integridade ----
  if (isSelf && newActive === 0) {
    return NextResponse.json({ error: 'Você não pode desativar a sua própria conta.' }, { status: 400 });
  }
  if (target.role === 'ADMIN' && target.active && (newRole !== 'ADMIN' || newActive === 0)) {
    const admins = db
      .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'ADMIN' AND active = 1")
      .get() as { c: number };
    if (Number(admins.c) <= 1) {
      return NextResponse.json(
        { error: 'Não é possível desativar ou remover o perfil do último Administrador ativo.' },
        { status: 400 }
      );
    }
  }

  let newName = target.name;
  if (body.name !== undefined) {
    const n = optText(body.name);
    if (!n) return NextResponse.json({ error: 'O nome não pode ficar em branco.' }, { status: 400 });
    newName = n;
  }

  let newEmail = target.email;
  if (body.email !== undefined) {
    const e = (optText(body.email) || '').toLowerCase();
    if (!e || !EMAIL_RE.test(e)) {
      return NextResponse.json({ error: 'Informe um e-mail válido.' }, { status: 400 });
    }
    if (e !== target.email.toLowerCase()) {
      const dup = db.prepare('SELECT id FROM users WHERE lower(email) = ? AND id <> ?').get(e, target.id);
      if (dup) {
        return NextResponse.json({ error: 'Já existe um usuário com este e-mail.' }, { status: 409 });
      }
    }
    newEmail = e;
  }

  let newCompanyId = target.company_id;
  if (body.company_id !== undefined) {
    const cid = body.company_id ? Number(body.company_id) : null;
    if (!cid) {
      return NextResponse.json({ error: 'Selecione a empresa vinculada.' }, { status: 400 });
    }
    if (cid !== target.company_id) {
      const comp = db.prepare('SELECT id, active FROM companies WHERE id = ?').get(cid) as
        | { id: number; active: number }
        | undefined;
      if (!comp || Number(comp.active) !== 1) {
        return NextResponse.json({ error: 'Empresa inválida ou inativa.' }, { status: 400 });
      }
    }
    newCompanyId = cid;
  }

  let passwordHash: string | null = null;
  const pwd = body.password != null ? String(body.password) : '';
  if (pwd) {
    const settings = getSecuritySettings(db);
    if (Number(settings.require_strong_password) === 1) {
      const policy = validatePasswordPolicy(pwd, { email: newEmail, name: newName });
      if (!policy.valid) {
        return NextResponse.json(
          { error: `Política de senha forte: ${policy.errors[0]}`, policyErrors: policy.errors },
          { status: 400 }
        );
      }
    } else if (pwd.length < 8) {
      return NextResponse.json(
        { error: 'A nova senha deve ter pelo menos 8 caracteres.' },
        { status: 400 }
      );
    }
    passwordHash = hashPassword(pwd);
  }

  const newSector = body.sector !== undefined ? optText(body.sector) : target.sector;
  const newPhone = body.phone !== undefined ? optText(body.phone) : target.phone;
  const newJob = body.job_title !== undefined ? optText(body.job_title) : target.job_title;
  const newTech = body.is_technician !== undefined ? toFlag(body.is_technician) : target.is_technician ? 1 : 0;
  const newSeller = body.is_seller !== undefined ? toFlag(body.is_seller) : target.is_seller ? 1 : 0;

  // ---- Detecção de mudanças ----
  const changes: string[] = [];
  if (newName !== target.name) changes.push('nome');
  if (newEmail !== target.email) changes.push('e-mail');
  if (newRole !== target.role) changes.push(`perfil (${getRoleMeta(target.role).label} → ${getRoleMeta(newRole).label})`);
  if (newActive !== (target.active ? 1 : 0)) changes.push(newActive ? 'reativado' : 'desativado');
  if (newCompanyId !== target.company_id) changes.push('empresa');
  if (newSector !== target.sector) changes.push('setor');
  if (newPhone !== target.phone) changes.push('telefone');
  if (newJob !== target.job_title) changes.push('cargo');
  if (newTech !== (target.is_technician ? 1 : 0)) changes.push('técnico');
  if (newSeller !== (target.is_seller ? 1 : 0)) changes.push('vendedor');
  if (passwordHash) changes.push('senha redefinida');

  if (changes.length === 0) {
    return NextResponse.json({ user: target });
  }

  const sensitive =
    newRole !== target.role ||
    newActive !== (target.active ? 1 : 0) ||
    newCompanyId !== target.company_id ||
    newEmail !== target.email ||
    !!passwordHash;
  const newTokenVersion = Number(raw.token_version || 1) + (sensitive ? 1 : 0);

  db.prepare(
    `UPDATE users SET
       name = ?, email = ?, role = ?, sector = ?, phone = ?, active = ?, company_id = ?,
       job_title = ?, is_technician = ?, is_seller = ?, token_version = ?,
       password_hash = COALESCE(?, password_hash),
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    newName,
    newEmail,
    newRole,
    newSector,
    newPhone,
    newActive,
    newCompanyId,
    newJob,
    newTech,
    newSeller,
    newTokenVersion,
    passwordHash,
    target.id
  );

  if (sensitive) {
    revokeAllUserSessions(db, target.id, auth.user.name);
  }

  const user = getSafeUserById(db, target.id)!;

  const roleChanged = newRole !== target.role;
  const activeChanged = newActive !== (target.active ? 1 : 0);
  logAudit(db, {
    entityType: 'USER',
    entityId: user.id,
    entityCode: user.email,
    action: activeChanged ? (newActive ? 'ACTIVATED' : 'DEACTIVATED') : roleChanged ? 'ROLE_CHANGED' : 'UPDATED',
    actorName: auth.user.name,
    ipAddress: getClientIp(req),
    fieldChanged: roleChanged ? 'role' : activeChanged ? 'active' : null,
    oldValue: roleChanged ? target.role : activeChanged ? String(target.active ? 1 : 0) : null,
    newValue: roleChanged ? newRole : activeChanged ? String(newActive) : null,
    summary: `Usuário ${user.name} atualizado por ${auth.user.name}: ${changes.join(', ')}.${sensitive ? ' Sessões ativas foram revogadas.' : ''}`,
  });

  const res = NextResponse.json({ user });
  // Se o próprio usuário teve a sessão revogada (ex.: trocou a própria senha ou empresa), reemite o cookie
  if (isSelf && sensitive && user.active) {
    await setSessionCookie(
      res,
      {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        company_id: user.company_id,
        token_version: newTokenVersion,
      },
      req
    );
  }
  return res;
}
