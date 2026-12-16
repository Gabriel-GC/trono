import type {
  ActorScope,
  BillingCycle,
  LeadStatus,
  OrderChannel,
  OrderStatus,
  PlatformRole,
  SiteSectionKey,
  TenantRole,
  TenantStatus,
  TerminalType,
  UserScope,
} from "./enums.js";
import type { SiteContentMap } from "./site-content.js";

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
  document: string | null;
  contactPhone: string | null;
  createdAt: string;
}

export interface TenantSettingsDTO {
  tenant: TenantDTO;
  planName: string | null;
  planPriceCents: number | null;
  hasKioskExitPin: boolean;
  limits: {
    maxDashboardUsers: number;
    maxConsumerScreens: number;
    maxKdsScreens: number;
  };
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
  stationId: string | null;
  name: string;
  position: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ModifierDTO {
  id: string;
  modifierGroupId: string;
  name: string;
  priceCents: number;
  isAvailable: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface ModifierGroupDTO {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  isActive: boolean;
  position: number;
  modifiers: ModifierDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface ProductDTO {
  id: string;
  categoryId: string;
  stationId: string | null;
  name: string;
  description: string | null;
  priceCents: number;
  isAvailable: boolean;
  position: number;
  modifierGroupIds: string[];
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

// --- Backoffice Master TRONO (`/api/admin/*`) --------------------------------

export interface AdminClientUsageDTO {
  dashboardUsers: number;
  maxDashboardUsers: number;
  consumerScreens: number;
  maxConsumerScreens: number;
  kdsScreens: number;
  maxKdsScreens: number;
}

export interface AdminClientSummaryDTO {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  statusReason: string | null;
  document: string | null;
  contactPhone: string | null;
  planId: string | null;
  planName: string | null;
  planPriceCents: number | null;
  ownerName: string | null;
  ownerEmail: string | null;
  customMaxConsumerScreens: number | null;
  customMaxKdsScreens: number | null;
  usage: AdminClientUsageDTO;
  createdAt: string;
  updatedAt: string;
}

export interface AdminClientUserDTO {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  role: TenantRole;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface AdminClientTerminalDTO extends TerminalDTO {
  stationName: string | null;
}

export interface AdminClientDetailDTO extends AdminClientSummaryDTO {
  users: AdminClientUserDTO[];
  terminals: AdminClientTerminalDTO[];
}

export interface AdminCreateClientResponseDTO {
  client: AdminClientSummaryDTO;
  ownerCredentials: {
    userId: string;
    name: string;
    email: string;
    temporaryPassword: string;
    loginPath: string;
  };
}

export interface AdminUpdateClientResponseDTO {
  client: AdminClientSummaryDTO;
  warnings: string[];
}

export interface AdminResetPasswordResponseDTO {
  userId: string;
  email: string;
  temporaryPassword: string;
}

export interface AdminPlatformUserDTO {
  id: string;
  name: string;
  email: string;
  platformRole: PlatformRole;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCreatePlatformUserResponseDTO {
  user: AdminPlatformUserDTO;
  temporaryPassword: string;
}

export interface AdminPlanDTO extends PlanDTO {
  tenantsCount: number;
}

export interface AdminLeadDTO extends LeadDTO {
  interestedPlanName: string | null;
}

export interface AdminSiteContentItemDTO {
  sectionKey: SiteSectionKey;
  contentJson: SiteContentMap[SiteSectionKey];
  updatedByUserId: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
}

export interface AdminAuditLogDTO extends AuditLogDTO {
  actorName: string | null;
  actorEmail: string | null;
  actorPlatformRole: PlatformRole | null;
  targetTenantName: string | null;
}

export interface AdminAuditLogListDTO {
  items: AdminAuditLogDTO[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminOverviewDTO {
  counts: {
    activeTenants: number;
    blockedOrSuspendedTenants: number;
    activeConsumerScreens: number;
    activeKdsScreens: number;
    estimatedMrrCents: number;
    newLeadsCount: number;
  };
  recentLeads: AdminLeadDTO[];
  recentAuditLogs: AdminAuditLogDTO[];
}

// --- Área do Cliente-TRONO (Marco 4: Equipe, Telas, Praças, Excel e Financeiro) ---

export interface StationDTO {
  id: string;
  name: string;
  position: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TeamMemberDTO extends MemberDTO {
  isActive: boolean;
  mustChangePassword: boolean;
}

export interface TeamSummaryDTO {
  members: TeamMemberDTO[];
  limits: {
    planName: string | null;
    usedDashboardUsers: number;
    maxDashboardUsers: number;
    exceeded: boolean;
  };
}

export interface CreateTeamMemberResponseDTO {
  member: TeamMemberDTO;
  temporaryPassword: string;
}

export interface ResetTeamMemberPasswordResponseDTO {
  userId: string;
  email: string;
  temporaryPassword: string;
}

export interface ScreenLimitMetricDTO {
  active: number;
  max: number;
  exceeded: boolean;
}

export interface ScreenDTO extends TerminalDTO {
  stationName: string | null;
}

export interface ScreensSummaryDTO {
  screens: ScreenDTO[];
  stations: StationDTO[];
  hasKioskExitPin: boolean;
  limits: {
    planName: string | null;
    consumer: ScreenLimitMetricDTO;
    kds: ScreenLimitMetricDTO;
  };
}

export interface CreateScreenResponseDTO {
  screen: ScreenDTO;
  pairing: {
    accessCode: string;
    pin: string;
    loginPath: string;
  };
}

export interface MenuImportPreviewRowDTO {
  rowNumber: number;
  categoryName: string;
  productName: string;
  description: string | null;
  priceCents: number | null;
  stationName: string | null;
  isAvailable: boolean;
  action: "CREATE" | "UPDATE" | "ERROR";
  errors: string[];
}

export interface MenuImportPreviewDTO {
  fileName: string;
  totalRows: number;
  validRows: number;
  createCount: number;
  updateCount: number;
  errorCount: number;
  missingCategories: string[];
  missingStations: string[];
  rows: MenuImportPreviewRowDTO[];
}

export interface MenuImportCommitResponseDTO {
  createdCategories: number;
  createdStations: number;
  createdProducts: number;
  updatedProducts: number;
  skippedErrors: number;
}

export interface FinanceSeriesPointDTO {
  key: string;
  label: string;
  revenueCents: number;
  ordersCount: number;
}

export interface FinanceCategoryMetricDTO {
  categoryName: string;
  revenueCents: number;
  itemsSold: number;
}

export interface FinanceTopProductDTO {
  productName: string;
  quantitySold: number;
  revenueCents: number;
  sharePercent: number;
}

export interface FinanceSummaryDTO {
  from: string;
  to: string;
  granularity: "hour" | "day";
  grossRevenueCents: number;
  validOrdersCount: number;
  averageTicketCents: number;
  canceledOrdersCount: number;
  canceledRevenueCents: number;
  revenueSeries: FinanceSeriesPointDTO[];
  revenueByCategory: FinanceCategoryMetricDTO[];
  topProducts: FinanceTopProductDTO[];
}

// --- Terminais de Ponta: Totem Cliente-Final & Cozinha KDS (Marco 5) ---------

export interface TerminalRuntimeInfoDTO {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  name: string;
  type: TerminalType;
  stationId: string | null;
  stationName: string | null;
  tableOrLabel: string | null;
  accessCode: string;
}

export interface TotemProductDTO extends ProductDTO {
  stationId: string | null;
}

export interface TotemMenuDTO {
  terminal: TerminalRuntimeInfoDTO;
  categories: CategoryDTO[];
  products: TotemProductDTO[];
  modifierGroups: ModifierGroupDTO[];
}

export interface KdsOrderItemDTO {
  id: string;
  productId: string | null;
  productName: string;
  unitPriceCents: number;
  quantity: number;
  notes: string | null;
  stationId: string | null;
  stationName: string | null;
}

export interface KdsOrderDTO {
  id: string;
  number: number;
  status: OrderStatus;
  channel: OrderChannel;
  customerName: string | null;
  notes: string | null;
  totalCents: number;
  items: KdsOrderItemDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface KdsQueueDTO {
  terminal: TerminalRuntimeInfoDTO;
  orders: KdsOrderDTO[];
}
