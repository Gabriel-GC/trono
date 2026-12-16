import type {
  Category,
  Lead,
  Modifier,
  ModifierGroup,
  Order,
  OrderItem,
  Plan,
  Product,
  Station,
  Tenant,
  Terminal,
} from '@trono/database';
import type {
  CategoryDTO,
  LeadDTO,
  ModifierDTO,
  ModifierGroupDTO,
  OrderDTO,
  PlanDTO,
  ProductDTO,
  StationDTO,
  TenantDTO,
  TerminalDTO,
} from '@trono/shared';

/** Conversores entidade (Drizzle) → DTO (JSON público da API). */

export const toPlanDTO = (p: Plan): PlanDTO => ({
  id: p.id,
  name: p.name,
  slug: p.slug,
  description: p.description,
  priceCents: p.priceCents,
  billingCycle: p.billingCycle,
  maxDashboardUsers: p.maxDashboardUsers,
  maxConsumerScreens: p.maxConsumerScreens,
  maxKdsScreens: p.maxKdsScreens,
  featuresJson: p.featuresJson,
  isFeatured: p.isFeatured,
  isActive: p.isActive,
  sortOrder: p.sortOrder,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

export const toTenantDTO = (t: Tenant): TenantDTO => ({
  id: t.id,
  name: t.name,
  slug: t.slug,
  planId: t.planId,
  status: t.status,
  statusReason: t.statusReason,
  document: t.document,
  contactPhone: t.contactPhone,
  createdAt: t.createdAt.toISOString(),
});

export const toStationDTO = (s: Station): StationDTO => ({
  id: s.id,
  name: s.name,
  position: s.position,
  isActive: s.isActive,
  createdAt: s.createdAt.toISOString(),
  updatedAt: s.updatedAt.toISOString(),
});

export const toTerminalDTO = (t: Terminal): TerminalDTO => ({
  id: t.id,
  tenantId: t.tenantId,
  name: t.name,
  type: t.type,
  stationId: t.stationId,
  tableOrLabel: t.tableOrLabel,
  accessCode: t.accessCode,
  activeDeviceId: t.activeDeviceId,
  lastSeenAt: t.lastSeenAt ? t.lastSeenAt.toISOString() : null,
  isActive: t.isActive,
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});

export const toLeadDTO = (l: Lead): LeadDTO => ({
  id: l.id,
  name: l.name,
  businessName: l.businessName,
  email: l.email,
  phone: l.phone,
  interestedPlanId: l.interestedPlanId,
  message: l.message,
  status: l.status,
  createdAt: l.createdAt.toISOString(),
  updatedAt: l.updatedAt.toISOString(),
});

export const toCategoryDTO = (c: Category): CategoryDTO => ({
  id: c.id,
  stationId: c.stationId,
  name: c.name,
  position: c.position,
  isActive: c.isActive,
  createdAt: c.createdAt.toISOString(),
  updatedAt: c.updatedAt.toISOString(),
});

export const toModifierDTO = (m: Modifier): ModifierDTO => ({
  id: m.id,
  modifierGroupId: m.modifierGroupId,
  name: m.name,
  priceCents: m.priceCents,
  isAvailable: m.isAvailable,
  position: m.position,
  createdAt: m.createdAt.toISOString(),
  updatedAt: m.updatedAt.toISOString(),
});

export const toModifierGroupDTO = (g: ModifierGroup, modifiers: Modifier[] = []): ModifierGroupDTO => ({
  id: g.id,
  name: g.name,
  minSelect: g.minSelect,
  maxSelect: g.maxSelect,
  isActive: g.isActive,
  position: g.position,
  modifiers: modifiers.map(toModifierDTO),
  createdAt: g.createdAt.toISOString(),
  updatedAt: g.updatedAt.toISOString(),
});

export const toProductDTO = (p: Product, modifierGroupIds: string[] = []): ProductDTO => ({
  id: p.id,
  categoryId: p.categoryId,
  stationId: p.stationId,
  name: p.name,
  description: p.description,
  priceCents: p.priceCents,
  isAvailable: p.isAvailable,
  position: p.position,
  modifierGroupIds,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

export const toOrderDTO = (o: Order & { items: OrderItem[] }): OrderDTO => ({
  id: o.id,
  number: o.number,
  status: o.status,
  channel: o.channel,
  customerName: o.customerName,
  notes: o.notes,
  totalCents: o.totalCents,
  items: o.items.map((i) => ({
    id: i.id,
    productId: i.productId,
    productName: i.productName,
    unitPriceCents: i.unitPriceCents,
    quantity: i.quantity,
    notes: i.notes,
  })),
  createdAt: o.createdAt.toISOString(),
  updatedAt: o.updatedAt.toISOString(),
});
