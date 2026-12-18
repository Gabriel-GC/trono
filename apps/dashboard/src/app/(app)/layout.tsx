"use client";

import { ROLE_LABELS, type Permission, type TenantStatus } from "@trono/shared";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { TronoLogo } from "@/components/brand/trono-logo";
import { ApiError, errorMessage } from "@/lib/api";
import { getAuthClient } from "@/lib/auth-client";
import { qk, useMe } from "@/lib/queries";
import { disconnectSocket } from "@/lib/socket";
import {
  ACTIVE_TENANT_STORAGE_KEY,
  TenantContext,
  buildTenantContext,
  useTenant,
} from "@/lib/tenant-context";
import { useRealtime, type TenantStatusEventPayload } from "@/lib/use-realtime";

const NAV: { href: string; label: string; permission: Permission }[] = [
  { href: "/orders", label: "Pedidos", permission: "orders:read" },
  { href: "/menu", label: "Cardápio", permission: "menu:read" },
  { href: "/finance", label: "Financeiro", permission: "finance:read" },
  { href: "/screens", label: "Telas", permission: "terminals:read" },
  { href: "/team", label: "Equipe", permission: "members:read" },
];

interface LiveLockState {
  tenantId: string;
  status: TenantStatus;
  reason: string | null;
}

/** Área autenticada do Cliente-TRONO: exige sessão `TENANT`, troca de senha concluída e estabelecimento ativo. */
export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [liveLock, setLiveLock] = useState<LiveLockState | null>(null);

  useEffect(() => {
    setActiveId(localStorage.getItem(ACTIVE_TENANT_STORAGE_KEY));
  }, []);

  useEffect(() => {
    if (liveLock) return;
    if (me.error instanceof ApiError && me.error.status === 401)
      router.replace("/login");
    else if (me.data?.user.scope === "PLATFORM") router.replace("/trono-admin");
    else if (me.data?.user.mustChangePassword)
      router.replace("/change-password");
    else if (me.data && me.data.tenants.length === 0)
      router.replace("/onboarding");
  }, [me.error, me.data, liveLock, router]);

  const switchTenant = useCallback((id: string) => {
    localStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, id);
    setActiveId(id);
    setLiveLock(null);
  }, []);

  const handleLiveStatus = useCallback((payload: TenantStatusEventPayload) => {
    if (payload.status !== "ACTIVE") {
      setLiveLock(payload);
    } else {
      setLiveLock(null);
    }
  }, []);

  const ctx = useMemo(
    () =>
      me.data
        ? buildTenantContext(me.data.tenants, activeId, switchTenant)
        : null,
    [me.data, activeId, switchTenant],
  );

  async function exitAfterLock() {
    await getAuthClient()
      .signOut()
      .catch(() => {});
    disconnectSocket();
    qc.removeQueries({ queryKey: qk.me });
    setLiveLock(null);
    router.replace("/login");
  }

  if (liveLock && liveLock.status !== "ACTIVE") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0B1320] p-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#111C2E] p-8 text-center shadow-2xl">
          <div className="mb-5 flex justify-center">
            <TronoLogo variant="dark" />
          </div>
          <span className="inline-block rounded-full bg-red-500/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-300">
            Conta {liveLock.status === "BLOCKED" ? "Bloqueada" : "Suspensa"}
          </span>
          <h1 className="mt-4 text-xl font-extrabold text-white">
            Acesso operacional interrompido
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {liveLock.reason ??
              "Entre em contato com o suporte da TRONO para regularizar o acesso."}
          </p>
          <button
            type="button"
            onClick={() => void exitAfterLock()}
            className="mt-6 w-full rounded-xl bg-[#C5A059] px-4 py-2.5 text-sm font-extrabold text-[#0B1320] hover:bg-[#B08D47]"
          >
            Voltar para a tela de login
          </button>
        </div>
      </main>
    );
  }

  if (me.isPending) {
    return (
      <div className="min-h-screen bg-[#F6F7F9]">
        <div className="h-16 border-b border-[#23334D] bg-[#0B1320]" />
        <div className="mx-auto max-w-7xl space-y-4 px-4 py-6">
          <div className="h-10 w-56 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />
          <div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
        </div>
      </div>
    );
  }

  if (me.error && !(me.error instanceof ApiError && me.error.status === 401)) {
    return (
      <div className="m-6 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        Erro ao carregar sessão: {errorMessage(me.error)}
      </div>
    );
  }

  if (!me.data || !ctx || me.data.user.mustChangePassword) return null;

  return (
    <TenantContext.Provider value={ctx}>
      <Shell
        userName={me.data.user.name}
        onTenantStatusChanged={handleLiveStatus}
      >
        {children}
      </Shell>
    </TenantContext.Provider>
  );
}

function Shell({
  userName,
  onTenantStatusChanged,
  children,
}: {
  userName: string;
  onTenantStatusChanged: (payload: TenantStatusEventPayload) => void;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const tenantCtx = useTenant();
  const realtime = useRealtime(tenantCtx.tenant.id, onTenantStatusChanged);

  async function signOut() {
    await getAuthClient().signOut();
    disconnectSocket();
    qc.removeQueries({
      predicate: (query) => query.queryKey[0] !== "admin",
    });
    router.replace("/login");
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#0B1320]">
      <header className="sticky top-0 z-30 border-b border-[#23334D] bg-[#0B1320] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
          <Link href="/orders" className="shrink-0">
            <TronoLogo variant="dark" />
          </Link>

          <select
            aria-label="Selecionar estabelecimento"
            className="rounded-xl border border-[#23334D] bg-[#111C2E] px-3 py-1.5 text-sm font-medium text-white outline-none focus:border-[#C5A059]"
            value={tenantCtx.tenant.id}
            onChange={(e) => tenantCtx.switchTenant(e.target.value)}
          >
            {tenantCtx.tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <nav className="flex flex-wrap gap-1">
            {NAV.filter((n) => tenantCtx.can(n.permission)).map((n) => {
              const active =
                pathname === n.href || pathname.startsWith(`${n.href}/`);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`rounded-xl px-3 py-1.5 text-sm font-semibold transition ${
                    active
                      ? "bg-[#C5A059] text-[#0B1320]"
                      : "text-slate-300 hover:bg-[#18263D] hover:text-white"
                  }`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-3 text-xs">
            <span
              title="Conexão em tempo real"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#23334D] bg-[#111C2E] px-2.5 py-1 text-slate-200"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  realtime === "connected"
                    ? "bg-emerald-400"
                    : realtime === "connecting"
                      ? "bg-amber-400"
                      : "bg-red-400"
                }`}
              />
              {realtime === "connected"
                ? "Ao vivo"
                : realtime === "connecting"
                  ? "Conectando"
                  : "Offline"}
            </span>
            <span className="hidden text-slate-300 sm:inline">
              {userName} ·{" "}
              <strong className="text-[#C5A059]">
                {ROLE_LABELS[tenantCtx.tenant.role]}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded-xl border border-[#23334D] px-3 py-1.5 font-semibold text-slate-200 transition hover:border-[#C5A059] hover:text-[#C5A059]"
            >
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {tenantCtx.tenant.status !== "ACTIVE" ? (
          <div className="rounded-2xl border border-red-300 bg-red-50 p-6 text-sm text-red-800 shadow-sm">
            <strong className="block text-base">
              Estabelecimento{" "}
              {tenantCtx.tenant.status === "BLOCKED" ? "bloqueado" : "suspenso"}
              .
            </strong>
            <p className="mt-1">
              {tenantCtx.tenant.statusReason ??
                "Entre em contato com o suporte da TRONO para regularizar o acesso."}
            </p>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
