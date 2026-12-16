'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { TronoLogo } from '@/components/brand/trono-logo';
import { ApiError, errorMessage } from '@/lib/api';
import { getAuthClient } from '@/lib/auth-client';
import { qk, useForceChangePassword, useMe } from '@/lib/queries';
import { disconnectSocket } from '@/lib/socket';

export default function ChangePasswordPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const changePassword = useForceChangePassword();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) {
      router.replace('/login');
    } else if (me.data && me.data.user.scope === 'PLATFORM') {
      router.replace('/trono-admin');
    }
  }, [me.error, me.data, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError('A nova senha deve ter no mínimo 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('A confirmação da nova senha não confere.');
      return;
    }
    if (currentPassword === newPassword) {
      setError('A nova senha precisa ser diferente da senha temporária/atual.');
      return;
    }

    try {
      await changePassword.mutateAsync({ currentPassword, newPassword });
      await qc.invalidateQueries({ queryKey: qk.me });
      router.replace('/orders');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleSignOut() {
    await getAuthClient().signOut();
    disconnectSocket();
    qc.removeQueries({ queryKey: qk.me });
    router.replace('/login');
  }

  if (me.isPending) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0B1320] text-sm text-slate-300">
        Carregando sessão...
      </main>
    );
  }

  if (!me.data) return null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0B1320] px-4 py-12 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#23334D] bg-[#111C2E] p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <TronoLogo variant="dark" showSubtitle />
          <span className="mt-4 inline-flex items-center rounded-full border border-[#C5A059]/45 bg-[#0B1320] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#C5A059]">
            {me.data.user.mustChangePassword ? 'Primeiro Acesso · Troca Obrigatória' : 'Segurança da Conta'}
          </span>
          <h1 className="mt-4 text-xl font-extrabold text-white">Defina sua Nova Senha</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Olá, <strong className="text-white">{me.data.user.name}</strong> ({me.data.user.email}). Para
            liberar o painel do estabelecimento, substitua sua senha temporária por uma senha pessoal.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="current-password" className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Senha atual / temporária
            </label>
            <input
              id="current-password"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#23334D] bg-[#0B1320] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#C5A059]"
            />
          </div>

          <div>
            <label htmlFor="new-password" className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Nova senha (mín. 8 caracteres)
            </label>
            <input
              id="new-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#23334D] bg-[#0B1320] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#C5A059]"
            />
          </div>

          <div>
            <label htmlFor="confirm-password" className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Confirmar nova senha
            </label>
            <input
              id="confirm-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#23334D] bg-[#0B1320] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#C5A059]"
            />
          </div>

          <button
            type="submit"
            disabled={changePassword.isPending}
            className="mt-2 inline-flex w-full items-center justify-center rounded-lg bg-[#C5A059] px-4 py-3 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47] disabled:opacity-60"
          >
            {changePassword.isPending ? 'Atualizando senha...' : 'Salvar nova senha e continuar'}
          </button>
        </form>

        <div className="mt-5 border-t border-[#23334D] pt-4 text-center">
          <button
            type="button"
            onClick={handleSignOut}
            className="text-xs font-semibold text-slate-400 hover:text-[#C5A059]"
          >
            Sair desta conta
          </button>
        </div>
      </div>
    </main>
  );
}