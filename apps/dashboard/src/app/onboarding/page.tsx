'use client';

import Link from 'next/link';
import { authClientSignOutAndRedirect } from './signout-button';

export default function OnboardingPage() {
  return (
    <main className="mx-auto mt-24 max-w-md px-4">
      <h1 className="mb-4 text-2xl font-bold">Nenhum estabelecimento vinculado</h1>
      <div className="card space-y-4 text-sm text-gray-700">
        <p>
          Sua conta ainda não está vinculada a um estabelecimento ativo. Solicite à equipe da <strong>TRONO</strong> ou
          ao proprietário da loja a liberação do seu acesso.
        </p>
        <div className="flex gap-2">
          <Link href="/orders" className="btn-primary">
            Tentar novamente
          </Link>
          <button type="button" className="btn" onClick={() => void authClientSignOutAndRedirect()}>
            Sair da conta
          </button>
        </div>
      </div>
    </main>
  );
}
