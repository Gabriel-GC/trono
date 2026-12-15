import { boolean, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { terminalTypeEnum } from './enums.js';
import { station } from './menu.js';
import { tenant } from './tenant.js';

/**
 * Terminais dedicados (telas de Totem / Autoatendimento e KDS da Cozinha),
 * sujeitos aos limites do plano e à trava de sessão única (`active_device_id`).
 */
export const terminal = pgTable(
  'terminals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenant.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: terminalTypeEnum('type').notNull(),
    stationId: uuid('station_id').references(() => station.id, { onDelete: 'set null' }),
    tableOrLabel: text('table_or_label'),
    accessCode: text('access_code').notNull().unique(),
    pinHash: text('pin_hash').notNull(),
    activeDeviceId: text('active_device_id'),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('terminals_tenant_type_active_idx').on(t.tenantId, t.type, t.isActive),
    index('terminals_station_id_idx').on(t.stationId),
  ],
);
