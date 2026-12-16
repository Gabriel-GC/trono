"use client";

import {
  ORDER_STATUS_LABELS,
  type OrderDTO,
  type OrderStatus,
} from "@trono/shared";

interface TotemOrderTrackerProps {
  order: OrderDTO;
  tenantName: string;
  terminalLabel: string;
  onStartNewOrder: () => void;
}

const PROGRESS_STEPS: {
  status: Exclude<OrderStatus, "CANCELED">;
  title: string;
  subtitle: string;
}[] = [
  {
    status: "PENDING",
    title: "Pedido Recebido",
    subtitle: "Na fila da cozinha",
  },
  {
    status: "PREPARING",
    title: "Em Preparo",
    subtitle: "Sendo preparado agora",
  },
  {
    status: "READY",
    title: "Pedido Pronto",
    subtitle: "Pronto para retirada/entrega",
  },
  { status: "DELIVERED", title: "Entregue", subtitle: "Bom apetite!" },
];

function formatMoneyBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

function getStepIndex(status: OrderStatus): number {
  switch (status) {
    case "PENDING":
      return 0;
    case "PREPARING":
      return 1;
    case "READY":
      return 2;
    case "DELIVERED":
      return 3;
    case "CANCELED":
      return -1;
  }
}

export function TotemOrderTracker({
  order,
  tenantName,
  terminalLabel,
  onStartNewOrder,
}: TotemOrderTrackerProps) {
  const isCanceled = order.status === "CANCELED";
  const isReady = order.status === "READY";
  const currentIndex = getStepIndex(order.status);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-8 sm:px-6">
      <div className="overflow-hidden rounded-3xl border border-[#C5A059]/40 bg-[#111C2E] text-white shadow-2xl">
        {/* Topo de destaque com senha/número do pedido */}
        <div
          className={`px-6 py-8 text-center sm:px-10 ${
            isCanceled
              ? "border-b border-red-500/30 bg-red-950/50"
              : isReady
                ? "border-b border-emerald-500/30 bg-emerald-950/40"
                : "border-b border-[#23334D] bg-[#0B1320]"
          }`}
        >
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
            {tenantName} · {terminalLabel}
          </p>

          <span
            className={`mt-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider ${
              isCanceled
                ? "bg-red-500/20 text-red-200 ring-1 ring-red-400/40"
                : isReady
                  ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
                  : "bg-[#C5A059]/20 text-[#C5A059] ring-1 ring-[#C5A059]/40"
            }`}
          >
            {ORDER_STATUS_LABELS[order.status]}
          </span>

          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-slate-300">
            Número do seu pedido
          </p>
          <p className="mt-1 font-mono text-6xl font-black tracking-tight text-[#C5A059] tabular-nums sm:text-7xl">
            #{String(order.number).padStart(4, "0")}
          </p>

          {order.customerName && (
            <p className="mt-3 text-sm font-semibold text-slate-200">
              Identificação:{" "}
              <span className="text-white">{order.customerName}</span>
            </p>
          )}
        </div>

        {/* Linha do tempo em tempo real */}
        <div className="p-6 sm:p-8">
          {isCanceled ? (
            <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-5 text-center">
              <h2 className="text-lg font-extrabold text-red-200">
                Este pedido foi cancelado
              </h2>
              <p className="mt-1 text-sm text-red-100/80">
                Caso tenha dúvidas, procure um atendente no balcão ou inicie um
                novo pedido abaixo.
              </p>
            </div>
          ) : (
            <ol className="grid gap-3 sm:grid-cols-4">
              {PROGRESS_STEPS.map((step, index) => {
                const done = index < currentIndex;
                const active = index === currentIndex;
                return (
                  <li
                    key={step.status}
                    className={`rounded-2xl border p-4 transition ${
                      active
                        ? "border-[#C5A059] bg-[#0B1320] shadow-lg"
                        : done
                          ? "border-emerald-500/40 bg-emerald-500/10"
                          : "border-[#23334D] bg-[#0B1320]/40 opacity-55"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black tabular-nums ${
                          active
                            ? "bg-[#C5A059] text-[#0B1320]"
                            : done
                              ? "bg-emerald-500 text-[#0B1320]"
                              : "bg-[#23334D] text-slate-300"
                        }`}
                      >
                        {done ? "✓" : index + 1}
                      </span>
                      <p className="text-xs font-extrabold text-white">
                        {step.title}
                      </p>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-300">
                      {step.subtitle}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Resumo dos itens confirmados no servidor */}
          <div className="mt-6 rounded-2xl border border-[#23334D] bg-[#0B1320] p-5">
            <div className="flex items-center justify-between border-b border-[#23334D] pb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Resumo do Pedido
              </h3>
              <span className="text-base font-extrabold text-[#C5A059] tabular-nums">
                {formatMoneyBRL(order.totalCents)}
              </span>
            </div>

            <ul className="mt-3 divide-y divide-[#23334D] text-sm">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-4 py-2.5"
                >
                  <div>
                    <p className="font-semibold text-white">
                      <span className="mr-1.5 font-mono text-[#C5A059] tabular-nums">
                        {item.quantity}x
                      </span>
                      {item.productName}
                    </p>
                    {item.notes && (
                      <p className="mt-0.5 text-xs text-amber-300">
                        Obs.: {item.notes}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-semibold text-slate-200 tabular-nums">
                    {formatMoneyBRL(item.unitPriceCents * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            {order.notes && (
              <p className="mt-3 rounded-lg bg-[#111C2E] px-3 py-2 text-xs text-slate-300">
                <strong className="text-slate-100">Observação geral:</strong>{" "}
                {order.notes}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onStartNewOrder}
            className="mt-6 flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-[#C5A059] px-6 py-4 text-base font-extrabold text-[#0B1320] shadow-lg transition active:scale-[0.99] hover:bg-[#B08D47]"
          >
            Fazer Novo Pedido
          </button>
        </div>
      </div>
    </div>
  );
}
