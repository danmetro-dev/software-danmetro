'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, LogOut, ShieldAlert } from 'lucide-react';

function AcessoNegadoContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const from = searchParams.get('from');
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleSwitchAccount() {
    try {
      setLoggingOut(true);
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-8 text-center">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-5">
          <ShieldAlert className="w-7 h-7" />
        </div>

        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 mb-1">
          Acesso Restrito
        </p>
        <h1 className="text-2xl font-bold text-slate-900 mb-2">
          Permissão insuficiente
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-5">
          O seu perfil atual não possui permissão para acessar esta área do
          Software Danmetro. Caso precise deste acesso, solicite ao
          administrador do sistema.
        </p>

        {from && (
          <div className="mb-6 rounded-lg bg-slate-100 border border-slate-200 px-3 py-2 text-xs text-slate-600">
            Rota solicitada:{' '}
            <span className="font-mono font-medium text-slate-800">{from}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <Link
            href="/"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar ao Painel
          </Link>
          <button
            type="button"
            onClick={handleSwitchAccount}
            disabled={loggingOut}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {loggingOut ? 'Saindo...' : 'Trocar de Conta'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AcessoNegadoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 text-sm text-slate-500">
          Carregando...
        </div>
      }
    >
      <AcessoNegadoContent />
    </Suspense>
  );
}
