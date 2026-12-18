"use client";

import { ROLE_LABELS } from "@trono/shared";
import { useState } from "react";
import { errorMessage } from "@/lib/api";
import { getApiUrl } from "@/lib/env";
import { useFinanceSummary } from "@/lib/queries";
import { useTenant } from "@/lib/tenant-context";

type PeriodPreset = "today" | "7d" | "30d" | "month" | "custom";

function toLocalYmd(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getPresetRange(preset: Exclude<PeriodPreset, "custom">): {
  from: string;
  to: string;
} {
  const now = new Date();
  const today = toLocalYmd(now);

  if (preset === "today") return { from: today, to: today };

  if (preset === "7d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: toLocalYmd(start), to: today };
  }

  if (preset === "30d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 29);
    return { from: toLocalYmd(start), to: today };
  }

  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  return { from: toLocalYmd(firstOfMonth), to: today };
}

function formatMoneyBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

export default function FinancePage() {
  const { tenant, can } = useTenant();
  const canRead = can("finance:read");

  const initialRange = getPresetRange("7d");
  const [preset, setPreset] = useState<PeriodPreset>("7d");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const invalidRange = Boolean(from && to && from > to);
  const financeQuery = useFinanceSummary(from, to, canRead && !invalidRange);

  if (!canRead) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil ({ROLE_LABELS[tenant.role]}) não possui permissão para
        visualizar os relatórios financeiros.
      </div>
    );
  }

  function applyPreset(next: Exclude<PeriodPreset, "custom">) {
    const range = getPresetRange(next);
    setPreset(next);
    setFrom(range.from);
    setTo(range.to);
    setExportError(null);
  }

  async function handleExportCsv() {
    if (invalidRange) return;
    setExportError(null);
    setExporting(true);
    try {
      const url = `${getApiUrl()}/finance/export.csv?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
      const response = await fetch(url, {
        method: "GET",
        credentials: "include",
        headers: { "x-tenant-id": tenant.id },
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const msg =
          body &&
          typeof body === "object" &&
          "message" in body &&
          typeof body.message === "string"
            ? body.message
            : `Falha ao exportar CSV (HTTP ${response.status})`;
        throw new Error(msg);
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `trono-financeiro-${from}-a-${to}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  const data = financeQuery.data;
  const maxSeriesCents = Math.max(
    1,
    ...(data?.revenueSeries.map((p) => p.revenueCents) ?? [1]),
  );
  const maxCategoryCents = Math.max(
    1,
    ...(data?.revenueByCategory.map((c) => c.revenueCents) ?? [1]),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">
            Dashboard Financeiro
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Faturamento bruto, ticket médio, cancelamentos e ranking de vendas
            reais de {tenant.name}.
          </p>
        </div>

        <button
          type="button"
          disabled={exporting || invalidRange || financeQuery.isPending}
          onClick={handleExportCsv}
          className="rounded-xl bg-[#C5A059] px-4 py-2.5 text-sm font-extrabold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {exporting ? "Gerando CSV..." : "Exportar Relatório CSV"}
        </button>
      </div>

      {/* Filtros de período */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[#E4E7EC] bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {[
            { key: "today", label: "Hoje" },
            { key: "7d", label: "Últimos 7 dias" },
            { key: "30d", label: "Últimos 30 dias" },
            { key: "month", label: "Este Mês" },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() =>
                applyPreset(item.key as Exclude<PeriodPreset, "custom">)
              }
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                preset === item.key
                  ? "bg-[#0B1320] text-[#C5A059]"
                  : "border border-[#D0D5DD] bg-white text-[#475467] hover:border-[#C5A059]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 font-semibold text-[#475467]">
            De:
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setPreset("custom");
                setFrom(e.target.value);
              }}
              className="rounded-xl border border-[#D0D5DD] px-2.5 py-1.5 font-normal text-[#0B1320] outline-none focus:border-[#C5A059]"
            />
          </label>
          <label className="flex items-center gap-1.5 font-semibold text-[#475467]">
            Até:
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setPreset("custom");
                setTo(e.target.value);
              }}
              className="rounded-xl border border-[#D0D5DD] px-2.5 py-1.5 font-normal text-[#0B1320] outline-none focus:border-[#C5A059]"
            />
          </label>
        </div>
      </div>

      {invalidRange && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          A data inicial não pode ser maior que a data final.
        </div>
      )}

      {exportError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {exportError}
        </div>
      )}

      {financeQuery.isPending ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200"
              />
            ))}
          </div>
          <div className="h-72 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
        </div>
      ) : financeQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          <p className="font-semibold">
            Erro ao carregar resumo financeiro:{" "}
            {errorMessage(financeQuery.error)}
          </p>
          <button
            type="button"
            onClick={() => void financeQuery.refetch()}
            className="mt-3 rounded-lg bg-[#0B1320] px-4 py-2 text-xs font-bold text-[#C5A059]"
          >
            Tentar novamente
          </button>
        </div>
      ) : data ? (
        <>
          {/* 4 KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#C5A059]/40 bg-[#0B1320] p-5 text-white shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-[#C5A059]">
                Faturamento Bruto
              </p>
              <p className="mt-2 text-2xl font-extrabold text-white tabular-nums">
                {formatMoneyBRL(data.grossRevenueCents)}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Exclui pedidos cancelados
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                Pedidos Válidos
              </p>
              <p className="mt-2 text-3xl font-extrabold text-[#0B1320] tabular-nums">
                {data.validOrdersCount}
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                No período selecionado
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                Ticket Médio
              </p>
              <p className="mt-2 text-2xl font-extrabold text-[#0B1320] tabular-nums">
                {formatMoneyBRL(data.averageTicketCents)}
              </p>
              <p className="mt-1 text-xs text-[#475467]">
                Média por pedido válido
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                Cancelamentos
              </p>
              <p className="mt-2 text-3xl font-extrabold text-red-600 tabular-nums">
                {data.canceledOrdersCount}
              </p>
              <p className="mt-1 text-xs text-[#475467] tabular-nums">
                Valor estornado: {formatMoneyBRL(data.canceledRevenueCents)}
              </p>
            </div>
          </div>

          {/* Gráfico de Faturamento (Hora ou Dia) */}
          <section className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7EC] pb-3">
              <div>
                <h2 className="text-base font-extrabold text-[#0B1320]">
                  Faturamento por{" "}
                  {data.granularity === "hour" ? "Hora do Dia" : "Dia"}
                </h2>
                <p className="text-xs text-[#475467]">
                  Passe o mouse ou toque em cada barra para ver o faturamento e
                  a quantidade de pedidos.
                </p>
              </div>
              <span className="rounded-md bg-[#F6F7F9] px-2.5 py-1 text-xs font-semibold text-[#475467] tabular-nums">
                {data.from} → {data.to}
              </span>
            </div>

            {data.grossRevenueCents === 0 ? (
              <p className="py-12 text-center text-sm text-[#475467]">
                Nenhum pedido válido registrado neste período.
              </p>
            ) : (
              <div className="mt-6 overflow-x-auto pb-2">
                <div
                  className="flex h-60 items-end gap-2"
                  style={{
                    minWidth: `${Math.max(480, data.revenueSeries.length * 40)}px`,
                  }}
                >
                  {data.revenueSeries.map((point) => {
                    const heightPct =
                      point.revenueCents > 0
                        ? Math.max(
                            8,
                            Math.round(
                              (point.revenueCents / maxSeriesCents) * 100,
                            ),
                          )
                        : 2;

                    return (
                      <div
                        key={point.key}
                        title={`${point.label}: ${formatMoneyBRL(point.revenueCents)} (${point.ordersCount} pedido${point.ordersCount === 1 ? "" : "s"})`}
                        className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                      >
                        <span className="text-[10px] font-bold text-[#0B1320] opacity-75 transition group-hover:opacity-100 tabular-nums">
                          {point.revenueCents > 0
                            ? formatMoneyBRL(point.revenueCents)
                            : ""}
                        </span>
                        <div className="flex w-full flex-1 items-end">
                          <div
                            className={`w-full rounded-t-md transition-all ${
                              point.revenueCents > 0
                                ? "bg-[#C5A059] group-hover:bg-[#0B1320]"
                                : "bg-slate-100"
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-medium text-[#475467] tabular-nums">
                          {point.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Categorias + Top 10 Produtos */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
              <h2 className="border-b border-[#E4E7EC] pb-3 text-base font-extrabold text-[#0B1320]">
                Faturamento por Categoria
              </h2>

              {data.revenueByCategory.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#475467]">
                  Sem vendas por categoria no período.
                </p>
              ) : (
                <div className="mt-4 space-y-4">
                  {data.revenueByCategory.map((cat) => {
                    const widthPct = Math.max(
                      4,
                      Math.round((cat.revenueCents / maxCategoryCents) * 100),
                    );
                    const sharePct =
                      data.grossRevenueCents > 0
                        ? (
                            (cat.revenueCents / data.grossRevenueCents) *
                            100
                          ).toFixed(1)
                        : "0.0";

                    return (
                      <div key={cat.categoryName}>
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-bold text-[#0B1320]">
                            {cat.categoryName}
                          </span>
                          <span className="text-[#475467] tabular-nums">
                            <strong className="text-[#0B1320]">
                              {formatMoneyBRL(cat.revenueCents)}
                            </strong>{" "}
                            · {cat.itemsSold} un. ({sharePct}%)
                          </span>
                        </div>
                        <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-[#0B1320]"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
              <h2 className="border-b border-[#E4E7EC] pb-3 text-base font-extrabold text-[#0B1320]">
                Top 10 Produtos Mais Vendidos
              </h2>

              {data.topProducts.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#475467]">
                  Sem produtos vendidos no período.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="min-w-full divide-y divide-[#E4E7EC] text-left text-xs">
                    <thead className="text-[11px] font-bold uppercase tracking-wider text-[#475467]">
                      <tr>
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 pr-3">Produto</th>
                        <th className="py-2 pr-3 text-right">Qtd.</th>
                        <th className="py-2 pr-3 text-right">Receita</th>
                        <th className="py-2 text-right">Part.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E7EC]">
                      {data.topProducts.map((prod, idx) => (
                        <tr
                          key={prod.productName}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="py-2.5 pr-2 font-mono font-bold text-[#B08D47] tabular-nums">
                            {String(idx + 1).padStart(2, "0")}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-[#0B1320]">
                            {prod.productName}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-[#475467] tabular-nums">
                            {prod.quantitySold}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-bold text-[#0B1320] tabular-nums">
                            {formatMoneyBRL(prod.revenueCents)}
                          </td>
                          <td className="py-2.5 text-right text-[#475467] tabular-nums">
                            {prod.sharePercent.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
