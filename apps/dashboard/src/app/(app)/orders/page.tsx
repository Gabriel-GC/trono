'use client';

import {
  ACTIVE_ORDER_STATUSES,
  ORDER_CHANNEL_LABELS,
  ORDER_STATUS_LABELS,
  formatCents,
  nextOrderStatus,
  type OrderDTO,
  type OrderStatus,
} from '@trono/shared';
import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@/lib/api';
import { useOrders, useUpdateOrderStatus } from '@/lib/queries';
import { useTenant } from '@/lib/tenant-context';
import { NewOrderForm } from './new-order-form';

const FINISHED: readonly OrderStatus[] = ['DELIVERED', 'CANCELED'];

function getElapsedMinutes(createdAtIso: string, nowMs: number): number {
  const createdMs = Date.parse(createdAtIso);
  if (Number.isNaN(createdMs)) return 0;
  return Math.max(0, Math.floor((nowMs - createdMs) / 60000));
}

export default function OrdersPage() {
  const { can } = useTenant();
  const active = useOrders(ACTIVE_ORDER_STATUSES, 200);
  const finished = useOrders(FINISHED, 25);

  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredActive = useMemo(() => {
    const list = active.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((o) => {
      const matchNumber = String(o.number).includes(q) || `#${o.number}`.includes(q);
      const matchCustomer = (o.customerName ?? '').toLowerCase().includes(q);
      const matchItem = o.items.some((i) => i.productName.toLowerCase().includes(q));
      return matchNumber || matchCustomer || matchItem;
    });
  }, [active.data, search]);

  const byStatus = (s: OrderStatus) =>
    filteredActive
      .filter((o) => o.status === s)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const counts = {
    PENDING: byStatus('PENDING').length,
    PREPARING: byStatus('PREPARING').length,
    READY: byStatus('READY').length,
  };

  const openTotalCents = filteredActive.reduce((sum, o) => sum + o.totalCents, 0);

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">
            Pedidos em Tempo Real
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Acompanhe o fluxo da fila, avance o preparo e gerencie pedidos do balcão, mesa e totem.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar #pedido, cliente ou item..."
            className="w-64 rounded-xl border border-[#D0D5DD] bg-white px-3.5 py-2 text-sm text-[#0B1320] outline-none focus:border-[#C5A059]"
          />
          {can('orders:create') && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className={`rounded-xl px-4 py-2 text-sm font-bold shadow-sm transition ${
                showForm
                  ? 'border border-[#D0D5DD] bg-white text-[#475467] hover:bg-slate-50'
                  : 'bg-[#C5A059] text-[#0B1320] hover:bg-[#B08D47]'
              }`}
            >
              {showForm ? 'Fechar Formulário' : '+ Novo Pedido'}
            </button>
          )}
        </div>
      </div>

      {/* KPIs rápidos */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Pendentes</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-950 tabular-nums">{counts.PENDING}</p>
        </div>
        <div className="rounded-xl border border-[#C5A059]/40 bg-[#0B1320] p-4 text-white">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#C5A059]">Em Preparo</p>
          <p className="mt-1 text-2xl font-extrabold text-white tabular-nums">{counts.PREPARING}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Prontos</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-950 tabular-nums">{counts.READY}</p>
        </div>
        <div className="rounded-xl border border-[#E4E7EC] bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#475467]">
            Total em Aberto
          </p>
          <p className="mt-1 text-2xl font-extrabold text-[#0B1320] tabular-nums">
            {formatCents(openTotalCents)}
          </p>
        </div>
      </div>

      {/* Formulário de novo pedido manual */}
      {showForm && (
        <div className="rounded-2xl border border-[#C5A059]/40 bg-white p-5 shadow-sm">
          <NewOrderForm onCreated={() => setShowForm(false)} />
        </div>
      )}

      {active.isPending && (
        <div className="grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
          ))}
        </div>
      )}

      {active.error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage(active.error)}
        </div>
      )}

      {/* Kanban de 3 colunas */}
      {!active.isPending && (
        <div className="grid gap-4 lg:grid-cols-3">
          {ACTIVE_ORDER_STATUSES.map((s) => {
            const list = byStatus(s);
            const columnTone =
              s === 'PENDING'
                ? 'border-amber-200 bg-amber-50/40'
                : s === 'PREPARING'
                  ? 'border-[#C5A059]/40 bg-slate-100/70'
                  : 'border-emerald-200 bg-emerald-50/40';
            const badgeTone =
              s === 'PENDING'
                ? 'bg-amber-100 text-amber-900'
                : s === 'PREPARING'
                  ? 'bg-[#0B1320] text-[#C5A059]'
                  : 'bg-emerald-100 text-emerald-900';

            return (
              <section
                key={s}
                className={`flex flex-col rounded-2xl border p-3.5 ${columnTone}`}
              >
                <div className="mb-3 flex items-center justify-between border-b border-black/5 pb-2.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1320]">
                    {ORDER_STATUS_LABELS[s]}
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${badgeTone}`}
                  >
                    {list.length}
                  </span>
                </div>

                {list.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#D0D5DD] bg-white/70 py-10 text-center text-xs text-[#475467]">
                    Nenhum pedido nesta etapa.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {list.map((o) => (
                      <OrderCard key={o.id} order={o} nowMs={nowMs} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Histórico recente */}
      <section className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white shadow-sm">
        <div className="border-b border-[#E4E7EC] bg-[#F6F7F9] px-5 py-3.5">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1320]">
            Finalizados Recentes
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[#E4E7EC] text-left text-xs">
            <thead className="bg-white font-bold uppercase tracking-wider text-[#475467]">
              <tr>
                <th className="px-4 py-3">Pedido</th>
                <th className="px-4 py-3">Canal</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Atualizado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC]">
              {(finished.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#475467]">
                    Nenhum pedido finalizado recentemente.
                  </td>
                </tr>
              ) : (
                (finished.data ?? []).map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-[#0B1320] tabular-nums">
                      #{String(o.number).padStart(4, '0')}
                    </td>
                    <td className="px-4 py-3 text-[#475467]">{ORDER_CHANNEL_LABELS[o.channel]}</td>
                    <td className="px-4 py-3 font-medium text-[#0B1320]">
                      {o.customerName ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          o.status === 'DELIVERED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {ORDER_STATUS_LABELS[o.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#0B1320] tabular-nums">
                      {formatCents(o.totalCents)}
                    </td>
                    <td className="px-4 py-3 text-right text-[#475467] tabular-nums">
                      {new Date(o.updatedAt).toLocaleString('pt-BR')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function OrderCard({ order, nowMs }: { order: OrderDTO; nowMs: number }) {
  const { can } = useTenant();
  const update = useUpdateOrderStatus();
  const next = nextOrderStatus(order.status);
  const elapsedMin = getElapsedMinutes(order.createdAt, nowMs);

  const timerTone =
    elapsedMin >= 15
      ? 'bg-red-100 text-red-800'
      : elapsedMin >= 10
        ? 'bg-amber-100 text-amber-900'
        : 'bg-slate-100 text-[#475467]';

  return (
    <article className="space-y-3 rounded-xl border border-[#E4E7EC] bg-white p-4 shadow-sm transition hover:border-[#C5A059]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <strong className="font-mono text-base font-extrabold text-[#0B1320] tabular-nums">
              #{String(order.number).padStart(4, '0')}
            </strong>
            <span className="rounded bg-[#F6F7F9] px-2 py-0.5 text-[10px] font-bold uppercase text-[#475467]">
              {ORDER_CHANNEL_LABELS[order.channel]}
            </span>
          </div>
          {order.customerName && (
            <p className="mt-0.5 text-xs font-semibold text-[#B08D47]">{order.customerName}</p>
          )}
        </div>

        <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${timerTone}`}>
          {elapsedMin} min
        </span>
      </div>

      <ul className="divide-y divide-slate-100 text-xs">
        {order.items.map((i) => (
          <li key={i.id} className="py-1.5 first:pt-0 last:pb-0">
            <span className="font-bold text-[#0B1320] tabular-nums">{i.quantity}×</span>{' '}
            <span className="font-medium text-[#0B1320]">{i.productName}</span>
            {i.notes && (
              <p className="mt-0.5 text-[11px] font-medium text-amber-700">Obs.: {i.notes}</p>
            )}
          </li>
        ))}
      </ul>

      {order.notes && (
        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
          <strong>Obs.:</strong> {order.notes}
        </p>
      )}

      <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
        <span className="text-xs text-[#475467]">
          {new Date(order.createdAt).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
        <span className="text-sm font-extrabold text-[#0B1320] tabular-nums">
          {formatCents(order.totalCents)}
        </span>
      </div>

      {update.error && (
        <p className="text-xs font-medium text-red-700">{errorMessage(update.error)}</p>
      )}

      <div className="flex gap-2">
        {next && can('orders:update-status') && (
          <button
            type="button"
            disabled={update.isPending}
            onClick={() => update.mutate({ id: order.id, status: next })}
            className="flex-1 rounded-lg bg-[#0B1320] px-3 py-2 text-xs font-bold text-[#C5A059] transition hover:bg-[#18263D] disabled:opacity-50"
          >
            {update.isPending ? 'Atualizando...' : `→ ${ORDER_STATUS_LABELS[next]}`}
          </button>
        )}
        {can('orders:cancel') && (
          <button
            type="button"
            disabled={update.isPending}
            onClick={() => {
              if (confirm(`Cancelar o pedido #${order.number}?`)) {
                update.mutate({ id: order.id, status: 'CANCELED' });
              }
            }}
            className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
          >
            Cancelar
          </button>
        )}
      </div>
    </article>
  );
}