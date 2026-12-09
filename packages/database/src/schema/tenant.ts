import { integer, pgTable, text, timestamp, uniqueIndex, uuid, index } from 'drizzle-orm/pg-core';
import { user } from './auth.js';
import { roleEnum } from './enums.js';

/** Estabelecimento (restaurante, padaria, lanchonete). Unidade de isolamento multi-tenant. */
export const tenant = pgTable('tenant', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  /**
   * Contador para o número sequencial dos pedidos (`order.number`).
   * Incrementado atomicamente (`UPDATE ... RETURNING`) dentro da transação de criação do pedido.
   */
  orderSeq: integer('order_seq').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** Vínculo usuário ↔ tenant com o papel (RBAC). Um usuário pode pertencer a vários tenants. */
export const membership = pgTable(
  'membership',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenant.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex('membership_tenant_user_uq').on(t.tenantId, t.userId),
    index('membership_user_id_idx').on(t.userId),
  ],
);
