import { relations } from 'drizzle-orm';
import { account, session, user } from './auth.js';
import { category, modifier, modifierGroup, product, productModifierGroup, station } from './menu.js';
import { order, orderItem } from './orders.js';
import { plan } from './plans.js';
import { auditLog, lead, siteContent } from './platform.js';
import { membership, tenant } from './tenant.js';
import { terminal } from './terminals.js';

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  memberships: many(membership),
  updatedSiteSections: many(siteContent),
  auditLogs: many(auditLog),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));

export const planRelations = relations(plan, ({ many }) => ({
  tenants: many(tenant),
  leads: many(lead),
}));

export const tenantRelations = relations(tenant, ({ one, many }) => ({
  plan: one(plan, { fields: [tenant.planId], references: [plan.id] }),
  memberships: many(membership),
  stations: many(station),
  terminals: many(terminal),
  categories: many(category),
  products: many(product),
  modifierGroups: many(modifierGroup),
  orders: many(order),
  auditLogs: many(auditLog),
}));

export const membershipRelations = relations(membership, ({ one }) => ({
  tenant: one(tenant, { fields: [membership.tenantId], references: [tenant.id] }),
  user: one(user, { fields: [membership.userId], references: [user.id] }),
}));

export const stationRelations = relations(station, ({ one, many }) => ({
  tenant: one(tenant, { fields: [station.tenantId], references: [tenant.id] }),
  categories: many(category),
  products: many(product),
  terminals: many(terminal),
}));

export const terminalRelations = relations(terminal, ({ one }) => ({
  tenant: one(tenant, { fields: [terminal.tenantId], references: [tenant.id] }),
  station: one(station, { fields: [terminal.stationId], references: [station.id] }),
}));

export const categoryRelations = relations(category, ({ one, many }) => ({
  tenant: one(tenant, { fields: [category.tenantId], references: [tenant.id] }),
  station: one(station, { fields: [category.stationId], references: [station.id] }),
  products: many(product),
}));

export const productRelations = relations(product, ({ one, many }) => ({
  tenant: one(tenant, { fields: [product.tenantId], references: [tenant.id] }),
  category: one(category, { fields: [product.categoryId], references: [category.id] }),
  station: one(station, { fields: [product.stationId], references: [station.id] }),
  productModifierGroups: many(productModifierGroup),
}));

export const modifierGroupRelations = relations(modifierGroup, ({ one, many }) => ({
  tenant: one(tenant, { fields: [modifierGroup.tenantId], references: [tenant.id] }),
  modifiers: many(modifier),
  productModifierGroups: many(productModifierGroup),
}));

export const modifierRelations = relations(modifier, ({ one }) => ({
  tenant: one(tenant, { fields: [modifier.tenantId], references: [tenant.id] }),
  group: one(modifierGroup, { fields: [modifier.modifierGroupId], references: [modifierGroup.id] }),
}));

export const productModifierGroupRelations = relations(productModifierGroup, ({ one }) => ({
  product: one(product, { fields: [productModifierGroup.productId], references: [product.id] }),
  modifierGroup: one(modifierGroup, { fields: [productModifierGroup.modifierGroupId], references: [modifierGroup.id] }),
}));

export const orderRelations = relations(order, ({ one, many }) => ({
  tenant: one(tenant, { fields: [order.tenantId], references: [tenant.id] }),
  items: many(orderItem),
}));

export const orderItemRelations = relations(orderItem, ({ one }) => ({
  order: one(order, { fields: [orderItem.orderId], references: [order.id] }),
  product: one(product, { fields: [orderItem.productId], references: [product.id] }),
}));

export const siteContentRelations = relations(siteContent, ({ one }) => ({
  updatedBy: one(user, { fields: [siteContent.updatedByUserId], references: [user.id] }),
}));

export const leadRelations = relations(lead, ({ one }) => ({
  interestedPlan: one(plan, { fields: [lead.interestedPlanId], references: [plan.id] }),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
  actor: one(user, { fields: [auditLog.actorUserId], references: [user.id] }),
  targetTenant: one(tenant, { fields: [auditLog.targetTenantId], references: [tenant.id] }),
}));
