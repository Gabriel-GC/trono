/**
 * Enums de domínio do TRONO.
 *
 * Definidos como tuplas `as const` para servirem de fonte única da verdade:
 * - tipos TypeScript (`Role`, `OrderStatus`)
 * - schemas Zod (`z.enum(ROLES)`)
 * - enums nativos do PostgreSQL (`pgEnum('role', ROLES)` em @trono/database)
 */

/** Papéis de um usuário dentro de um tenant (estabelecimento). */
export const ROLES = ['OWNER', 'MANAGER', 'KITCHEN'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Proprietário',
  MANAGER: 'Gerente',
  KITCHEN: 'Cozinha',
};

/** Ciclo de vida de um pedido. */
export const ORDER_STATUSES = ['PENDING', 'PREPARING', 'READY', 'DELIVERED', 'CANCELED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pendente',
  PREPARING: 'Em preparo',
  READY: 'Pronto',
  DELIVERED: 'Entregue',
  CANCELED: 'Cancelado',
};

/** Status em que o pedido ainda está "em aberto" (aparece no board ativo). */
export const ACTIVE_ORDER_STATUSES = ['PENDING', 'PREPARING', 'READY'] as const satisfies readonly OrderStatus[];

/** Canal de origem do pedido. */
export const ORDER_CHANNELS = ['COUNTER', 'KIOSK', 'TABLE', 'ONLINE'] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  COUNTER: 'Balcão',
  KIOSK: 'Totem',
  TABLE: 'Mesa',
  ONLINE: 'Online',
};
