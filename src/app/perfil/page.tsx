'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UserCircle2,
  Building2,
  ShieldCheck,
  Save,
  KeyRound,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Mail,
  Briefcase,
  Clock,
  Layers,
  Eye,
  EyeOff,
  Smartphone,
  MonitorSmartphone,
  LogOut,
  Copy,
  RefreshCw,
} from 'lucide-react';
import { useAuth, getInitials } from '@/components/AuthProvider';
import { getRoleMeta, PERMISSION_GROUPS, PERMISSION_LABELS } from '@/lib/rbac-labels';
import { validatePasswordPolicy } from '@/lib/security-password';

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Nunca';
  const d = new Date(value.includes('T') || value.endsWith('Z') ? value : value.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

type Feedback = { type: 'ok' | 'error'; text: string } | null;

function FeedbackBox({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  const ok = feedback.type === 'ok';
  return (
    <div
      className={`flex items-start gap-2 text-xs rounded-lg px-3 py-2 border ${
        ok ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-red-700 bg-red-50 border-red-200'
      }`}
    >
      {ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-px" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-px" />}
      <span>{feedback.text}</span>
    </div>
  );
}

const inputCls =
  'w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415] disabled:bg-slate-50';
const labelCls = 'block text-[11px] font-semibold text-slate-600 mb-1';

export default function PerfilPage() {
  const { user, company, permissions, loading, refresh } = useAuth();

  const [form, setForm] = useState({ name: '', phone: '', sector: '', job_title: '' });
  const [savingData, setSavingData] = useState(false);
  const [dataFeedback, setDataFeedback] = useState<Feedback>(null);

  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<Feedback>(null);

  // 2FA TOTP state
  const [mfaStatus, setMfaStatus] = useState<{ enabled: boolean; recoveryCodesRemaining: number }>({
    enabled: false,
    recoveryCodesRemaining: 0,
  });
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [mfaConfirmPwd, setMfaConfirmPwd] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaFeedback, setMfaFeedback] = useState<Feedback>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disableMode, setDisableMode] = useState(false);

  // Active sessions state
  const [sessions, setSessions] = useState<Array<Record<string, unknown>>>([]);
  const [sessBusy, setSessBusy] = useState(false);

  const loadSecurityPanels = useCallback(async () => {
    const [mfaRes, sessRes] = await Promise.all([
      fetch('/api/auth/mfa', { cache: 'no-store' }),
      fetch('/api/auth/sessions', { cache: 'no-store' }),
    ]);
    if (mfaRes.ok) {
      const m = await mfaRes.json();
      setMfaStatus({
        enabled: Boolean(m.enabled),
        recoveryCodesRemaining: Number(m.recoveryCodesRemaining || 0),
      });
    }
    if (sessRes.ok) {
      const s = await sessRes.json();
      setSessions(s.sessions || []);
    }
  }, []);

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name || '',
        phone: user.phone || '',
        sector: user.sector || '',
        job_title: user.job_title || '',
      });
      loadSecurityPanels();
    }
  }, [user, loadSecurityPanels]);

  const pwdPolicy = useMemo(
    () =>
      validatePasswordPolicy(pwd.newPassword, {
        email: user?.email,
        name: user?.name,
      }),
    [pwd.newPassword, user?.email, user?.name]
  );

  if (loading || !user) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Carregando perfil...
      </div>
    );
  }

  const meta = getRoleMeta(user.role);
  const permSet = new Set(permissions);
  const activeGroups = PERMISSION_GROUPS.map((g) => ({
    ...g,
    permissions: g.permissions.filter((p) => permSet.has(p)),
  })).filter((g) => g.permissions.length > 0);

  const handleSaveData = async (e: React.FormEvent) => {
    e.preventDefault();
    setDataFeedback(null);
    if (!form.name.trim()) {
      setDataFeedback({ type: 'error', text: 'O nome é obrigatório.' });
      return;
    }
    setSavingData(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          name: form.name.trim(),
          phone: form.phone.trim(),
          sector: form.sector.trim(),
          job_title: form.job_title.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        setDataFeedback({ type: 'error', text: data.error || 'Não foi possível salvar seus dados.' });
        return;
      }
      await refresh();
      setDataFeedback({ type: 'ok', text: 'Dados atualizados com sucesso.' });
    } catch {
      setDataFeedback({ type: 'error', text: 'Falha de conexão com o servidor.' });
    } finally {
      setSavingData(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);
    if (!pwd.currentPassword) {
      setPwdFeedback({ type: 'error', text: 'Informe a senha atual.' });
      return;
    }
    if (!pwdPolicy.valid) {
      setPwdFeedback({ type: 'error', text: pwdPolicy.errors[0] || 'A nova senha não atende à política forte.' });
      return;
    }
    if (pwd.newPassword !== pwd.confirm) {
      setPwdFeedback({ type: 'error', text: 'A confirmação não confere com a nova senha.' });
      return;
    }
    if (pwd.newPassword === pwd.currentPassword) {
      setPwdFeedback({ type: 'error', text: 'A nova senha deve ser diferente da atual.' });
      return;
    }
    setSavingPwd(true);
    try {
      const res = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ currentPassword: pwd.currentPassword, newPassword: pwd.newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        setPwdFeedback({ type: 'error', text: data.error || 'Não foi possível alterar a senha.' });
        return;
      }
      setPwd({ currentPassword: '', newPassword: '', confirm: '' });
      setPwdFeedback({ type: 'ok', text: 'Senha alterada com sucesso e outras sessões encerradas.' });
      await refresh();
      await loadSecurityPanels();
    } catch {
      setPwdFeedback({ type: 'error', text: 'Falha de conexão com o servidor.' });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleStartMfaSetup = async () => {
    setMfaFeedback(null);
    setRecoveryCodes(null);
    setMfaBusy(true);
    try {
      const res = await fetch('/api/auth/mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setup' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMfaFeedback({ type: 'error', text: data.error || 'Erro ao iniciar 2FA.' });
        return;
      }
      setMfaSetup({ secret: data.secret, qrDataUrl: data.qrDataUrl });
      setMfaCode('');
      setMfaConfirmPwd('');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaSetup) return;
    setMfaFeedback(null);
    setMfaBusy(true);
    try {
      const res = await fetch('/api/auth/mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'enable',
          secret: mfaSetup.secret,
          code: mfaCode.trim(),
          currentPassword: mfaConfirmPwd,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMfaFeedback({ type: 'error', text: data.error || 'Não foi possível ativar o 2FA.' });
        return;
      }
      setMfaSetup(null);
      setMfaCode('');
      setMfaConfirmPwd('');
      setRecoveryCodes(data.recoveryCodes || []);
      setMfaFeedback({
        type: 'ok',
        text: '2FA ativado com sucesso! Guarde os 8 códigos de recuperação abaixo em local seguro.',
      });
      await refresh();
      await loadSecurityPanels();
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaFeedback(null);
    setMfaBusy(true);
    try {
      const res = await fetch('/api/auth/mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'disable',
          currentPassword: mfaConfirmPwd,
          code: mfaCode.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMfaFeedback({ type: 'error', text: data.error || 'Não foi possível desativar o 2FA.' });
        return;
      }
      setDisableMode(false);
      setMfaCode('');
      setMfaConfirmPwd('');
      setRecoveryCodes(null);
      setMfaFeedback({ type: 'ok', text: '2FA desativado nesta conta.' });
      await refresh();
      await loadSecurityPanels();
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRevokeSession = async (jti?: string) => {
    setSessBusy(true);
    try {
      const url = jti ? `/api/auth/sessions?jti=${encodeURIComponent(jti)}` : '/api/auth/sessions?others=1';
      await fetch(url, { method: 'DELETE' });
      await loadSecurityPanels();
    } finally {
      setSessBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Meu Perfil &amp; Segurança</h1>
        <p className="text-sm text-slate-500">
          Seus dados de acesso, autenticação 2FA (TOTP), sessões ativas e permissões do perfil.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Cartão do usuário */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-slate-900 text-[#edb94f] flex items-center justify-center text-xl font-bold shrink-0">
              {getInitials(user.name)}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-900 truncate">{user.name}</h2>
              <div className="text-xs text-slate-500 truncate inline-flex items-center gap-1">
                <Mail className="w-3.5 h-3.5" /> {user.email}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeClass}`}>
                  {meta.label}
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                    mfaStatus.enabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {mfaStatus.enabled ? '2FA Ativo' : '2FA Inativo'}
                </span>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">{meta.description}</p>
          <dl className="grid grid-cols-1 gap-2 text-xs">
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
              <dt className="text-slate-500 inline-flex items-center gap-1.5"><Briefcase className="w-3.5 h-3.5" /> Cargo</dt>
              <dd className="font-semibold text-slate-800 text-right">{user.job_title || '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
              <dt className="text-slate-500 inline-flex items-center gap-1.5"><Layers className="w-3.5 h-3.5" /> Setor</dt>
              <dd className="font-semibold text-slate-800 text-right">{user.sector || '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
              <dt className="text-slate-500 inline-flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Último login</dt>
              <dd className="font-semibold text-slate-800 text-right">{formatDateTime(user.last_login_at)}</dd>
            </div>
          </dl>
        </div>

        {/* Cartão da empresa */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#cf8415]" />
            <h3 className="text-sm font-bold text-slate-900">Empresa Vinculada</h3>
          </div>
          {company ? (
            <div className="space-y-2 text-xs">
              <div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">#{company.code}</span>
                <div className="text-base font-bold text-slate-900 mt-1">{company.trade_name}</div>
                <div className="text-[11px] text-slate-500">{company.legal_name}</div>
                {company.tagline && <div className="text-[11px] text-[#cf8415] mt-0.5">{company.tagline}</div>}
              </div>
              <dl className="space-y-1.5 border-t border-slate-100 pt-2">
                <div className="flex justify-between gap-2"><dt className="text-slate-500">CNPJ</dt><dd className="font-mono text-slate-800">{company.cnpj}</dd></div>
                {company.ie && <div className="flex justify-between gap-2"><dt className="text-slate-500">I.E.</dt><dd className="text-slate-800">{company.ie}</dd></div>}
                {(company.city || company.state) && (
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Cidade</dt><dd className="text-slate-800">{[company.city, company.state].filter(Boolean).join(' / ')}</dd></div>
                )}
                {company.phone && <div className="flex justify-between gap-2"><dt className="text-slate-500">Telefone</dt><dd className="text-slate-800">{company.phone}</dd></div>}
                {company.email && <div className="flex justify-between gap-2"><dt className="text-slate-500">E-mail</dt><dd className="text-slate-800 truncate">{company.email}</dd></div>}
                {company.support_hours && <div className="flex justify-between gap-2"><dt className="text-slate-500">Atendimento</dt><dd className="text-slate-800 text-right">{company.support_hours}</dd></div>}
              </dl>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Nenhuma empresa vinculada ao seu usuário.</p>
          )}
        </div>

        {/* Permissões ativas */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#cf8415]" />
              <h3 className="text-sm font-bold text-slate-900">Permissões Ativas</h3>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">{permissions.length}</span>
          </div>
          {activeGroups.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhuma permissão atribuída.</p>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {activeGroups.map((g) => (
                <div key={g.id}>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">{g.title}</div>
                  <ul className="space-y-1">
                    {g.permissions.map((p) => (
                      <li key={p} className="flex items-center gap-1.5 text-xs text-slate-700">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        {PERMISSION_LABELS[p]}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Linha 2: Meus Dados + Alterar Senha Forte */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleSaveData} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <UserCircle2 className="w-5 h-5 text-[#cf8415]" />
            <h3 className="text-sm font-bold text-slate-900">Meus Dados</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelCls}>Nome completo *</label>
              <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>E-mail (login)</label>
              <input className={inputCls} value={user.email} disabled />
            </div>
            <div>
              <label className={labelCls}>Telefone</label>
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(81) 99999-0000" />
            </div>
            <div>
              <label className={labelCls}>Cargo</label>
              <input className={inputCls} value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Setor</label>
              <input className={inputCls} value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} />
            </div>
          </div>
          <FeedbackBox feedback={dataFeedback} />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingData}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-60"
            >
              {savingData ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-[#edb94f]" />}
              Salvar Dados
            </button>
          </div>
        </form>

        <form onSubmit={handleChangePassword} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#cf8415]" />
              <h3 className="text-sm font-bold text-slate-900">Alterar Senha (Política Forte)</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800"
            >
              {showPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showPwd ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className={labelCls}>Senha atual</label>
              <input
                type={showPwd ? 'text' : 'password'}
                autoComplete="current-password"
                className={inputCls}
                value={pwd.currentPassword}
                onChange={(e) => setPwd({ ...pwd, currentPassword: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Nova senha (mín. 10, A-z, 0-9, !@#)</label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  className={inputCls}
                  value={pwd.newPassword}
                  onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Confirmar nova senha</label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  className={inputCls}
                  value={pwd.confirm}
                  onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })}
                />
              </div>
            </div>
          </div>

          {pwd.newPassword && (
            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Força da senha:</span>
                <span
                  className={`font-bold ${
                    pwdPolicy.score >= 3 ? 'text-emerald-700' : pwdPolicy.score === 2 ? 'text-amber-600' : 'text-rose-600'
                  }`}
                >
                  {pwdPolicy.label}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 h-1.5">
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    className={`rounded-full ${
                      pwdPolicy.score >= step
                        ? pwdPolicy.score >= 3
                          ? 'bg-emerald-500'
                          : pwdPolicy.score === 2
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                        : 'bg-slate-100'
                    }`}
                  />
                ))}
              </div>
              {pwdPolicy.errors.length > 0 && (
                <div className="text-rose-600">{pwdPolicy.errors[0]}</div>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-500">
            Ao alterar a senha, todas as outras sessões abertas com sua conta são revogadas imediatamente.
          </p>
          <FeedbackBox feedback={pwdFeedback} />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPwd}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-60"
            >
              {savingPwd ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4 text-[#edb94f]" />}
              Alterar Senha
            </button>
          </div>
        </form>
      </div>

      {/* Linha 3: Autenticação 2FA (TOTP) + Minhas Sessões Ativas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 2FA TOTP */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-[#cf8415]" />
              <h3 className="text-sm font-bold text-slate-900">Autenticação em Dois Fatores (2FA — TOTP)</h3>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                mfaStatus.enabled
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {mfaStatus.enabled ? 'PROTEGIDO (ATIVO)' : 'DESATIVADO'}
            </span>
          </div>

          <p className="text-slate-500">
            Proteja sua conta com códigos temporários de 6 dígitos (Google Authenticator, Microsoft Authenticator ou Authy). O segredo é armazenado criptografado em AES-256-GCM.
          </p>

          <FeedbackBox feedback={mfaFeedback} />

          {recoveryCodes && recoveryCodes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
              <div className="font-bold text-amber-950 flex items-center justify-between">
                <span>Códigos de Recuperação (uso único — salve agora!)</span>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(recoveryCodes.join('\n'))}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-amber-300 text-[10px] font-semibold text-amber-900"
                >
                  <Copy className="w-3 h-3" /> Copiar
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono text-[11px] font-bold text-slate-900">
                {recoveryCodes.map((rc) => (
                  <div key={rc} className="px-2 py-1 rounded bg-white border border-amber-200 text-center">
                    {rc}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!mfaStatus.enabled && !mfaSetup && (
            <button
              type="button"
              disabled={mfaBusy}
              onClick={handleStartMfaSetup}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-[#edb94f]" />
              Ativar 2FA com QR Code
            </button>
          )}

          {mfaSetup && (
            <form onSubmit={handleEnableMfa} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={mfaSetup.qrDataUrl}
                  alt="QR Code 2FA"
                  className="w-36 h-36 bg-white p-1.5 rounded-lg border border-slate-200 shrink-0"
                />
                <div className="space-y-1.5">
                  <div className="font-bold text-slate-900">1. Escaneie o QR Code no aplicativo autenticador</div>
                  <p className="text-[11px] text-slate-600">
                    Ou digite manualmente a chave secreta Base32 abaixo:
                  </p>
                  <div className="font-mono text-[11px] font-bold px-2.5 py-1.5 rounded bg-white border border-slate-200 break-all">
                    {mfaSetup.secret}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className={labelCls}>2. Confirme sua senha atual *</label>
                  <input
                    required
                    type="password"
                    value={mfaConfirmPwd}
                    onChange={(e) => setMfaConfirmPwd(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>3. Código de 6 dígitos gerado *</label>
                  <input
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="000000"
                    className={`${inputCls} font-mono tracking-widest`}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMfaSetup(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={mfaBusy}
                  className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                >
                  Confirmar e Ativar 2FA
                </button>
              </div>
            </form>
          )}

          {mfaStatus.enabled && !disableMode && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 flex-wrap">
              <span className="text-slate-600">
                Códigos de recuperação restantes: <strong>{mfaStatus.recoveryCodesRemaining}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setDisableMode(true);
                  setMfaConfirmPwd('');
                  setMfaCode('');
                }}
                className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold"
              >
                Desativar 2FA
              </button>
            </div>
          )}

          {mfaStatus.enabled && disableMode && (
            <form onSubmit={handleDisableMfa} className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
              <div className="font-bold text-rose-900">Confirmar desativação do 2FA</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  type="password"
                  placeholder="Senha atual"
                  value={mfaConfirmPwd}
                  onChange={(e) => setMfaConfirmPwd(e.target.value)}
                  className="px-3 py-2 border border-rose-200 rounded-lg bg-white"
                />
                <input
                  required
                  placeholder="Código 2FA (6 dígitos)"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  className="px-3 py-2 border border-rose-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDisableMode(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={mfaBusy}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-700 text-white font-semibold"
                >
                  Desativar 2FA
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Minhas Sessões Ativas */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MonitorSmartphone className="w-5 h-5 text-[#cf8415]" />
              <h3 className="text-sm font-bold text-slate-900">
                Minhas Sessões Ativas ({sessions.length})
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              {sessions.length > 1 && (
                <button
                  type="button"
                  disabled={sessBusy}
                  onClick={() => handleRevokeSession()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold text-[11px]"
                >
                  <LogOut className="w-3 h-3" />
                  Encerrar outras
                </button>
              )}
              <button
                type="button"
                onClick={loadSecurityPanels}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500"
                title="Atualizar sessões"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {sessions.length === 0 && (
              <p className="text-slate-400">Nenhuma sessão rastreada ativa.</p>
            )}
            {sessions.map((s) => (
              <div
                key={String(s.jti)}
                className={`p-3 rounded-lg border flex items-center justify-between gap-3 ${
                  s.isCurrent ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-slate-900">
                      IP: {String(s.ip_address || '127.0.0.1')}
                    </span>
                    {Boolean(s.isCurrent) && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        Sessão Atual
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate max-w-xs">
                    {String(s.user_agent || 'Navegador')}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Última atividade: {formatDateTime(String(s.last_seen_at))}
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    disabled={sessBusy}
                    onClick={() => handleRevokeSession(String(s.jti))}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold"
                  >
                    <LogOut className="w-3 h-3" /> Encerrar
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
