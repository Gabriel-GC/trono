import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth.js';
import { tenantRoleEnum, tenantStatusEnum } from './enums.js';
import { plan } from './plans.js';

/** Estabelecimento (restaurante, padaria, lanchonete). Unidade de isolamento multi-tenant. */
export const tenant = pgTable(
  'tenant',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    planId: uuid('plan_id').references(() => plan.id, { onDelete: 'set null' }),
    status: tenantStatusEnum('status').notNull().default('ACTIVE'),
    statusReason: text('status_reason'),
    document: text('document'),
    contactPhone: text('contact_phone'),
    kioskExitPinHash: text('kiosk_exit_pin_hash'),
    customMaxConsumerScreens: integer('custom_max_consumer_screens'),
    customMaxKdsScreens: integer('custom_max_kds_screens'),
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
  },
  (t) => [
    index('tenant_plan_id_idx').on(t.planId),
    index('tenant_status_idx').on(t.status),
    check(
      'tenant_custom_max_consumer_non_negative',
      sql`${t.customMaxConsumerScreens} IS NULL OR ${t.customMaxConsumerScreens} >= 0`,
    ),
    check(
      'tenant_custom_max_kds_non_negative',
      sql`${t.customMaxKdsScreens} IS NULL OR ${t.customMaxKdsScreens} >= 0`,
    ),
  ],
);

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
    role: tenantRoleEnum('role').notNull(),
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
