'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { MeDTO } from '@trono/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { TronoLogo } from '@/components/brand/trono-logo';
import { adminQk } from '@/lib/admin-queries';
import { api, errorMessage } from '@/lib/api';
import { getAdminAuthClient } from '@/lib/auth-client';

export default function TronoAdminLoginPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const signInResult = await getAdminAuthClient().signIn.email({
        email: email.trim().toLowerCase(),
        password,
      });

      if (signInResult.error) {
        setError(signInResult.error.message ?? 'Credenciais inválidas.');
        setPending(false);
        return;
      }

      const me = await api<MeDTO>('/api/admin/me');
      if (me.user.scope !== 'PLATFORM' || !me.user.platformRole) {
        await getAdminAuthClient().signOut();
        qc.removeQueries({ queryKey: ['admin'] });
        setError('Acesso restrito à equipe corporativa da TRONO. Utilize a Área do Cliente.');
        setPending(false);
        return;
      }

      qc.setQueryData(adminQk.me, me);
      router.replace('/trono-admin');
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0B1320] px-4 py-12 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#23334D] bg-[#111C2E] p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <TronoLogo variant="dark" />
          <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#C5A059]/45 bg-[#0B1320] px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[#C5A059]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#C5A059]" />
            Acesso Corporativo TRONO
          </span>
          <h1 className="mt-4 text-xl font-bold text-white">Backoffice Master</h1>
          <p className="mt-1 text-xs text-slate-400">
            Administração interna de clientes, planos, conteúdo institucional e auditoria.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="admin-email" className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              E-mail corporativo
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@trono.com.br"
              className="mt-1.5 w-full rounded-lg border border-[#23334D] bg-[#0B1320] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-[#C5A059]"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Senha
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1.5 w-full rounded-lg border border-[#23334D] bg-[#0B1320] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-[#C5A059]"
            />
          </div>

          <button
            type="submit"
            disabled={pending}
            className="mt-2 inline-flex w-full items-center justify-center rounded-lg bg-[#C5A059] px-4 py-3 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? 'Validando credenciais...' : 'Entrar no TRONO Master'}
          </button>
        </form>

        <div className="mt-6 border-t border-[#23334D] pt-4 text-center text-xs text-slate-400">
          É cliente de um estabelecimento?{' '}
          <Link href="/login" className="font-semibold text-[#C5A059] hover:underline">
            Ir para Área do Cliente
          </Link>
        </div>
      </div>
    </main>
  );
}