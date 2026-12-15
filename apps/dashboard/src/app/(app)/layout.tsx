'use client';

import { ROLE_LABELS, type Permission } from '@trono/shared';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, errorMessage } from '@/lib/api';
import { getAuthClient } from '@/lib/auth-client';
import { useAdminMe } from '@/lib/admin-queries';
import { disconnectSocket } from '@/lib/socket';
import { ACTIVE_TENANT_STORAGE_KEY, TenantContext, buildTenantContext, useTenant } from '@/lib/tenant-context';
import { useRealtime } from '@/lib/use-realtime';

const NAV: { href: string; label: string; permission: Permission }[] = [
  { href: '/orders', label: 'Pedidos', permission: 'orders:read' },
  { href: '/menu', label: 'Cardápio', permission: 'menu:read' },
  { href: '/team', label: 'Equipe', permission: 'members:read' },
];

/** Área autenticada: exige sessão + ao menos um tenant e provê o tenant ativo. */
export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const me = useAdminMe();
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    setActiveId(localStorage.getItem(ACTIVE_TENANT_STORAGE_KEY));
  }, []);

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) router.replace('/login');
    else if (me.data && me.data.tenants.length === 0) router.replace('/onboarding');
  }, [me.error, me.data, router]);

  const switchTenant = useCallback((id: string) => {
    localStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, id);
    setActiveId(id);
  }, []);

  const ctx = useMemo(
    () => (me.data ? buildTenantContext(me.data.tenants, activeId, switchTenant) : null),
    [me.data, activeId, switchTenant],
  );

  if (me.isPending) return <p className="p-6 text-sm text-gray-600">Carregando...</p>;
  if (me.error && !(me.error instanceof ApiError && me.error.status === 401)) {
    return <p className="p-6 text-sm text-red-700">Erro ao carregar sessão: {errorMessage(me.error)}</p>;
  }
  if (!me.data || !ctx) return null;

  return (
    <TenantContext.Provider value={ctx}>
      <Shell userName={me.data.user.name}>{children}</Shell>
    </TenantContext.Provider>
  );
}

function Shell({ userName, children }: { userName: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const tenantCtx = useTenant();
  const realtime = useRealtime(tenantCtx.tenant.id);

  async function signOut() {
    await getAuthClient().signOut();
    disconnectSocket();
    qc.clear();
    router.replace('/login');
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
          <span className="font-bold">TRONO</span>
          <select
            className="input w-auto"
            value={tenantCtx.tenant.id}
            onChange={(e) => tenantCtx.switchTenant(e.target.value)}
          >
            {tenantCtx.tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <nav className="flex gap-1">
            {NAV.filter((n) => tenantCtx.can(n.permission)).map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`rounded px-3 py-1.5 text-sm ${pathname.startsWith(n.href) ? 'bg-gray-900 text-white' : 'hover:bg-gray-100'}`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span title="Conexão em tempo real">
              {realtime === 'connected' ? '🟢' : realtime === 'connecting' ? '🟡' : '🔴'} tempo real
            </span>
            <span className="text-gray-600">
              {userName} · {ROLE_LABELS[tenantCtx.tenant.role]}
            </span>
            <button className="btn" onClick={signOut}>
              Sair
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        {tenantCtx.tenant.status !== 'ACTIVE' ? (
          <div className="card border-red-300 bg-red-50 text-sm text-red-800">
            <strong>Estabelecimento {tenantCtx.tenant.status === 'BLOCKED' ? 'bloqueado' : 'suspenso'}.</strong>{' '}
            {tenantCtx.tenant.statusReason ?? 'Entre em contato com o suporte da TRONO para regularizar o acesso.'}
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
