import type { OrderStatus } from './enums.js';

/**
 * Máquina de estados do pedido. Qualquer transição fora deste mapa é rejeitada
 * pela API (HTTP 409). Estados finais não possuem saídas.
 */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ['PREPARING', 'CANCELED'],
  PREPARING: ['READY', 'CANCELED'],
  READY: ['DELIVERED', 'CANCELED'],
  DELIVERED: [],
  CANCELED: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from].includes(to);
}

/** Próximo status "feliz" (sem cancelamento), usado pelo botão de avanço do board. */
export function nextOrderStatus(from: OrderStatus): OrderStatus | null {
  return ORDER_STATUS_TRANSITIONS[from].find((s) => s !== 'CANCELED') ?? null;
}
