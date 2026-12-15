import type { SiteSectionKey } from '@trono/shared';
import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth.js';
import { actorScopeEnum, leadStatusEnum } from './enums.js';
import { plan } from './plans.js';
import { tenant } from './tenant.js';

/** CMS estruturado do site institucional (seções validadas via Zod). */
export const siteContent = pgTable(
  'site_content',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sectionKey: text('section_key').$type<SiteSectionKey>().notNull().unique(),
    contentJson: jsonb('content_json').$type<Record<string, unknown>>().notNull(),
    updatedByUserId: text('updated_by_user_id').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check(
      'site_content_section_key_valid',
      sql`${t.sectionKey} IN ('hero', 'about', 'features', 'contact', 'footer')`,
    ),
  ],
);

/** Leads comerciais enviados pelo formulário do site institucional. */
export const lead = pgTable(
  'leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    businessName: text('business_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    interestedPlanId: uuid('interested_plan_id').references(() => plan.id, { onDelete: 'set null' }),
    message: text('message'),
    status: leadStatusEnum('status').notNull().default('NEW'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('leads_status_created_idx').on(t.status, t.createdAt),
    index('leads_interested_plan_idx').on(t.interestedPlanId),
  ],
);

/** Trilha de auditoria imutável de ações administrativas e eventos críticos. */
export const auditLog = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorUserId: text('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
    actorScope: actorScopeEnum('actor_scope').notNull(),
    targetTenantId: uuid('target_tenant_id').references(() => tenant.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_logs_target_tenant_created_idx').on(t.targetTenantId, t.createdAt),
    index('audit_logs_actor_created_idx').on(t.actorUserId, t.createdAt),
    index('audit_logs_action_created_idx').on(t.action, t.createdAt),
  ],
);
