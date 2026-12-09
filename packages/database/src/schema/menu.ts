import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenant } from './tenant.js';

export const category = pgTable(
  'category',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenant.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    position: integer('position').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Alvo da FK composta de `product` — garante que produto e categoria são do mesmo tenant.
    unique('category_tenant_id_id_uq').on(t.tenantId, t.id),
    unique('category_tenant_name_uq').on(t.tenantId, t.name),
    index('category_tenant_position_idx').on(t.tenantId, t.position),
  ],
);

export const product = pgTable(
  'product',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenant.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    /** Preço em centavos (inteiro). */
    priceCents: integer('price_cents').notNull(),
    isAvailable: boolean('is_available').notNull().default(true),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // FK composta: impede (no nível do banco) produto apontar para categoria de outro tenant.
    // RESTRICT: não é possível excluir categoria que ainda possui produtos.
    foreignKey({
      name: 'product_category_same_tenant_fk',
      columns: [t.tenantId, t.categoryId],
      foreignColumns: [category.tenantId, category.id],
    }).onDelete('restrict'),
    check('product_price_cents_non_negative', sql`${t.priceCents} >= 0`),
    index('product_tenant_category_idx').on(t.tenantId, t.categoryId),
  ],
);
