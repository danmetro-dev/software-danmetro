'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  Unlock,
  KeyRound,
  HardDriveDownload,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  MonitorSmartphone,
  LogOut,
  FileKey2,
  Activity,
  Sliders,
  Download,
  Save,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { formatDateTimeBR } from '@/lib/utils';

interface PostureCheck {
  id: string;
  label: string;
  category: string;
  status: 'OK' | 'WARN' | 'CRITICAL';
  weight: number;
  earned: number;
  detail: string;
}

interface SecurityOverview {
  score: number;
  grade: string;
  checks: PostureCheck[];
  auditChain: {
    valid: boolean;
    totalEntries: number;
    checkedEntries: number;
    brokenAtId: number | null;
    reason: string;
    latestHash: string | null;
  };
  sqliteIntegrity: string;
  vaultStatus: { source: string; strong: boolean; fingerprint: string };
  authSecretStatus: { configured: boolean; strong: boolean; mode: string };
  settings: {
    max_login_attempts: number;
    lockout_minutes: number;
    idle_timeout_minutes: number;
    session_max_hours: number;
    require_mfa_admin: number;
    require_strong_password: number;
    backup_retention_days: number;
    updated_by: string | null;
    updated_at: string;
  };
  stats: {
    activeSessions: number;
    lockedAccounts: number;
    mfaUsers: number;
    totalActiveUsers: number;
    defaultPasswordUsers: number;
    backupsCount: number;
    failedLogins24h: number;
    criticalEvents24h: number;
  };
  activeSessions: Array<Record<string, unknown>>;
  lockedUsers: Array<{
    id: number;
    name: string;
    email: string;
    role: string;
    failed_login_attempts: number;
    locked_until: string | null;
    isLocked: boolean;
  }>;
  backups: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
}

