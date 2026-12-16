import type { OrderDTO } from './dto.js';
import type { TenantStatus } from './enums.js';

/**
 * Contrato tipado do Socket.io, usado tanto pelo servidor (`Server<...>`)
 * quanto pelo cliente (`Socket<...>`).
 *
 * Isolamento multi-tenant e por terminal:
 * - Sala do tenant: `tenant:{tenantId}`
 * - Sala exclusiva de uma tela (Totem/KDS): `terminal:{terminalId}`
 */

export const tenantRoom = (tenantId: string) => `tenant:${tenantId}` as const;
export const terminalRoom = (terminalId: string) => `terminal:${terminalId}` as const;

export interface TenantStatusChangedEvent {
  tenantId: string;
  status: TenantStatus;
  reason: string | null;
}

export interface TerminalRevokedEvent {
  tenantId: string;
  terminalId: string;
  reason: string;
}

export interface ServerToClientEvents {
  'order:created': (order: OrderDTO) => void;
  'order:updated': (order: OrderDTO) => void;
  /** Sinaliza que o cardápio mudou (cliente deve invalidar cache). */
  'menu:changed': () => void;
  /** Sinaliza que a lista/estado de terminais do estabelecimento mudou. */
  'terminals:changed': () => void;
  /** Sinaliza que a equipe de membros do estabelecimento mudou. */
  'members:changed': () => void;
  /** Emitido quando a TRONO suspende, bloqueia ou reativa um estabelecimento. */
  'tenant:status-changed': (event: TenantStatusChangedEvent) => void;
  /** Emitido quando outro dispositivo assume o terminal ou a tela é revogada. */
  'terminal:revoked': (event: TerminalRevokedEvent) => void;
}

export type JoinRoomAck = { ok: true } | { ok: false; error: string };
export type JoinTenantAck = JoinRoomAck;

export interface ClientToServerEvents {
  'tenant:join': (tenantId: string, ack: (res: JoinTenantAck) => void) => void;
  'tenant:leave': (tenantId: string) => void;
  'terminal:join': (ack: (res: JoinRoomAck) => void) => void;
}
