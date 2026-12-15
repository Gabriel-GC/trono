import Link from 'next/link';

export default function SignupPage() {
  return (
    <main className="mx-auto mt-24 max-w-md px-4">
      <h1 className="mb-4 text-2xl font-bold">TRONO — Provisionamento de Conta</h1>
      <div className="card space-y-4 text-sm text-gray-700">
        <p>
          O auto-cadastro público está desativado. Novas contas de estabelecimentos são ativadas diretamente pela
          equipe comercial da <strong>TRONO</strong>.
        </p>
        <Link href="/login" className="btn-primary w-full">
          Voltar para o login
        </Link>
      </div>
    </main>
  );
}
