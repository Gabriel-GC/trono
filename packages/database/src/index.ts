import type { account, session, user, verification } from './schema/auth.js';
import type { category, product } from './schema/menu.js';
import type { order, orderItem } from './schema/orders.js';
import type { membership, tenant } from './schema/tenant.js';

export * as schema from './schema/index.js';
export * from './schema/index.js';
export * from './client.js';
export { loadRootEnv } from './env.js';

// Operadores do Drizzle reexportados para que os apps usem a MESMA instância
// do drizzle-orm do pacote de banco (evita duplicidade de tipos).
export { and, asc, count, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';

export type User = typeof user.$inferSelect;
export type Session = typeof session.$inferSelect;
export type Account = typeof account.$inferSelect;
export type Verification = typeof verification.$inferSelect;
export type Tenant = typeof tenant.$inferSelect;
export type Membership = typeof membership.$inferSelect;
export type Category = typeof category.$inferSelect;
export type NewCategory = typeof category.$inferInsert;
export type Product = typeof product.$inferSelect;
export type NewProduct = typeof product.$inferInsert;
export type Order = typeof order.$inferSelect;
export type NewOrder = typeof order.$inferInsert;
export type OrderItem = typeof orderItem.$inferSelect;
export type NewOrderItem = typeof orderItem.$inferInsert;
