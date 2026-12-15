import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { billingCycleEnum } from './enums.js';

/** Planos comerciais SaaS comercializados pela TRONO. */
export const plan = pgTable(
  'plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull(),
    /** Valor em centavos inteiros (ex.: R$ 149,90 = 14990). */
    priceCents: integer('price_cents').notNull(),
    billingCycle: billingCycleEnum('billing_cycle').notNull().default('MONTHLY'),
    maxDashboardUsers: integer('max_dashboard_users').notNull(),
    maxConsumerScreens: integer('max_consumer_screens').notNull(),
    maxKdsScreens: integer('max_kds_screens').notNull(),
    featuresJson: jsonb('features_json').$type<string[]>().notNull().default([]),
    isFeatured: boolean('is_featured').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check('plans_price_cents_non_negative', sql`${t.priceCents} >= 0`),
    check('plans_max_dashboard_users_positive', sql`${t.maxDashboardUsers} > 0`),
    check('plans_max_consumer_screens_non_negative', sql`${t.maxConsumerScreens} >= 0`),
    check('plans_max_kds_screens_non_negative', sql`${t.maxKdsScreens} >= 0`),
    index('plans_active_sort_idx').on(t.isActive, t.sortOrder),
  ],
);