const SEV_STYLES: Record<string, string> = {
  CRITICAL: 'bg-rose-100 text-rose-900 border-rose-300',
  HIGH: 'bg-orange-100 text-orange-900 border-orange-300',
  MEDIUM: 'bg-amber-50 text-amber-800 border-amber-200',
  INFO: 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function SegurancaPage() {
  const { can } = useAuth();
  const canManage = can('security:manage');

  const [tab, setTab] = useState<'postura' | 'backups' | 'sessoes' | 'eventos' | 'politicas'>('postura');
  const [sevFilter, setSevFilter] = useState('');
  const [data, setData] = useState<SecurityOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [backupNote, setBackupNote] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [policyForm, setPolicyForm] = useState({
    max_login_attempts: '5',
    lockout_minutes: '15',
    idle_timeout_minutes: '60',
    session_max_hours: '8',
    require_mfa_admin: false,
    require_strong_password: true,
    backup_retention_days: '90',
  });

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6500);
  };

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (sevFilter) sp.set('severity', sevFilter);
    const res = await fetch(`/api/security/overview?${sp.toString()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const json = (await res.json()) as SecurityOverview;
    setData(json);
    if (json.settings) {
      setPolicyForm({
        max_login_attempts: String(json.settings.max_login_attempts),
        lockout_minutes: String(json.settings.lockout_minutes),
        idle_timeout_minutes: String(json.settings.idle_timeout_minutes),
        session_max_hours: String(json.settings.session_max_hours),
        require_mfa_admin: Number(json.settings.require_mfa_admin) === 1,
        require_strong_password: Number(json.settings.require_strong_password) === 1,
        backup_retention_days: String(json.settings.backup_retention_days),
      });
    }
  }, [sevFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const runAction = async (payload: Record<string, unknown>, successMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/security/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice('error', json.error || json.reason || 'Ação de segurança não pôde ser concluída.');
        return json;
      }
      showNotice('success', json.reason || successMsg);
      await load();
      return json;
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyIntegrity = async () => {
    const res = await runAction(
      { action: 'verify_integrity' },
      'Verificação forense concluída!'
    );
    if (res && res.ok === false) {
      showNotice('error', `ALERTA DE INTEGRIDADE: ${res.auditChain?.reason || res.sqliteIntegrity}`);
    }
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(
      { action: 'create_backup', notes: backupNote.trim() || undefined },
      'Backup atômico criptografado em AES-256-GCM gerado e assinado com SHA-256!'
    );
    setBackupNote('');
  };

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(
      {
        action: 'update_settings',
        max_login_attempts: Number(policyForm.max_login_attempts),
        lockout_minutes: Number(policyForm.lockout_minutes),
        idle_timeout_minutes: Number(policyForm.idle_timeout_minutes),
        session_max_hours: Number(policyForm.session_max_hours),
        require_mfa_admin: policyForm.require_mfa_admin,
        require_strong_password: policyForm.require_strong_password,
        backup_retention_days: Number(policyForm.backup_retention_days),
      },
      'Políticas de cibersegurança atualizadas e registradas na auditoria!'
    );
  };

  const scoreColor =
    !data
      ? 'text-slate-900'
      : data.score >= 85
      ? 'text-emerald-700'
      : data.score >= 70
      ? 'text-amber-600'
      : 'text-rose-600';

  const barColor =
    !data
      ? 'bg-slate-400'
      : data.score >= 85
      ? 'bg-emerald-500'
      : data.score >= 70
      ? 'bg-amber-500'
      : 'bg-rose-500';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Lock className="w-6 h-6 text-[#cf8415]" />
            Central de Cibersegurança &amp; Integridade (ISO 17025 §7.11 / LGPD)
          </h1>
          <p className="text-sm text-slate-500">
            Defesa em profundidade: criptografia AES-256-GCM, 2FA TOTP, trilha SHA-256 encadeada, sessões ativas, detecção de intrusão e cofre de backups.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={handleVerifyIntegrity}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Verificar Integridade Forense
          </button>
          {canManage && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction(
                  { action: 'create_backup' },
                  'Backup atômico criptografado AES-256-GCM criado com sucesso!'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-60"
            >
              <HardDriveDownload className="w-4 h-4 text-[#edb94f]" />
              Gerar Backup Criptografado
            </button>
          )}
          <button
            type="button"
            onClick={load}
            className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600"
            title="Atualizar dados"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {notice.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          {notice.text}
        </div>
      )}

      {/* Score & Telemetry Grid */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-3.5">
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-semibold uppercase text-slate-400">
                Índice de Postura de Cibersegurança
              </div>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className={`text-3xl font-extrabold ${scoreColor}`}>{data.score}/100</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-900 text-[#edb94f]">
                  Nota {data.grade}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 mt-2.5 overflow-hidden">
                <div className={`h-full rounded-full ${barColor}`} style={{ width: `${data.score}%` }} />
              </div>
              <div className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-2 flex-wrap">
                <span>Vault AES-256-GCM: <strong className="font-mono">{data.vaultStatus.fingerprint}</strong></span>
                <span>•</span>
                <span>Cadeia SHA-256: <strong className={data.auditChain.valid ? 'text-emerald-700' : 'text-rose-700'}>{data.auditChain.valid ? 'ÍNTEGRA' : 'ALERTA'}</strong></span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Adoção 2FA (TOTP)</div>
            <div className="text-2xl font-bold text-slate-900 mt-1 flex items-center gap-1.5">
              {data.stats.mfaUsers}/{data.stats.totalActiveUsers}
              <KeyRound className="w-4 h-4 text-[#cf8415]" />
            </div>
            <Link href="/perfil" className="text-[11px] font-semibold text-[#cf8415] hover:underline mt-0.5 inline-block">
              Configurar meu 2FA →
            </Link>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Sessões &amp; Cofre</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {data.stats.activeSessions}{' '}
              <span className="text-sm font-normal text-slate-400">/ {data.stats.backupsCount} bak</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Sessões vivas / Backups AES-GCM
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Alertas (24h)</div>
            <div
              className={`text-2xl font-bold mt-1 flex items-center gap-1.5 ${
                data.stats.criticalEvents24h > 0 || data.stats.lockedAccounts > 0
                  ? 'text-rose-600'
                  : 'text-emerald-700'
              }`}
            >
              {data.stats.criticalEvents24h}
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.stats.failedLogins24h} falhas login • {data.stats.lockedAccounts} bloqueada(s)
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 flex-wrap">
        {[
          { id: 'postura', label: 'Postura & Controles (9)', icon: ShieldCheck },
          { id: 'backups', label: `Backups Criptografados (${data?.backups.length || 0})`, icon: FileKey2 },
          { id: 'sessoes', label: `Sessões & Bloqueios (${data?.activeSessions.length || 0})`, icon: MonitorSmartphone },
          { id: 'eventos', label: 'Eventos de Segurança (SIEM)', icon: Activity },
          { id: 'politicas', label: 'Políticas', icon: Sliders },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: POSTURA & CONTROLES */}
      {tab === 'postura' && data && (
        <div className="space-y-4">
          {!data.authSecretStatus.strong && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                Ação Recomendada antes de Produção: Gerar Chaves Criptográficas Exclusivas (256 bits)
              </div>
              <p>
                O servidor ainda está operando com a chave padrão local de desenvolvimento. Execute o comando abaixo no PowerShell para gerar <code className="px-1 py-0.5 bg-amber-100 rounded">.env.local</code> com chaves CSPRNG reais de 256 bits e reinicie o servidor:
              </p>
              <pre className="p-2.5 rounded-lg bg-slate-900 text-amber-200 font-mono text-[11px] overflow-x-auto">
                node scripts/generate-secrets.mjs
              </pre>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {data.checks.map((c) => (
              <div
                key={c.id}
                className={`bg-white rounded-xl border p-4 flex items-start gap-3 text-xs ${
                  c.status === 'CRITICAL'
                    ? 'border-rose-300 bg-rose-50/40'
                    : c.status === 'WARN'
                    ? 'border-amber-200'
                    : 'border-slate-200'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {c.status === 'OK' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : c.status === 'WARN' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{c.label}</span>
                    <span className="font-mono text-[11px] font-bold text-slate-500 shrink-0">
                      {c.earned}/{c.weight} pts
                    </span>
                  </div>
                  <div className="text-[10px] uppercase font-semibold text-slate-400 mt-0.5">{c.category}</div>
                  <p className="text-slate-600 mt-1 leading-relaxed">{c.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: BACKUPS CRIPTOGRAFADOS */}
      {tab === 'backups' && data && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={handleCreateBackup}
              className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3 items-end text-xs"
            >
              <div className="flex-1 w-full">
                <label className="block font-semibold text-slate-700 mb-1">
                  Observação do Snapshot Criptografado (opcional)
                </label>
                <input
                  value={backupNote}
                  onChange={(e) => setBackupNote(e.target.value)}
                  placeholder="Ex.: Backup semanal pré-auditoria ISO 17025 / fechamento mensal"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold shrink-0 disabled:opacity-60"
              >
                <HardDriveDownload className="w-4 h-4 text-[#edb94f]" />
                Criar Backup AES-256-GCM
              </button>
            </form>
          )}

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Arquivo (.dmbak.enc)</th>
                    <th className="px-4 py-3">Criptografia &amp; SHA-256</th>
                    <th className="px-4 py-3">Tamanho</th>
                    <th className="px-4 py-3">Status / Última Verificação</th>
                    {canManage && <th className="px-4 py-3 text-right">Ações</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.backups.length === 0 && (
                    <tr>
                      <td colSpan={canManage ? 5 : 4} className="p-8 text-center text-slate-400">
                        Nenhum backup criptografado gerado ainda. Clique em &ldquo;Criar Backup AES-256-GCM&rdquo; acima (§7.11.3).
                      </td>
                    </tr>
                  )}
                  {data.backups.map((b) => (
                    <tr key={String(b.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">{String(b.filename)}</div>
                        <div className="text-[10px] text-slate-500">
                          Criado em {formatDateTimeBR(String(b.created_at))} por {String(b.created_by)}
                        </div>
                        {Boolean(b.notes) && (
                          <div className="text-[10px] text-slate-400 mt-0.5">{String(b.notes)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-slate-600">
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-[#edb94f] font-bold">
                          {String(b.encryption_alg)}
                        </span>
                        <div className="mt-1">Plain: {String(b.sha256_plain).slice(0, 18)}…</div>
                        <div>Enc: {String(b.sha256_encrypted).slice(0, 18)}…</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700 font-medium">
                        {(Number(b.size_bytes || 0) / 1024).toFixed(1)} KB
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            b.status === 'VERIFIED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {String(b.status)}
                        </span>
                        {Boolean(b.verified_at) && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {formatDateTimeBR(String(b.verified_at))}
                          </div>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                { action: 'verify_backup', backup_id: Number(b.id) },
                                'Backup descriptografado em memória e validado com sucesso!'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-800"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                            Verificar
                          </button>
                          <a
                            href={`/api/security/backup/${b.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                          >
                            <Download className="w-3.5 h-3.5 text-[#edb94f]" />
                            Baixar
                          </a>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SESSÕES ATIVAS & CONTAS BLOQUEADAS */}
      {tab === 'sessoes' && data && (
        <div className="space-y-4">
          {data.lockedUsers.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-2.5 text-xs">
              <div className="font-bold text-rose-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Contas Bloqueadas ou Sob Tentativas Falhas ({data.lockedUsers.length})
              </div>
              <div className="space-y-2">
                {data.lockedUsers.map((u) => (
                  <div
                    key={u.id}
                    className="bg-white rounded-lg border border-rose-200 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {u.name} <span className="font-normal text-slate-500">({u.email})</span>
                      </div>
                      <div className="text-[11px] text-rose-700">
                        {u.failed_login_attempts} falha(s) registrada(s)
                        {u.isLocked && u.locked_until
                          ? ` • Bloqueada até ${formatDateTimeBR(u.locked_until)}`
                          : ''}
                      </div>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            { action: 'unlock_user', user_id: u.id },
                            `Conta ${u.email} desbloqueada com sucesso!`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        Desbloquear
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900">
                Sessões Ativas Rastreadas ({data.activeSessions.length})
              </div>
              {canManage && data.activeSessions.length > 1 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      { action: 'revoke_all_sessions' },
                      'Revogação global concluída — todas as outras sessões foram encerradas!'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Emergência: Encerrar Todas as Outras Sessões
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Usuário / Perfil</th>
                    <th className="px-4 py-3">IP / Dispositivo</th>
                    <th className="px-4 py-3">Início / Última Atividade</th>
                    <th className="px-4 py-3">Expira em</th>
                    {canManage && <th className="px-4 py-3 text-right">Ação</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.activeSessions.map((s) => (
                    <tr key={String(s.jti)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{String(s.user_name)}</div>
                        <div className="text-[10px] text-slate-500">
                          {String(s.user_email)} • {String(s.user_role)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-[11px] font-semibold text-slate-800">
                          {String(s.ip_address || '127.0.0.1')}
                        </div>
                        <div className="text-[10px] text-slate-400 max-w-xs truncate">
                          {String(s.user_agent || '—')}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-600">
                        <div>Início: {formatDateTimeBR(String(s.created_at))}</div>
                        <div>Ativo: {formatDateTimeBR(String(s.last_seen_at))}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-500">
                        {formatDateTimeBR(String(s.expires_at))}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                { action: 'revoke_session', jti: String(s.jti) },
                                'Sessão revogada imediatamente!'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold"
                          >
                            <LogOut className="w-3 h-3" />
                            Encerrar
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EVENTOS DE SEGURANÇA (SIEM) */}
      {tab === 'eventos' && data && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            {['', 'CRITICAL', 'HIGH', 'MEDIUM', 'INFO'].map((sev) => (
              <button
                key={sev || 'ALL'}
                onClick={() => setSevFilter(sev)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                  sevFilter === sev
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {sev || 'Todos'}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Data / Hora</th>
                    <th className="px-4 py-3">Severidade</th>
                    <th className="px-4 py-3">Evento</th>
                    <th className="px-4 py-3">Origem / Conta</th>
                    <th className="px-4 py-3">Descrição</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.events.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400">
                        Nenhum evento de segurança registrado para este filtro.
                      </td>
                    </tr>
                  )}
                  {data.events.map((ev) => (
                    <tr key={String(ev.id)} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-slate-500">
                        {formatDateTimeBR(String(ev.created_at))}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            SEV_STYLES[String(ev.severity)] || SEV_STYLES.INFO
                          }`}
                        >
                          {String(ev.severity)}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] font-bold text-slate-800">
                        {String(ev.event_type)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-600">
                        <div>{String(ev.actor_name || ev.target_email || '—')}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          IP: {String(ev.ip_address || '—')}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 max-w-md">{String(ev.summary)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: POLÍTICAS DE SEGURANÇA */}
      {tab === 'politicas' && data && (
        <form
          onSubmit={handleSavePolicies}
          className="bg-white rounded-xl border border-slate-200 p-5 max-w-2xl space-y-4 text-xs"
        >
          <div className="font-bold text-sm text-slate-900">
            Políticas de Proteção de Conta, Sessão &amp; Retenção (§7.11 / LGPD)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Máximo de falhas antes de bloquear conta
              </label>
              <input
                type="number"
                min={3}
                max={10}
                disabled={!canManage}
                value={policyForm.max_login_attempts}
                onChange={(e) => setPolicyForm({ ...policyForm, max_login_attempts: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Duração do bloqueio (minutos)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                disabled={!canManage}
                value={policyForm.lockout_minutes}
                onChange={(e) => setPolicyForm({ ...policyForm, lockout_minutes: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Timeout por inatividade / Idle (minutos)
              </label>
              <input
                type="number"
                min={10}
                max={480}
                disabled={!canManage}
                value={policyForm.idle_timeout_minutes}
                onChange={(e) => setPolicyForm({ ...policyForm, idle_timeout_minutes: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Duração máxima da sessão (horas)
              </label>
              <input
                type="number"
                min={1}
                max={24}
                disabled={!canManage}
                value={policyForm.session_max_hours}
                onChange={(e) => setPolicyForm({ ...policyForm, session_max_hours: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Retenção mínima de backups (dias)
              </label>
              <input
                type="number"
                min={7}
                max={3650}
                disabled={!canManage}
                value={policyForm.backup_retention_days}
                onChange={(e) => setPolicyForm({ ...policyForm, backup_retention_days: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={policyForm.require_strong_password}
                onChange={(e) => setPolicyForm({ ...policyForm, require_strong_password: e.target.checked })}
              />
              Exigir política de senha forte (mín. 10 chars, maiúscula, minúscula, número e símbolo)
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={policyForm.require_mfa_admin}
                onChange={(e) => setPolicyForm({ ...policyForm, require_mfa_admin: e.target.checked })}
              />
              Recomendar/Exigir 2FA (TOTP) para Administradores e Signatários Autorizados
            </label>
          </div>

          {canManage && (
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-60"
              >
                <Save className="w-4 h-4 text-[#edb94f]" />
                Salvar Políticas de Segurança
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
