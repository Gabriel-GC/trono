import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { orderChannelEnum, orderStatusEnum } from './enums.js';
import { product } from './menu.js';
import { tenant } from './tenant.js';

export const order = pgTable(
  'order',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenant.id, { onDelete: 'cascade' }),
    /** Número sequencial legível, único por tenant (vem de `tenant.order_seq`). */
    number: integer('number').notNull(),
    status: orderStatusEnum('status').notNull().default('PENDING'),
    channel: orderChannelEnum('channel').notNull().default('COUNTER'),
    customerName: text('customer_name'),
    notes: text('notes'),
    /** Total em centavos, calculado no servidor a partir dos itens. */
    totalCents: integer('total_cents').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex('order_tenant_number_uq').on(t.tenantId, t.number),
    index('order_tenant_status_created_idx').on(t.tenantId, t.status, t.createdAt),
    check('order_total_cents_non_negative', sql`${t.totalCents} >= 0`),
  ],
);

/**
 * Item do pedido. Nome e preço do produto são copiados (snapshot) no momento
 * da compra, então alterações futuras no cardápio não afetam pedidos antigos.
 */
export const orderItem = pgTable(
  'order_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => order.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => product.id, { onDelete: 'set null' }),
    productName: text('product_name').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    quantity: integer('quantity').notNull(),
    notes: text('notes'),
  },
  (t) => [
    index('order_item_order_id_idx').on(t.orderId),
    check('order_item_quantity_positive', sql`${t.quantity} > 0`),
    check('order_item_unit_price_non_negative', sql`${t.unitPriceCents} >= 0`),
  ],
);
