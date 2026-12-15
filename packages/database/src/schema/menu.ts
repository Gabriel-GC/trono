import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenant } from './tenant.js';

/** Praça de preparo na cozinha (ex.: Chapa, Forno, Bebidas) usada pelo KDS. */
export const station = pgTable(
  'stations',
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
    unique('stations_id_tenant_id_uq').on(t.id, t.tenantId),
    unique('stations_tenant_name_uq').on(t.tenantId, t.name),
    index('stations_tenant_position_idx').on(t.tenantId, t.position),
  ],
);

export const category = pgTable(
  'category',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenant.id, { onDelete: 'cascade' }),
    stationId: uuid('station_id').references(() => station.id, { onDelete: 'set null' }),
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
    unique('category_id_tenant_id_uq').on(t.id, t.tenantId),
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
    stationId: uuid('station_id').references(() => station.id, { onDelete: 'set null' }),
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
      columns: [t.categoryId, t.tenantId],
      foreignColumns: [category.id, category.tenantId],
    }).onDelete('restrict'),
    check('product_price_cents_non_negative', sql`${t.priceCents} >= 0`),
    index('product_tenant_category_idx').on(t.tenantId, t.categoryId),
  ],
);

/** Grupo de adicionais/complementos (ex.: "Ponto da carne", "Adicionais"). */
export const modifierGroup = pgTable(
  'modifier_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenant.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    minSelect: integer('min_select').notNull().default(0),
    maxSelect: integer('max_select').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('modifier_groups_id_tenant_id_uq').on(t.id, t.tenantId),
    check('modifier_groups_min_non_negative', sql`${t.minSelect} >= 0`),
    check('modifier_groups_max_gte_min', sql`${t.maxSelect} >= ${t.minSelect} AND ${t.maxSelect} >= 1`),
    index('modifier_groups_tenant_idx').on(t.tenantId, t.position),
  ],
);

export const modifier = pgTable(
  'modifiers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenant.id, { onDelete: 'cascade' }),
    modifierGroupId: uuid('modifier_group_id').notNull(),
    name: text('name').notNull(),
    priceCents: integer('price_cents').notNull().default(0),
    isAvailable: boolean('is_available').notNull().default(true),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: 'modifiers_group_same_tenant_fk',
      columns: [t.modifierGroupId, t.tenantId],
      foreignColumns: [modifierGroup.id, modifierGroup.tenantId],
    }).onDelete('cascade'),
    check('modifiers_price_cents_non_negative', sql`${t.priceCents} >= 0`),
    index('modifiers_group_idx').on(t.modifierGroupId, t.position),
  ],
);

export const productModifierGroup = pgTable(
  'product_modifier_groups',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    modifierGroupId: uuid('modifier_group_id')
      .notNull()
      .references(() => modifierGroup.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.modifierGroupId] })],
);
