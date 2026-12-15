import type {
  ActorScope,
  BillingCycle,
  LeadStatus,
  OrderChannel,
  OrderStatus,
  PlatformRole,
  TenantRole,
  TenantStatus,
  TerminalType,
  UserScope,
} from './enums.js';
import type { SiteContentMap } from './site-content.js';

/**
 * Contratos de SAÍDA da API (JSON). Datas trafegam como string ISO-8601.
 * O dashboard e os terminais tipam as respostas com estes tipos.
 */

export interface PlanDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  priceCents: number;
  billingCycle: BillingCycle;
  maxDashboardUsers: number;
  maxConsumerScreens: number;
  maxKdsScreens: number;
  featuresJson: string[];
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TenantDTO {
  id: string;
  name: string;
  slug: string;
  planId: string | null;
  status: TenantStatus;
  statusReason: string | null;
  createdAt: string;
}

/** Tenant + papel do usuário logado nele. */
export interface MyTenantDTO extends TenantDTO {
  role: TenantRole;
}

export interface MeDTO {
  user: {
    id: string;
    name: string;
    email: string;
    scope: UserScope;
    platformRole: PlatformRole | null;
    mustChangePassword: boolean;
  };
  tenants: MyTenantDTO[];
}

export interface MemberDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: TenantRole;
  createdAt: string;
}

export interface TerminalDTO {
  id: string;
  tenantId: string;
  name: string;
  type: TerminalType;
  stationId: string | null;
  tableOrLabel: string | null;
  accessCode: string;
  activeDeviceId: string | null;
  lastSeenAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TerminalAuthResponseDTO {
  token: string;
  terminal: {
    id: string;
    tenantId: string;
    tenantName: string;
    tenantSlug: string;
    name: string;
    type: TerminalType;
    stationId: string | null;
    tableOrLabel: string | null;
    accessCode: string;
  };
}

export interface LeadDTO {
  id: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  interestedPlanId: string | null;
  message: string | null;
  status: LeadStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PublicSiteDTO {
  plans: PlanDTO[];
  content: Partial<SiteContentMap>;
}

export interface AuditLogDTO {
  id: string;
  actorUserId: string | null;
  actorScope: ActorScope;
  targetTenantId: string | null;
  action: string;
  metadataJson: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

export interface CategoryDTO {
  id: string;
  name: string;
  position: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDTO {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  priceCents: number;
  isAvailable: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItemDTO {
  id: string;
  productId: string | null;
  productName: string;
  unitPriceCents: number;
  quantity: number;
  notes: string | null;
}

export interface OrderDTO {
  id: string;
  /** Número sequencial e legível, único por tenant. */
  number: number;
  status: OrderStatus;
  channel: OrderChannel;
  customerName: string | null;
  notes: string | null;
  totalCents: number;
  items: OrderItemDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface ApiErrorBody {
  error: string;
  message: string;
  issues?: unknown;
  reason?: string | null;
  status?: TenantStatus;
  limit?: number;
  inUse?: number;
  resource?: string;
}
