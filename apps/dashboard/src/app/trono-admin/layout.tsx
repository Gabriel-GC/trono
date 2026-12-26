'use client';

import { useQueryClient } from '@tanstack/react-query';
import { canPlatform, type PlatformPermission } from '@trono/shared';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { TronoLogo } from '@/components/brand/trono-logo';
import { PLATFORM_ROLE_LABELS, useAdminMe, useAdminOverview } from '@/lib/admin-queries';
import { ApiError, errorMessage } from '@/lib/api';
import { getAdminAuthClient } from '@/lib/auth-client';

interface AdminNavItem {
  href: string;
  label: string;
  permission?: PlatformPermission;
  exact?: boolean;
  showLeadsBadge?: boolean;
}

const ADMIN_NAV: AdminNavItem[] = [
  { href: '/trono-admin', label: 'Visão Geral', exact: true },
  { href: '/trono-admin/clients', label: 'Clientes-TRONO', permission: 'platform:tenants:read' },
  {
    href: '/trono-admin/leads',
    label: 'Leads do Site',
    permission: 'platform:leads:read',
    showLeadsBadge: true,
  },
  { href: '/trono-admin/plans', label: 'Planos e Preços', permission: 'platform:plans:read' },
  { href: '/trono-admin/cms', label: 'Site Institucional (CMS)', permission: 'platform:site:read' },
  { href: '/trono-admin/team', label: 'Equipe TRONO', permission: 'platform:users:read' },
  { href: '/trono-admin/audit', label: 'Auditoria', permission: 'platform:audit:read' },
];

export default function TronoAdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (pathname === '/trono-admin/login') {
    return <>{children}</>;
  }

  return <ProtectedAdminShell>{children}</ProtectedAdminShell>;
}

function ProtectedAdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useAdminMe();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isPlatformUser = Boolean(
    me.data && me.data.user.scope === 'PLATFORM' && me.data.user.platformRole,
  );
  const overview = useAdminOverview(isPlatformUser);

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) {
      router.replace('/trono-admin/login');
    }
  }, [me.error, router]);

  async function handleSignOut() {
    await getAdminAuthClient().signOut();
    qc.removeQueries({ queryKey: ['admin'] });
    router.replace('/trono-admin/login');
  }

  if (me.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1320] text-sm text-slate-300">
        Verificando sessão corporativa...
      </div>
    );
  }

  if (me.error instanceof ApiError && me.error.status === 401) {
    return null;
  }

  if (me.error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1320] p-6 text-sm text-red-300">
        Erro ao carregar sessão: {errorMessage(me.error)}
      </div>
    );
  }

  if (!me.data || me.data.user.scope !== 'PLATFORM' || !me.data.user.platformRole) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0B1320] p-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#111C2E] p-8 text-center">
          <h1 className="text-xl font-bold text-white">Acesso Negado</h1>
          <p className="mt-3 text-sm text-slate-300">
            Esta área é exclusiva para administradores internos da plataforma TRONO. Sua conta pertence ao
            painel de estabelecimento.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <Link
              href="/orders"
              className="inline-flex justify-center rounded-xl bg-[#C5A059] px-4 py-2.5 text-sm font-bold text-[#0B1320] hover:bg-[#B08D47]"
            >
              Ir para o Painel do Estabelecimento
            </Link>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex justify-center rounded-xl border border-[#23334D] px-4 py-2.5 text-sm font-semibold text-slate-300 hover:border-[#C5A059]"
            >
              Sair desta conta
            </button>
          </div>
        </div>
      </main>
    );
  }

  const role = me.data.user.platformRole;
  const visibleNav = ADMIN_NAV.filter((item) => !item.permission || canPlatform(role, item.permission));
  const newLeadsCount = overview.data?.counts.newLeadsCount ?? 0;

  return (
    <div className="flex min-h-screen bg-[#F6F7F9] text-[#0B1320]">
      {/* SIDEBAR DESKTOP */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#C5A059]/25 bg-[#0B1320] text-white lg:flex">
        <div className="border-b border-[#23334D] px-5 py-5">
          <TronoLogo variant="dark" />
          <span className="mt-3 inline-flex items-center gap-1.5 rounded bg-[#C5A059]/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#C5A059] ring-1 ring-[#C5A059]/40">
            TRONO MASTER
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {visibleNav.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'border-l-2 border-[#C5A059] bg-[#18263D] text-[#C5A059]'
                    : 'text-slate-300 hover:bg-[#111C2E] hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {item.showLeadsBadge && newLeadsCount > 0 && (
                  <span className="rounded-full bg-[#C5A059] px-2 py-0.5 text-[11px] font-bold text-[#0B1320] tabular-nums">
                    {newLeadsCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#23334D] p-4">
          <div className="rounded-xl bg-[#111C2E] p-3">
            <p className="truncate text-sm font-semibold text-white">{me.data.user.name}</p>
            <p className="truncate text-xs text-slate-400">{me.data.user.email}</p>
            <span className="mt-2 inline-block rounded bg-[#C5A059]/15 px-2 py-0.5 text-[11px] font-semibold text-[#C5A059]">
              {PLATFORM_ROLE_LABELS[role]}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="mt-3 w-full rounded-xl border border-[#23334D] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-[#C5A059] hover:text-[#C5A059]"
          >
            Sair do Master
          </button>
        </div>
      </aside>

      {/* DRAWER MOBILE */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-72 flex-col bg-[#0B1320] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#23334D] px-5 py-4">
              <div>
                <TronoLogo variant="dark" />
                <span className="mt-2 inline-block rounded bg-[#C5A059]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#C5A059]">
                  TRONO MASTER
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg border border-[#23334D] px-2.5 py-1 text-xs text-slate-300"
              >
                Fechar
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4">
              {visibleNav.map((item) => {
                const active = item.exact
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      active ? 'bg-[#18263D] text-[#C5A059]' : 'text-slate-300 hover:bg-[#111C2E]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.showLeadsBadge && newLeadsCount > 0 && (
                      <span className="rounded-full bg-[#C5A059] px-2 py-0.5 text-[11px] font-bold text-[#0B1320] tabular-nums">
                        {newLeadsCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-[#23334D] p-4">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full rounded-xl border border-[#23334D] px-3 py-2 text-xs font-semibold text-slate-300"
              >
                Sair do Master
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* CONTEÚDO PRINCIPAL */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E4E7EC] bg-white px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-[#D0D5DD] px-2.5 py-1.5 text-xs font-semibold text-[#0B1320] lg:hidden"
            >
              Menu
            </button>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#475467]">
              Plataforma TRONO · Backoffice Master
            </span>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1320] transition hover:border-[#C5A059] hover:text-[#B08D47]"
            >
              Ver Site Público ↗
            </a>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}