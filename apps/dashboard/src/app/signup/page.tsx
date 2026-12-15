import Link from 'next/link';
import { TronoLogo } from '../../components/brand/trono-logo';

export default function SignupPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0B1320] px-4 py-12 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#23334D] bg-[#111C2E] p-8 shadow-xl">
        <div className="mb-6 flex justify-center">
          <TronoLogo variant="dark" showSubtitle />
        </div>

        <h1 className="text-center text-xl font-bold text-white">Provisionamento de Conta</h1>
        <p className="mt-3 text-center text-sm leading-relaxed text-slate-300">
          O auto-cadastro público está desativado. Novas contas de estabelecimentos são ativadas
          diretamente pela equipe comercial da <strong className="text-[#C5A059]">TRONO</strong> conforme
          o plano contratado.
        </p>

        <div className="mt-6 flex flex-col gap-3">
          <Link
            href="/#contato"
            className="inline-flex w-full items-center justify-center rounded-lg bg-[#C5A059] px-4 py-2.5 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47]"
          >
            Solicitar demonstração
          </Link>
          <Link
            href="/login"
            className="inline-flex w-full items-center justify-center rounded-lg border border-[#23334D] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-[#C5A059] hover:text-[#C5A059]"
          >
            Já tenho acesso — Voltar para o login
          </Link>
        </div>
      </div>
    </main>
  );
}