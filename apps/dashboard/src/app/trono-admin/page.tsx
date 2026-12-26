"use client";

import { canPlatform } from "@trono/shared";
import Link from "next/link";
import {
  LEAD_STATUS_LABELS,
  PLATFORM_ROLE_LABELS,
  formatDateTimeBR,
  formatMoneyBRL,
  useAdminMe,
  useAdminOverview,
} from "@/lib/admin-queries";
import { errorMessage } from "@/lib/api";

export default function TronoAdminOverviewPage() {
  const me = useAdminMe();
  const overview = useAdminOverview();
  const role = me.data?.user.platformRole ?? null;

  const canSeeTenants = canPlatform(role, "platform:tenants:read");
  const canSeeLeads = canPlatform(role, "platform:leads:read");
  const canSeeAudit = canPlatform(role, "platform:audit:read");
  const canSeeSite = canPlatform(role, "platform:site:read");

  if (overview.isPending) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200"
            />
          ))}
        </div>
      </div>
    );
  }

  if (overview.isError) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        <p className="font-semibold">
          Erro ao carregar visão geral: {errorMessage(overview.error)}
        </p>
        <button
          type="button"
          onClick={() => void overview.refetch()}
          className="mt-3 rounded-xl bg-[#0B1320] px-4 py-2 text-xs font-bold text-[#C5A059]"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const { counts, recentLeads, recentAuditLogs } = overview.data;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">
            Visão Geral Master
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Acompanhamento consolidado da plataforma TRONO (
            {role ? PLATFORM_ROLE_LABELS[role] : "Equipe"}).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canPlatform(role, "platform:tenants:manage") && (
            <Link
              href="/trono-admin/clients"
              className="rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47]"
            >
              Gerenciar Clientes-TRONO
            </Link>
          )}
          {canSeeSite && (
            <Link
              href="/trono-admin/cms"
              className="rounded-xl border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-semibold text-[#0B1320] transition hover:border-[#C5A059]"
            >
              Editar Site Institucional
            </Link>
          )}
        </div>
      </div>

      {/* KPIs */}
      {canSeeTenants ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#475467]">
              Clientes Ativos
            </p>
            <p className="mt-2 text-3xl font-extrabold text-[#0B1320] tabular-nums">
              {counts.activeTenants}
            </p>
            <p className="mt-1 text-xs text-emerald-700">
              Operando normalmente
            </p>
          </div>

          <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#475467]">
              Suspensos / Bloqueados
            </p>
            <p className="mt-2 text-3xl font-extrabold text-red-600 tabular-nums">
              {counts.blockedOrSuspendedTenants}
            </p>
            <p className="mt-1 text-xs text-[#475467]">
              Contas com acesso travado
            </p>
          </div>

          <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#475467]">
              Telas Ativas
            </p>
            <p className="mt-2 text-3xl font-extrabold text-[#0B1320] tabular-nums">
              {counts.activeConsumerScreens + counts.activeKdsScreens}
            </p>
            <p className="mt-1 text-xs text-[#475467] tabular-nums">
              {counts.activeConsumerScreens} Totem · {counts.activeKdsScreens}{" "}
              KDS
            </p>
          </div>

          <div className="rounded-2xl border border-[#C5A059]/40 bg-[#0B1320] p-5 text-white shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#C5A059]">
              MRR Estimado
            </p>
            <p className="mt-2 text-2xl font-extrabold text-white tabular-nums">
              {formatMoneyBRL(counts.estimatedMrrCents)}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Baseado em clientes ativos
            </p>
          </div>

          <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#475467]">
              Novos Leads
            </p>
            <p className="mt-2 text-3xl font-extrabold text-[#B08D47] tabular-nums">
              {counts.newLeadsCount}
            </p>
            <Link
              href="/trono-admin/leads"
              className="mt-1 inline-block text-xs font-semibold text-[#0B1320] hover:underline"
            >
              Abrir fila comercial →
            </Link>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0B1320]">
            Acesso de Conteúdo Institucional
          </h2>
          <p className="mt-1 text-sm text-[#475467]">
            Seu perfil ({role ? PLATFORM_ROLE_LABELS[role] : "Conteúdo"}) tem
            permissão para manter os textos e informações comerciais exibidas no
            site público da TRONO.
          </p>
          <Link
            href="/trono-admin/cms"
            className="mt-4 inline-flex rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-bold text-[#0B1320] hover:bg-[#B08D47]"
          >
            Abrir Editor CMS
          </Link>
        </div>
      )}

      {/* LISTAS RECENTES */}
      <div className="grid gap-6 lg:grid-cols-2">
        {canSeeLeads && (
          <section className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h2 className="text-base font-bold text-[#0B1320]">
                Últimos Leads do Site
              </h2>
              <Link
                href="/trono-admin/leads"
                className="text-xs font-semibold text-[#B08D47] hover:underline"
              >
                Ver todos
              </Link>
            </div>

            {recentLeads.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#475467]">
                Nenhum lead recebido ainda.
              </p>
            ) : (
              <ul className="divide-y divide-[#E4E7EC]">
                {recentLeads.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0B1320]">
                        {item.businessName}
                      </p>
                      <p className="truncate text-xs text-[#475467]">
                        {item.name} · {item.phone}
                        {item.interestedPlanName
                          ? ` · Plano ${item.interestedPlanName}`
                          : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.status === "NEW"
                            ? "bg-amber-100 text-amber-800"
                            : item.status === "CONVERTED"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {LEAD_STATUS_LABELS[item.status]}
                      </span>
                      <p className="mt-1 text-[11px] text-[#475467] tabular-nums">
                        {formatDateTimeBR(item.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {canSeeAudit && (
          <section className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3">
              <h2 className="text-base font-bold text-[#0B1320]">
                Atividade Recente (Auditoria)
              </h2>
              <Link
                href="/trono-admin/audit"
                className="text-xs font-semibold text-[#B08D47] hover:underline"
              >
                Ver trilha completa
              </Link>
            </div>

            {recentAuditLogs.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#475467]">
                Nenhuma ação registrada ainda.
              </p>
            ) : (
              <ul className="divide-y divide-[#E4E7EC]">
                {recentAuditLogs.map((log) => (
                  <li
                    key={log.id}
                    className="flex items-center justify-between gap-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-bold text-[#0B1320]">
                        {log.action}
                      </p>
                      <p className="truncate text-xs text-[#475467]">
                        {log.actorName ?? "Sistema"}
                        {log.targetTenantName
                          ? ` → ${log.targetTenantName}`
                          : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#475467] tabular-nums">
                      {formatDateTimeBR(log.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
