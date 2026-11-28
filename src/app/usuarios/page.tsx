'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Building2,
  Plus,
  Search,
  X,
  Pencil,
  Power,
  Loader2,
  AlertCircle,
  ShieldCheck,
  Check,
  Minus,
  Wrench,
  BadgeDollarSign,
  Star,
  Save,
} from 'lucide-react';
import { useAuth, getInitials, type AuthUser, type AuthCompany } from '@/components/AuthProvider';
import { ROLES, ROLE_PERMISSIONS, hasPermission, type Role } from '@/lib/rbac';
import { ROLE_META, getRoleMeta, PERMISSION_GROUPS, PERMISSION_LABELS } from '@/lib/rbac-labels';

type CompanyRow = AuthCompany & { users_count: number };

const inputCls =
  'w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415] disabled:bg-slate-50 disabled:text-slate-400';
const labelCls = 'block text-[11px] font-semibold text-slate-600 mb-1';

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Nunca';
  const d = new Date(value.includes('T') || value.endsWith('Z') ? value : value.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
      <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
      <span>{text}</span>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 sticky top-0 bg-white">
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700" aria-label="Fechar">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Usuários                                                            */
/* ------------------------------------------------------------------ */

interface UserForm {
  name: string;
  email: string;
  role: Role;
  sector: string;
  phone: string;
  job_title: string;
  company_id: string;
  is_technician: boolean;
  is_seller: boolean;
  active: boolean;
  password: string;
}

const emptyUserForm = (companyId: number | null | undefined): UserForm => ({
  name: '',
  email: '',
  role: 'TECNICO',
  sector: '',
  phone: '',
  job_title: '',
  company_id: companyId ? String(companyId) : '',
  is_technician: true,
  is_seller: false,
  active: true,
  password: '',
});

function UsersTab() {
  const { user: me, can, hasRole, companies } = useAuth();
  const canManage = can('users:manage');
  const isGestor = hasRole('GESTOR');

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [type, setType] = useState('');
  const [active, setActive] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AuthUser | null>(null);
  const [form, setForm] = useState<UserForm>(emptyUserForm(me?.company_id));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const assignableRoles = useMemo<Role[]>(
    () => (isGestor ? ROLES.filter((r) => r !== 'ADMIN') : [...ROLES]),
    [isGestor]
  );

  const load = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set('q', q.trim());
      if (role) sp.set('role', role);
      if (companyId) sp.set('companyId', companyId);
      if (type) sp.set('type', type);
      if (active) sp.set('active', active);
      const res = await fetch(`/api/users?${sp.toString()}`, { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(data.error || 'Não foi possível carregar os usuários.');
        setUsers([]);
        return;
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      setListError('Falha de conexão com o servidor.');
    } finally {
      setLoadingList(false);
    }
  }, [q, role, companyId, type, active]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const canEditUser = (u: AuthUser) => canManage && !(isGestor && u.role === 'ADMIN');

  const openCreate = () => {
    setEditing(null);
    setForm(emptyUserForm(me?.company_id));
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (u: AuthUser) => {
    setEditing(u);
    setForm({
      name: u.name || '',
      email: u.email || '',
      role: u.role,
      sector: u.sector || '',
      phone: u.phone || '',
      job_title: u.job_title || '',
      company_id: u.company_id ? String(u.company_id) : '',
      is_technician: !!u.is_technician,
      is_seller: !!u.is_seller,
      active: !!u.active,
      password: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.name.trim()) return setFormError('Informe o nome do colaborador.');
    if (!form.email.trim()) return setFormError('Informe o e-mail de acesso.');
    if (!form.company_id) return setFormError('Selecione a empresa vinculada.');
    if (isGestor && form.role === 'ADMIN') return setFormError('Gestores não podem atribuir o perfil Administrador.');
    if (!editing && form.password.length < 6) return setFormError('A senha inicial deve ter pelo menos 6 caracteres.');
    if (editing && form.password && form.password.length < 6) return setFormError('A nova senha deve ter pelo menos 6 caracteres.');

    const body: Record<string, unknown> = {
      name: form.name.trim(),
      email: form.email.trim(),
      role: form.role,
      sector: form.sector.trim(),
      phone: form.phone.trim(),
      job_title: form.job_title.trim(),
      company_id: Number(form.company_id),
      is_technician: form.is_technician,
      is_seller: form.is_seller,
      active: form.active,
    };
    if (form.password) body.password = form.password;

    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/users/${editing.id}` : '/api/users', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        setFormError(data.error || 'Não foi possível salvar o usuário.');
        return;
      }
      setModalOpen(false);
      await load();
    } catch {
      setFormError('Falha de conexão com o servidor.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u: AuthUser) => {
    if (u.id === me?.id && u.active) {
      setListError('Você não pode desativar a sua própria conta.');
      return;
    }
    setTogglingId(u.id);
    setListError(null);
    try {
      const res = await fetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ active: !u.active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        setListError(data.error || 'Não foi possível alterar o status do usuário.');
        return;
      }
      if (data.user) {
        setUsers((prev) => prev.map((x) => (x.id === u.id ? (data.user as AuthUser) : x)));
      } else {
        await load();
      }
    } catch {
      setListError('Falha de conexão com o servidor.');
    } finally {
      setTogglingId(null);
    }
  };

  const onRoleChange = (r: Role) => {
    setForm((f) => ({
      ...f,
      role: r,
      is_technician: editing ? f.is_technician : r === 'TECNICO' ? true : f.is_technician && r !== 'COMERCIAL',
      is_seller: editing ? f.is_seller : r === 'COMERCIAL' ? true : f.is_seller && r !== 'TECNICO',
    }));
  };

  const totalActive = users.filter((u) => u.active).length;

  return (
    <div className="space-y-5">
      {/* Filtros */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nome, e-mail, cargo ou setor..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415]"
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <select value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
            <option value="">Todos os perfis</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_META[r].label}</option>
            ))}
          </select>
          <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={inputCls}>
            <option value="">Todas as empresas</option>
            {companies.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.trade_name}</option>
            ))}
          </select>
          <select value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
            <option value="">Todas as funções</option>
            <option value="technician">Técnicos</option>
            <option value="seller">Vendedores</option>
          </select>
          <select value={active} onChange={(e) => setActive(e.target.value)} className={inputCls}>
            <option value="">Todos os status</option>
            <option value="1">Ativos</option>
            <option value="0">Inativos</option>
          </select>
        </div>
        {canManage && (
          <button
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#edb94f]" /> Novo Colaborador
          </button>
        )}
      </div>

      <ErrorBox text={listError} />

      {/* Tabela */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="text-xs font-bold text-slate-900">Colaboradores</div>
          <div className="text-[11px] text-slate-500">
            {users.length} encontrado(s) · {totalActive} ativo(s)
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="text-left font-semibold px-4 py-2.5">Colaborador</th>
                <th className="text-left font-semibold px-4 py-2.5">Cargo / Setor</th>
                <th className="text-left font-semibold px-4 py-2.5">Empresa</th>
                <th className="text-left font-semibold px-4 py-2.5">Perfil</th>
                <th className="text-left font-semibold px-4 py-2.5">Funções</th>
                <th className="text-left font-semibold px-4 py-2.5">Status</th>
                <th className="text-left font-semibold px-4 py-2.5">Último login</th>
                {canManage && <th className="text-right font-semibold px-4 py-2.5">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingList && users.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 8 : 7} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Carregando colaboradores...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 8 : 7} className="px-4 py-10 text-center text-slate-500">
                    Nenhum colaborador encontrado com os filtros atuais.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const meta = getRoleMeta(u.role);
                  const editable = canEditUser(u);
                  return (
                    <tr key={u.id} className={`hover:bg-slate-50/60 ${u.active ? '' : 'opacity-60'}`}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-slate-900 text-[#edb94f] flex items-center justify-center text-[11px] font-bold shrink-0">
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {u.name}
                              {u.id === me?.id && <span className="ml-1 text-[10px] text-[#cf8415]">(você)</span>}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="text-slate-800">{u.job_title || '—'}</div>
                        <div className="text-[11px] text-slate-500">{u.sector || '—'}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{u.company_name || u.company_code || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${meta.badgeClass}`}>{meta.label}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {u.is_technician && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Wrench className="w-3 h-3" /> Técnico
                            </span>
                          )}
                          {u.is_seller && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                              <BadgeDollarSign className="w-3 h-3" /> Vendedor
                            </span>
                          )}
                          {!u.is_technician && !u.is_seller && <span className="text-slate-400">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            u.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {u.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{formatDateTime(u.last_login_at)}</td>
                      {canManage && (
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {editable ? (
                            <div className="inline-flex gap-1">
                              <button
                                onClick={() => openEdit(u)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                title="Editar colaborador"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => toggleActive(u)}
                                disabled={togglingId === u.id || (u.id === me?.id && u.active)}
                                className={`p-1.5 rounded-md hover:bg-slate-100 disabled:opacity-40 ${
                                  u.active ? 'text-red-500 hover:text-red-700' : 'text-emerald-600 hover:text-emerald-800'
                                }`}
                                title={u.active ? 'Desativar acesso' : 'Reativar acesso'}
                              >
                                {togglingId === u.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">Somente leitura</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PermissionMatrix />

      {modalOpen && (
        <Modal title={editing ? `Editar colaborador — ${editing.name}` : 'Novo colaborador'} onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Nome completo *</label>
                <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>E-mail (login) *</label>
                <input type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Cargo</label>
                <input className={inputCls} value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} placeholder="Ex.: Técnico de Calibração" />
              </div>
              <div>
                <label className={labelCls}>Setor</label>
                <input className={inputCls} value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} placeholder="Ex.: Laboratório" />
              </div>
              <div>
                <label className={labelCls}>Telefone</label>
                <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(81) 99999-0000" />
              </div>
              <div>
                <label className={labelCls}>Empresa *</label>
                <select className={inputCls} value={form.company_id} onChange={(e) => setForm({ ...form, company_id: e.target.value })}>
                  <option value="">Selecione...</option>
                  {companies.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.trade_name} ({c.code})</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className={labelCls}>Perfil de acesso *</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {assignableRoles.map((r) => {
                  const m = ROLE_META[r];
                  const selected = form.role === r;
                  return (
                    <button
                      type="button"
                      key={r}
                      onClick={() => onRoleChange(r)}
                      className={`text-left p-2.5 rounded-lg border transition-colors ${
                        selected ? 'border-[#cf8415] bg-amber-50/60 ring-1 ring-[#cf8415]/30' : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${m.dotClass}`} />
                        <span className="text-xs font-semibold text-slate-900">{m.label}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">{m.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" className="accent-[#cf8415]" checked={form.is_technician} onChange={(e) => setForm({ ...form, is_technician: e.target.checked })} />
                Técnico (executa O.S.)
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" className="accent-[#cf8415]" checked={form.is_seller} onChange={(e) => setForm({ ...form, is_seller: e.target.checked })} />
                Vendedor (responsável comercial)
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-[#cf8415]"
                  checked={form.active}
                  disabled={!!editing && editing.id === me?.id}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                />
                Acesso ativo
              </label>
            </div>

            <div>
              <label className={labelCls}>
                {editing ? 'Redefinir senha (opcional, mín. 6 caracteres)' : 'Senha inicial * (mín. 6 caracteres)'}
              </label>
              <input
                type="text"
                autoComplete="new-password"
                className={inputCls}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={editing ? 'Deixe em branco para manter a senha atual' : 'Informe a senha inicial do colaborador'}
              />
              {editing && (
                <p className="text-[10px] text-slate-500 mt-1">Ao redefinir a senha, as sessões abertas do colaborador serão encerradas.</p>
              )}
            </div>

            <ErrorBox text={formError} />

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-[#edb94f]" />}
                {editing ? 'Salvar alterações' : 'Criar colaborador'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function PermissionMatrix() {
  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-[#cf8415]" />
        <div className="text-xs font-bold text-slate-900">Matriz de Permissões por Perfil</div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="text-left font-semibold px-4 py-2.5 min-w-[220px]">Permissão</th>
              {ROLES.map((r) => (
                <th key={r} className="text-center font-semibold px-3 py-2.5 whitespace-nowrap">
                  <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border normal-case tracking-normal ${ROLE_META[r].badgeClass}`}>
                    {ROLE_META[r].shortLabel}
                  </span>
                  <div className="text-[9px] text-slate-400 mt-0.5 normal-case tracking-normal">{ROLE_PERMISSIONS[r].length} perm.</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMISSION_GROUPS.map((g) => (
              <React.Fragment key={g.id}>
                <tr className="bg-slate-50/70">
                  <td colSpan={ROLES.length + 1} className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {g.title}
                  </td>
                </tr>
                {g.permissions.map((p) => (
                  <tr key={p} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-4 py-1.5 text-slate-700">{PERMISSION_LABELS[p]}</td>
                    {ROLES.map((r) => (
                      <td key={r} className="px-3 py-1.5 text-center">
                        {hasPermission(r, p) ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 inline" aria-label="Permitido" />
                        ) : (
                          <Minus className="w-3.5 h-3.5 text-slate-300 inline" aria-label="Sem acesso" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Empresas                                                            */
/* ------------------------------------------------------------------ */

interface CompanyForm {
  code: string;
  trade_name: string;
  legal_name: string;
  cnpj: string;
  ie: string;
  tagline: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  support_hours: string;
  is_default: boolean;
  active: boolean;
}

const emptyCompanyForm: CompanyForm = {
  code: '',
  trade_name: '',
  legal_name: '',
  cnpj: '',
  ie: '',
  tagline: '',
  address: '',
  city: '',
  state: 'PE',
  phone: '',
  email: '',
  support_hours: '',
  is_default: false,
  active: true,
};

function CompaniesTab() {
  const { can, refresh } = useAuth();
  const canManage = can('companies:manage');

  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyRow | null>(null);
  const [form, setForm] = useState<CompanyForm>(emptyCompanyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch('/api/companies', { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(data.error || 'Não foi possível carregar as empresas.');
        return;
      }
      setCompanies(Array.isArray(data.companies) ? data.companies : []);
    } catch {
      setListError('Falha de conexão com o servidor.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyCompanyForm);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (c: CompanyRow) => {
    setEditing(c);
    setForm({
      code: c.code || '',
      trade_name: c.trade_name || '',
      legal_name: c.legal_name || '',
      cnpj: c.cnpj || '',
      ie: c.ie || '',
      tagline: c.tagline || '',
      address: c.address || '',
      city: c.city || '',
      state: c.state || '',
      phone: c.phone || '',
      email: c.email || '',
      support_hours: c.support_hours || '',
      is_default: !!c.is_default,
      active: !!c.active,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.code.trim()) return setFormError('Informe o código da empresa.');
    if (!form.trade_name.trim()) return setFormError('Informe o nome fantasia.');
    if (!form.legal_name.trim()) return setFormError('Informe a razão social.');
    if (!form.cnpj.trim()) return setFormError('Informe o CNPJ.');

    const body = Object.fromEntries(
      Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])
    );

    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/companies/${editing.id}` : '/api/companies', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        setFormError(data.error || 'Não foi possível salvar a empresa.');
        return;
      }
      setModalOpen(false);
      await load();
      await refresh();
    } catch {
      setFormError('Falha de conexão com o servidor.');
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof CompanyForm, label: string, opts?: { placeholder?: string; span?: boolean }) => (
    <div className={opts?.span ? 'sm:col-span-2' : ''}>
      <label className={labelCls}>{label}</label>
      <input
        className={inputCls}
        value={String(form[key] ?? '')}
        placeholder={opts?.placeholder}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {canManage
            ? 'Cadastre e mantenha as empresas/filiais do grupo Danmetro.'
            : 'Visualização das empresas do grupo. Apenas administradores podem criar ou editar.'}
        </p>
        {canManage && (
          <button
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Plus className="w-4 h-4 text-[#edb94f]" /> Nova Empresa
          </button>
        )}
      </div>

      <ErrorBox text={listError} />

      {loadingList && companies.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Carregando empresas...
        </div>
      ) : companies.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 py-10 text-center text-xs text-slate-500">Nenhuma empresa cadastrada.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {companies.map((c) => (
            <div key={c.id} className={`bg-white rounded-xl border border-slate-200 p-4 space-y-3 ${c.active ? '' : 'opacity-60'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">#{c.code}</span>
                    {c.is_default && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        <Star className="w-3 h-3" /> Padrão
                      </span>
                    )}
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${c.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {c.active ? 'Ativa' : 'Inativa'}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 mt-1 truncate">{c.trade_name}</h3>
                  <div className="text-[11px] text-slate-500 truncate">{c.legal_name}</div>
                  {c.tagline && <div className="text-[11px] text-[#cf8415] truncate">{c.tagline}</div>}
                </div>
                {canManage && (
                  <button
                    onClick={() => openEdit(c)}
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 shrink-0"
                    title="Editar empresa"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <dl className="text-[11px] space-y-1 border-t border-slate-100 pt-2">
                <div className="flex justify-between gap-2"><dt className="text-slate-500">CNPJ</dt><dd className="font-mono text-slate-800">{c.cnpj}</dd></div>
                {c.ie && <div className="flex justify-between gap-2"><dt className="text-slate-500">I.E.</dt><dd className="text-slate-800">{c.ie}</dd></div>}
                {(c.city || c.state) && (
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Cidade</dt><dd className="text-slate-800">{[c.city, c.state].filter(Boolean).join(' / ')}</dd></div>
                )}
                {c.phone && <div className="flex justify-between gap-2"><dt className="text-slate-500">Telefone</dt><dd className="text-slate-800">{c.phone}</dd></div>}
                {c.email && <div className="flex justify-between gap-2"><dt className="text-slate-500">E-mail</dt><dd className="text-slate-800 truncate">{c.email}</dd></div>}
              </dl>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-600 border-t border-slate-100 pt-2">
                <Users className="w-3.5 h-3.5 text-[#cf8415]" /> {c.users_count ?? 0} colaborador(es) vinculado(s)
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && canManage && (
        <Modal title={editing ? `Editar empresa — ${editing.trade_name}` : 'Nova empresa'} onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {field('code', 'Código *', { placeholder: 'Ex.: FILIAL-PB' })}
              {field('cnpj', 'CNPJ *', { placeholder: '00.000.000/0000-00' })}
              {field('trade_name', 'Nome fantasia *')}
              {field('legal_name', 'Razão social *')}
              {field('ie', 'Inscrição estadual')}
              {field('tagline', 'Slogan / descrição curta')}
              {field('address', 'Endereço', { span: true })}
              {field('city', 'Cidade')}
              {field('state', 'UF', { placeholder: 'PE' })}
              {field('phone', 'Telefone')}
              {field('email', 'E-mail')}
              {field('support_hours', 'Horário de atendimento', { placeholder: 'Seg. a Sex., 8h às 18h', span: true })}
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" className="accent-[#cf8415]" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />
                Empresa padrão
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" className="accent-[#cf8415]" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                Ativa
              </label>
            </div>
            <ErrorBox text={formError} />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-[#edb94f]" />}
                {editing ? 'Salvar alterações' : 'Criar empresa'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function UsuariosPage() {
  const { can, loading } = useAuth();
  const [tab, setTab] = useState<'users' | 'companies'>('users');
  const canViewCompanies = can('companies:view');

  useEffect(() => {
    if (!loading && tab === 'companies' && !canViewCompanies) setTab('users');
  }, [loading, tab, canViewCompanies]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Carregando...
      </div>
    );
  }

  if (!can('users:view')) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-600">
        Você não tem permissão para acessar Usuários &amp; Empresas.
      </div>
    );
  }

  const tabCls = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border-b-2 -mb-px transition-colors ${
      active ? 'border-[#cf8415] text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
    }`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Usuários &amp; Empresas</h1>
        <p className="text-sm text-slate-500">Colaboradores, perfis de acesso (RBAC) e empresas do grupo Danmetro.</p>
      </div>

      <div className="flex border-b border-slate-200">
        <button className={tabCls(tab === 'users')} onClick={() => setTab('users')}>
          <Users className="w-4 h-4" /> Colaboradores &amp; Perfis
        </button>
        {canViewCompanies && (
          <button className={tabCls(tab === 'companies')} onClick={() => setTab('companies')}>
            <Building2 className="w-4 h-4" /> Empresas
          </button>
        )}
      </div>

      {tab === 'users' ? <UsersTab /> : <CompaniesTab />}
    </div>
  );
}
