'use client';

import { ORDER_CHANNELS, ORDER_CHANNEL_LABELS, formatCents, type OrderChannel } from '@trono/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api';
import { useCategories, useCreateOrder, useProducts } from '@/lib/queries';

/** Lançamento manual de pedido (balcão) — útil para testar o fluxo em tempo real. */
export function NewOrderForm({ onCreated }: { onCreated: () => void }) {
  const categories = useCategories();
  const products = useProducts();
  const createOrder = useCreateOrder();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [channel, setChannel] = useState<OrderChannel>('COUNTER');

  const available = useMemo(() => (products.data ?? []).filter((p) => p.isAvailable), [products.data]);
  const total = available.reduce((sum, p) => sum + p.priceCents * (qty[p.id] ?? 0), 0);
  const items = Object.entries(qty)
    .filter(([, q]) => q > 0)
    .map(([productId, quantity]) => ({ productId, quantity }));

  const change = (id: string, delta: number) =>
    setQty((prev) => ({ ...prev, [id]: Math.max(0, Math.min(99, (prev[id] ?? 0) + delta)) }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (items.length === 0) return;
    await createOrder.mutateAsync({
      channel,
      customerName: customerName.trim() || null,
      notes: notes.trim() || null,
      items,
    });
    setQty({});
    setCustomerName('');
    setNotes('');
    onCreated();
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label className="label">Cliente</label>
          <input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} maxLength={80} />
        </div>
        <div>
          <label className="label">Canal</label>
          <select className="input" value={channel} onChange={(e) => setChannel(e.target.value as OrderChannel)}>
            {ORDER_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {ORDER_CHANNEL_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Observações</label>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </div>
      </div>

      {(categories.data ?? []).map((c) => {
        const list = available.filter((p) => p.categoryId === c.id);
        if (list.length === 0) return null;
        return (
          <div key={c.id}>
            <h3 className="mb-1 text-sm font-semibold">{c.name}</h3>
            <ul className="divide-y divide-gray-100 border border-gray-200">
              {list.map((p) => (
                <li key={p.id} className="flex items-center justify-between px-2 py-1 text-sm">
                  <span>
                    {p.name} <span className="text-gray-600">({formatCents(p.priceCents)})</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <button type="button" className="btn px-2 py-0.5" onClick={() => change(p.id, -1)}>
                      −
                    </button>
                    <span className="w-6 text-center">{qty[p.id] ?? 0}</span>
                    <button type="button" className="btn px-2 py-0.5" onClick={() => change(p.id, 1)}>
                      +
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {createOrder.error && <p className="text-sm text-red-700">{errorMessage(createOrder.error)}</p>}
      <div className="flex items-center gap-4">
        <button className="btn-primary" disabled={items.length === 0 || createOrder.isPending}>
          {createOrder.isPending ? 'Enviando...' : 'Lançar pedido'}
        </button>
        <span className="text-sm">Total: {formatCents(total)}</span>
      </div>
    </form>
  );
}
