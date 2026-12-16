import type { account, session, user, verification } from './schema/auth.js';
import type { category, modifier, modifierGroup, product, productModifierGroup, station } from './schema/menu.js';
import type { order, orderItem } from './schema/orders.js';
import type { plan } from './schema/plans.js';
import type { auditLog, lead, siteContent } from './schema/platform.js';
import type { membership, tenant } from './schema/tenant.js';
import type { terminal } from './schema/terminals.js';

export * as schema from './schema/index.js';
export * from './schema/index.js';
export {
  account as accounts,
  auditLog as auditLogs,
  category as categories,
  lead as leads,
  membership as memberships,
  modifierGroup as modifierGroups,
  modifier as modifiers,
  orderItem as orderItems,
  order as orders,
  plan as plans,
  productModifierGroup as productModifierGroups,
  product as products,
  tenantRoleEnum as roleEnum,
  session as sessions,
  station as stations,
  tenant as tenants,
  terminal as terminals,
  user as users,
  verification as verifications,
} from './schema/index.js';
export * from './client.js';
export { loadRootEnv } from './env.js';

// Operadores do Drizzle reexportados para que os apps usem a MESMA instância
// do drizzle-orm do pacote de banco (evita duplicidade de tipos).
export { and, asc, count, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';

export type User = typeof user.$inferSelect;
export type Session = typeof session.$inferSelect;
export type Account = typeof account.$inferSelect;
export type Verification = typeof verification.$inferSelect;
export type Plan = typeof plan.$inferSelect;
export type NewPlan = typeof plan.$inferInsert;
export type Tenant = typeof tenant.$inferSelect;
export type NewTenant = typeof tenant.$inferInsert;
export type Membership = typeof membership.$inferSelect;
export type Station = typeof station.$inferSelect;
export type NewStation = typeof station.$inferInsert;
export type Terminal = typeof terminal.$inferSelect;
export type NewTerminal = typeof terminal.$inferInsert;
export type Category = typeof category.$inferSelect;
export type NewCategory = typeof category.$inferInsert;
export type Product = typeof product.$inferSelect;
export type NewProduct = typeof product.$inferInsert;
export type ModifierGroup = typeof modifierGroup.$inferSelect;
export type Modifier = typeof modifier.$inferSelect;
export type ProductModifierGroup = typeof productModifierGroup.$inferSelect;
export type SiteContent = typeof siteContent.$inferSelect;
export type Lead = typeof lead.$inferSelect;
export type NewLead = typeof lead.$inferInsert;
export type AuditLog = typeof auditLog.$inferSelect;
export type NewAuditLog = typeof auditLog.$inferInsert;
export type Order = typeof order.$inferSelect;
export type NewOrder = typeof order.$inferInsert;
export type OrderItem = typeof orderItem.$inferSelect;
export type NewOrderItem = typeof orderItem.$inferInsert;
