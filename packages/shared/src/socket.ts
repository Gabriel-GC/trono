import type { OrderDTO } from './dto.js';

/**
 * Contrato tipado do Socket.io, usado tanto pelo servidor (`Server<...>`)
 * quanto pelo cliente (`Socket<...>`).
 *
 * Isolamento multi-tenant: cada socket autenticado só pode entrar na sala
 * `tenantRoom(tenantId)` de tenants dos quais é membro (verificado na API).
 */

export const tenantRoom = (tenantId: string) => `tenant:${tenantId}` as const;

export interface ServerToClientEvents {
  'order:created': (order: OrderDTO) => void;
  'order:updated': (order: OrderDTO) => void;
  /** Sinaliza que o cardápio mudou (cliente deve invalidar cache). */
  'menu:changed': () => void;
}

export type JoinTenantAck = { ok: true } | { ok: false; error: string };

export interface ClientToServerEvents {
  'tenant:join': (tenantId: string, ack: (res: JoinTenantAck) => void) => void;
  'tenant:leave': (tenantId: string) => void;
}
