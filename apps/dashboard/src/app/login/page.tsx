'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { MeDTO } from '@trono/shared';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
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
      return setError(error.message ?? 'Falha no login');
    }

    try {
      const me = await api<MeDTO>('/me');
      if (me.user.scope === 'PLATFORM') {
        await getAuthClient().signOut();
        qc.removeQueries({ queryKey: qk.me });
        setPending(false);
        return setError('Conta corporativa detectada. Utilize o acesso em /trono-admin/login.');
      }

      qc.setQueryData(qk.me, me);
      router.replace('/orders');
    } catch (err) {
      setPending(false);
      setError(errorMessage(err));
    }
  }

  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="mb-6 text-2xl font-bold">TRONO — Entrar</h1>
      <form onSubmit={onSubmit} className="card space-y-4">
        <div>
          <label className="label" htmlFor="email">E-mail</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="password">Senha</label>
          <input className="input" id="password" name="password" type="password" required autoComplete="current-password" />
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={pending}>
          {pending ? 'Entrando...' : 'Entrar'}
        </button>
      </form>
      <p className="mt-4 text-xs text-gray-600">
        Acesso exclusivo para estabelecimentos provisionados pela TRONO.
      </p>
    </main>
  );
}