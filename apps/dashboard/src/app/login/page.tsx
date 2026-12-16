'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { MeDTO } from '@trono/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { TronoLogo } from '@/components/brand/trono-logo';
import { api, errorMessage } from '@/lib/api';
import { getAuthClient } from '@/lib/auth-client';
import { qk } from '@/lib/queries';

export default function LoginPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);

    const { error } = await getAuthClient().signIn.email({
      email: String(form.get('email')).trim().toLowerCase(),
      password: String(form.get('password')),
    });

    if (error) {
      setPending(false);
      return setError(error.message ?? 'E-mail ou senha inválidos.');
    }

    try {
      const me = await api<MeDTO>('/me');
      if (me.user.scope === 'PLATFORM') {
        await getAuthClient().signOut();
        qc.removeQueries({ queryKey: qk.me });
        setPending(false);
        return setError('Conta corporativa detectada. Utilize o acesso corporativo em /trono-admin/login.');
      }

      if (me.tenants.length > 0 && me.tenants.every((t) => t.status !== 'ACTIVE')) {
        const first = me.tenants[0];
        const statusLabel = first?.status === 'BLOCKED' ? 'bloqueado' : 'suspenso';
        const reason = first?.statusReason
          ? ` Motivo: ${first.statusReason}`
          : ' Entre em contato com o suporte da TRONO.';
        await getAuthClient().signOut();
        qc.removeQueries({ queryKey: qk.me });
        setPending(false);
        return setError(`Estabelecimento ${statusLabel}.${reason}`);
      }

      qc.setQueryData(qk.me, me);
      if (me.user.mustChangePassword) {
        router.replace('/change-password');
      } else {
        router.replace('/orders');
      }
    } catch (err) {
      setPending(false);
      setError(errorMessage(err));
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0B1320] px-4 py-12 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#23334D] bg-[#111C2E] p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <Link href="/">
            <TronoLogo variant="dark" showSubtitle />
          </Link>
          <h1 className="mt-5 text-xl font-extrabold text-white">Área do Cliente-TRONO</h1>
          <p className="mt-1 text-xs text-slate-400">
            Acesse o painel do seu estabelecimento para gerenciar pedidos, cardápio, equipe e telas.
          </p>
        </div>

        <form onSubmit={onSubmit} className="mt-7 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            >
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300" htmlFor="email">
              E-mail
            </label>
            <input
              className="mt-1.5 w-full rounded-lg border border-[#23334D] bg-[#0B1320] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-[#C5A059]"
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="admin@demo.com"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300" htmlFor="password">
              Senha
            </label>
            <input
              className="mt-1.5 w-full rounded-lg border border-[#23334D] bg-[#0B1320] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-[#C5A059]"
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="••••••••"
            />
          </div>

          <button
            className="mt-2 inline-flex w-full items-center justify-center rounded-lg bg-[#C5A059] px-4 py-3 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47] disabled:opacity-60"
            disabled={pending}
          >
            {pending ? 'Entrando...' : 'Entrar no Painel'}
          </button>
        </form>

        <div className="mt-6 border-t border-[#23334D] pt-4 text-center text-xs text-slate-400">
          Ainda não é cliente?{' '}
          <Link href="/#contato" className="font-semibold text-[#C5A059] hover:underline">
            Solicitar demonstração
          </Link>
        </div>
      </div>
    </main>
  );
}