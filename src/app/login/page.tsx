'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  LogIn,
  Loader2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Gauge,
  AlertCircle,
  Users,
  KeyRound,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { DEMO_ACCOUNTS, ROLE_META } from '@/lib/rbac-labels';

const SHOW_DEMO_ACCOUNTS =
  process.env.NODE_ENV !== 'production' ||
  process.env.NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS === 'true';

function sanitizeNext(next: string | null): string {
  if (!next) return '/';
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/login')) return '/';
  return next;
}

function LoginContent() {
  const searchParams = useSearchParams();
  const next = sanitizeNext(searchParams.get('next'));
  const { refresh } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);

  // Etapa 2FA (TOTP / Código de recuperação)
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaEmail, setMfaEmail] = useState('');
  const [mfaCode, setMfaCode] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mfaToken) {
      if (!mfaCode.trim()) {
        setError('Informe o código de 6 dígitos do seu aplicativo autenticador (ou código de recuperação).');
        return;
      }
      setLoading(true);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ mfaToken, mfaCode: mfaCode.trim() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.error) {
          setError(data.error || 'Código 2FA inválido.');
          setLoading(false);
          return;
        }
        await refresh();
        window.location.href = next;
      } catch {
        setError('Falha de conexão com o servidor. Tente novamente.');
        setLoading(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Informe e-mail e senha para continuar.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        setError(data.error || 'Não foi possível entrar. Verifique suas credenciais.');
        setLoading(false);
        return;
      }
      if (data.mfaRequired && data.mfaToken) {
        setMfaToken(String(data.mfaToken));
        setMfaEmail(String(data.email || email.trim()));
        setMfaCode('');
        setLoading(false);
        return;
      }
      await refresh();
      window.location.href = next;
    } catch {
      setError('Falha de conexão com o servidor. Tente novamente.');
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string, hint: string) => {
    setMfaToken(null);
    setEmail(demoEmail);
    setPassword(hint);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        {/* Painel institucional */}
        <div className="hidden lg:flex flex-col justify-between bg-slate-900 text-white p-10 relative overflow-hidden">
          <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-[#cf8415]/10" />
          <div className="absolute -left-16 -bottom-20 w-64 h-64 rounded-full bg-[#edb94f]/10" />
          <div className="relative">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#cf8415] flex items-center justify-center">
                <Gauge className="w-6 h-6 text-white" />
              </div>
              <div>
                <div className="text-xl font-bold tracking-tight">DANMETRO</div>
                <div className="text-[11px] text-slate-400 uppercase tracking-widest">Metrologia &amp; Calibração</div>
              </div>
            </div>
          </div>
          <div className="relative space-y-4">
            <h2 className="text-3xl font-bold leading-tight">
              Gestão integrada de <span className="text-[#edb94f]">ordens de serviço</span>, cotações e laboratório.
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Ambiente protegido em conformidade com a ABNT NBR ISO/IEC 17025 (§4.2 e §7.11) e LGPD. Acesso restrito a colaboradores autorizados.
            </p>
            <div className="space-y-1.5 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#edb94f]" />
                Sessões rastreadas, 2FA TOTP e bloqueio anti força bruta ativos
              </div>
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#edb94f]" />
                Trilha de auditoria encadeada SHA-256 &amp; criptografia AES-256-GCM
              </div>
            </div>
          </div>
          <div className="relative text-[11px] text-slate-500">© {new Date().getFullYear()} Danmetro. Todos os direitos reservados.</div>
        </div>

        {/* Formulário */}
        <div className="p-6 sm:p-10 flex flex-col justify-center">
          <div className="lg:hidden flex items-center gap-2 mb-6">
            <div className="w-9 h-9 rounded-lg bg-[#cf8415] flex items-center justify-center">
              <Gauge className="w-5 h-5 text-white" />
            </div>
            <div className="text-lg font-bold text-slate-900 tracking-tight">DANMETRO</div>
          </div>

          {mfaToken ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setMfaToken(null);
                  setMfaCode('');
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-3 w-fit"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Voltar para e-mail e senha
              </button>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <KeyRound className="w-6 h-6 text-[#cf8415]" />
                Verificação em Dois Fatores
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Digite o código de 6 dígitos do aplicativo autenticador para <strong>{mfaEmail}</strong> (ou um código de recuperação <span className="font-mono">XXXX-XXXX</span>).
              </p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="mfaCode" className="block text-xs font-semibold text-slate-700 mb-1">
                    Código 2FA / Recuperação
                  </label>
                  <input
                    id="mfaCode"
                    type="text"
                    inputMode="text"
                    autoComplete="one-time-code"
                    autoFocus
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="000000 ou XXXX-XXXX"
                    className="w-full px-4 py-3 text-center text-lg font-mono tracking-widest border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415] focus:ring-2 focus:ring-[#cf8415]/20"
                  />
                </div>

                {error && (
                  <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-60"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-[#edb94f]" />}
                  {loading ? 'Validando...' : 'Confirmar Acesso 2FA'}
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Acessar o sistema</h1>
              <p className="text-sm text-slate-500 mt-1">Entre com seu e-mail corporativo e senha.</p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="email" className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="email"
                      type="email"
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nome@danmetro.com.br"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415] focus:ring-2 focus:ring-[#cf8415]/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="password" className="block text-xs font-semibold text-slate-700 mb-1">Senha</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#cf8415] focus:ring-2 focus:ring-[#cf8415]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-60"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4 text-[#edb94f]" />}
                  {loading ? 'Entrando...' : 'Entrar'}
                </button>
              </form>

              {/* Contas de demonstração (ocultas automaticamente em produção) */}
              {SHOW_DEMO_ACCOUNTS && (
                <div className="mt-6 border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setDemoOpen((v) => !v)}
                    className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#cf8415]" /> Contas de Demonstração (Desenvolvimento)
                    </span>
                    {demoOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {demoOpen && (
                    <div className="divide-y divide-slate-100">
                      {DEMO_ACCOUNTS.map((acc) => {
                        const meta = ROLE_META[acc.role];
                        return (
                          <button
                            key={acc.email}
                            type="button"
                            onClick={() => fillDemo(acc.email, acc.passwordHint)}
                            className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-amber-50/50"
                            title="Clique para preencher e-mail e senha"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">{acc.name}</div>
                              <div className="text-[11px] text-slate-500 truncate">{acc.email} · {acc.sector}</div>
                            </div>
                            <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeClass}`}>
                              {meta.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                      <div className="px-4 py-2 text-[11px] text-slate-500 bg-slate-50">
                        Senha padrão das contas demo: <span className="font-mono font-semibold">{DEMO_ACCOUNTS[0]?.passwordHint}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-100 flex items-center justify-center text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Carregando...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
