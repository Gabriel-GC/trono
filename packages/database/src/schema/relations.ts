import { relations } from 'drizzle-orm';
import { account, session, user } from './auth.js';
import { category, product } from './menu.js';
import { order, orderItem } from './orders.js';
import { membership, tenant } from './tenant.js';

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  memberships: many(membership),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));

export const tenantRelations = relations(tenant, ({ many }) => ({
  memberships: many(membership),
  categories: many(category),
  products: many(product),
  orders: many(order),
}));

export const membershipRelations = relations(membership, ({ one }) => ({
  tenant: one(tenant, { fields: [membership.tenantId], references: [tenant.id] }),
  user: one(user, { fields: [membership.userId], references: [user.id] }),
}));

export const categoryRelations = relations(category, ({ one, many }) => ({
  tenant: one(tenant, { fields: [category.tenantId], references: [tenant.id] }),
  products: many(product),
}));

export const productRelations = relations(product, ({ one }) => ({
  tenant: one(tenant, { fields: [product.tenantId], references: [tenant.id] }),
  category: one(category, { fields: [product.categoryId], references: [category.id] }),
}));

export const orderRelations = relations(order, ({ one, many }) => ({
  tenant: one(tenant, { fields: [order.tenantId], references: [tenant.id] }),
  items: many(orderItem),
}));

export const orderItemRelations = relations(orderItem, ({ one }) => ({
  order: one(order, { fields: [orderItem.orderId], references: [order.id] }),
  product: one(product, { fields: [orderItem.productId], references: [product.id] }),
}));
