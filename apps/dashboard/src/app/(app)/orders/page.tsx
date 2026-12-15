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
import { useState } from 'react';
import { errorMessage } from '@/lib/api';
import { useOrders, useUpdateOrderStatus } from '@/lib/queries';
import { useTenant } from '@/lib/tenant-context';
import { NewOrderForm } from './new-order-form';

const FINISHED: readonly OrderStatus[] = ['DELIVERED', 'CANCELED'];

export default function OrdersPage() {
  const { can } = useTenant();
  const active = useOrders(ACTIVE_ORDER_STATUSES, 200);
  const finished = useOrders(FINISHED, 20);
  const [showForm, setShowForm] = useState(false);

  const byStatus = (s: OrderStatus) =>
    (active.data ?? []).filter((o) => o.status === s).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Pedidos</h1>
        {can('orders:create') && (
          <button className="btn-primary" onClick={() => setShowForm((v) => !v)}>
            {showForm ? 'Fechar' : '+ Novo pedido'}
          </button>
        )}
      </div>

      {showForm && <NewOrderForm onCreated={() => setShowForm(false)} />}

      {active.isPending && <p className="text-sm text-gray-600">Carregando pedidos...</p>}
      {active.error && <p className="text-sm text-red-700">{errorMessage(active.error)}</p>}

      <div className="grid gap-4 md:grid-cols-3">
        {ACTIVE_ORDER_STATUSES.map((s) => (
          <section key={s} className="rounded border border-gray-200 bg-gray-100 p-3">
            <h2 className="mb-3 text-sm font-semibold uppercase">
              {ORDER_STATUS_LABELS[s]} ({byStatus(s).length})
            </h2>
            <div className="space-y-3">
              {byStatus(s).map((o) => (
                <OrderCard key={o.id} order={o} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase">Finalizados recentes</h2>
        <table className="w-full border border-gray-200 bg-white text-sm">
          <thead className="bg-gray-100 text-left">
            <tr>
              <th className="p-2">#</th>
              <th className="p-2">Cliente</th>
              <th className="p-2">Status</th>
              <th className="p-2">Total</th>
              <th className="p-2">Atualizado</th>
            </tr>
          </thead>
          <tbody>
            {(finished.data ?? []).map((o) => (
              <tr key={o.id} className="border-t border-gray-200">
                <td className="p-2">{o.number}</td>
                <td className="p-2">{o.customerName ?? '—'}</td>
                <td className="p-2">{ORDER_STATUS_LABELS[o.status]}</td>
                <td className="p-2">{formatCents(o.totalCents)}</td>
                <td className="p-2">{new Date(o.updatedAt).toLocaleString('pt-BR')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function OrderCard({ order }: { order: OrderDTO }) {
  const { can } = useTenant();
  const update = useUpdateOrderStatus();
  const next = nextOrderStatus(order.status);

  return (
    <article className="card space-y-2 p-3">
      <div className="flex items-baseline justify-between">
        <strong>#{order.number}</strong>
        <span className="text-xs text-gray-600">
          {ORDER_CHANNEL_LABELS[order.channel]} · {new Date(order.createdAt).toLocaleTimeString('pt-BR')}
        </span>
      </div>
      {order.customerName && <p className="text-sm">{order.customerName}</p>}
      <ul className="text-sm">
        {order.items.map((i) => (
          <li key={i.id}>
            {i.quantity}× {i.productName}
            {i.notes && <span className="text-gray-600"> — {i.notes}</span>}
          </li>
        ))}
      </ul>
      {order.notes && <p className="text-xs text-gray-600">Obs.: {order.notes}</p>}
      <p className="text-sm font-medium">{formatCents(order.totalCents)}</p>
      {update.error && <p className="text-xs text-red-700">{errorMessage(update.error)}</p>}
      <div className="flex gap-2">
        {next && can('orders:update-status') && (
          <button
            className="btn-primary"
            disabled={update.isPending}
            onClick={() => update.mutate({ id: order.id, status: next })}
          >
            → {ORDER_STATUS_LABELS[next]}
          </button>
        )}
        {can('orders:cancel') && (
          <button
            className="btn-danger"
            disabled={update.isPending}
            onClick={() => {
              if (confirm(`Cancelar o pedido #${order.number}?`)) update.mutate({ id: order.id, status: 'CANCELED' });
            }}
          >
            Cancelar
          </button>
        )}
      </div>
    </article>
  );
}
