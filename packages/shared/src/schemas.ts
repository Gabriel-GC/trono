import { z } from "zod";
import {
  ACTOR_SCOPES,
  BILLING_CYCLES,
  LEAD_STATUSES,
  ORDER_CHANNELS,
  ORDER_STATUSES,
  PLATFORM_ROLES,
  TENANT_ROLES,
  TENANT_STATUSES,
  TERMINAL_TYPES,
  USER_SCOPES,
} from "./enums.js";

/**
 * Schemas Zod de ENTRADA (payloads aceitos pela API).
 * Usados na validação do servidor e nos formulários do dashboard.
 */

export const idSchema = z.uuid();
export const slugSchema = z
  .string()
  .trim()
  .min(3)
  .max(48)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use apenas letras minúsculas, números e hífens",
  );

/** Preço em centavos (inteiro, >= 0, até R$ 100.000,00). */
export const priceCentsSchema = z.number().int().min(0).max(10_000_000);

/** PIN numérico/curto para terminais e saída do modo Kiosk (4 a 12 dígitos/caracteres). */
export const pinSchema = z
  .string()
  .trim()
  .min(4, "O PIN deve ter ao menos 4 caracteres")
  .max(12, "O PIN deve ter no máximo 12 caracteres")
  .regex(/^[0-9A-Za-z]+$/, "Use apenas letras e números no PIN");

/** Código curto de pareamento de terminal (ex.: DEMO-T01). Normalizado em maiúsculas. */
export const accessCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(4)
  .max(24)
  .regex(
    /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/,
    "Use apenas letras, números e hífens no código de acesso",
  );

export const userScopeSchema = z.enum(USER_SCOPES);
export const actorScopeSchema = z.enum(ACTOR_SCOPES);
export const platformRoleSchema = z.enum(PLATFORM_ROLES);
export const tenantRoleSchema = z.enum(TENANT_ROLES);
export const tenantStatusSchema = z.enum(TENANT_STATUSES);
export const billingCycleSchema = z.enum(BILLING_CYCLES);
export const terminalTypeSchema = z.enum(TERMINAL_TYPES);
export const leadStatusSchema = z.enum(LEAD_STATUSES);

// Alias de compatibilidade com a Sprint 1
export const roleSchema = tenantRoleSchema;

// --- Planos SaaS -------------------------------------------------------------
export const createPlanSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema,
  description: z.string().trim().min(4).max(400),
  priceCents: priceCentsSchema,
  billingCycle: billingCycleSchema.default("MONTHLY"),
  maxDashboardUsers: z.number().int().min(1).max(1_000),
  maxConsumerScreens: z.number().int().min(0).max(10_000),
  maxKdsScreens: z.number().int().min(0).max(1_000),
  featuresJson: z.array(z.string().trim().min(2).max(160)).max(30).default([]),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export type CreatePlanInput = z.input<typeof createPlanSchema>;

export const updatePlanSchema = createPlanSchema.partial();
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

// --- Tenant ------------------------------------------------------------------
export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema,
  planId: idSchema.nullish(),
  document: z.string().trim().max(32).nullish(),
  contactPhone: z.string().trim().max(32).nullish(),
  customMaxConsumerScreens: z.number().int().min(0).max(10_000).nullish(),
  customMaxKdsScreens: z.number().int().min(0).max(1_000).nullish(),
});
export type CreateTenantInput = z.infer<typeof createTenantSchema>;

export const updateTenantSchema = createTenantSchema.partial();
export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;

export const updateTenantStatusSchema = z.object({
  status: tenantStatusSchema,
  statusReason: z.string().trim().max(300).nullish(),
});
export type UpdateTenantStatusInput = z.infer<typeof updateTenantStatusSchema>;

// --- Terminais (Totem / KDS) -------------------------------------------------
export const createTerminalSchema = z.object({
  name: z.string().trim().min(2).max(80),
  type: terminalTypeSchema,
  stationId: idSchema.nullish(),
  tableOrLabel: z.string().trim().max(60).nullish(),
  accessCode: accessCodeSchema,
  pin: pinSchema,
  isActive: z.boolean().default(true),
});
export type CreateTerminalInput = z.input<typeof createTerminalSchema>;

export const updateTerminalSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  stationId: idSchema.nullish(),
  tableOrLabel: z.string().trim().max(60).nullish(),
  accessCode: accessCodeSchema.optional(),
  pin: pinSchema.optional(),
  isActive: z.boolean().optional(),
});
export type UpdateTerminalInput = z.infer<typeof updateTerminalSchema>;

export const authenticateTerminalSchema = z.object({
  accessCode: accessCodeSchema,
  pin: pinSchema,
  deviceId: z.string().trim().min(6).max(128),
});
export type AuthenticateTerminalInput = z.infer<
  typeof authenticateTerminalSchema
>;

export const verifyExitPinSchema = z.object({
  pin: pinSchema,
});
export type VerifyExitPinInput = z.infer<typeof verifyExitPinSchema>;

// --- Leads (Site Institucional) ----------------------------------------------
export const createLeadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  businessName: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase(),
  phone: z.string().trim().min(8).max(32),
  interestedPlanId: idSchema.nullish(),
  message: z.string().trim().max(1_000).nullish(),
});
export type CreateLeadInput = z.infer<typeof createLeadSchema>;

export const updateLeadStatusSchema = z.object({
  status: leadStatusSchema,
});
export type UpdateLeadStatusInput = z.infer<typeof updateLeadStatusSchema>;

// --- Auditoria ---------------------------------------------------------------
export const recordAuditLogSchema = z.object({
  actorUserId: z.string().trim().min(1).nullish(),
  actorScope: actorScopeSchema,
  targetTenantId: idSchema.nullish(),
  action: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Z0-9_]+$/),
  metadataJson: z.record(z.string(), z.unknown()).default({}),
  ipAddress: z.string().trim().max(64).nullish(),
});
export type RecordAuditLogInput = z.input<typeof recordAuditLogSchema>;

// --- Membros -----------------------------------------------------------------
export const addMemberSchema = z.object({
  email: z.email().trim().toLowerCase(),
  role: tenantRoleSchema,
});
export type AddMemberInput = z.infer<typeof addMemberSchema>;

export const updateMemberSchema = z.object({ role: tenantRoleSchema });
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

// --- Categorias --------------------------------------------------------------
export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  stationId: idSchema.nullish(),
  position: z.number().int().min(0).max(10_000).default(0),
  isActive: z.boolean().default(true),
});
export type CreateCategoryInput = z.input<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  stationId: idSchema.nullish(),
  position: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

// --- Produtos ----------------------------------------------------------------
export const createProductSchema = z.object({
  categoryId: idSchema,
  stationId: idSchema.nullish(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullish(),
  priceCents: priceCentsSchema,
  isAvailable: z.boolean().default(true),
  position: z.number().int().min(0).max(10_000).default(0),
  modifierGroupIds: z.array(idSchema).max(20).optional(),
});
export type CreateProductInput = z.input<typeof createProductSchema>;

export const updateProductSchema = z.object({
  categoryId: idSchema.optional(),
  stationId: idSchema.nullish(),
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).nullish(),
  priceCents: priceCentsSchema.optional(),
  isAvailable: z.boolean().optional(),
  position: z.number().int().min(0).max(10_000).optional(),
  modifierGroupIds: z.array(idSchema).max(20).optional(),
});
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

// --- Complementos & Adicionais (Modifier Groups / Modifiers) -----------------
export const createModifierGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    minSelect: z.number().int().min(0).max(50).default(0),
    maxSelect: z.number().int().min(1).max(50).default(1),
    isActive: z.boolean().default(true),
    position: z.number().int().min(0).max(10_000).default(0),
  })
  .refine((data) => data.maxSelect >= data.minSelect, {
    message: "O máximo de escolhas deve ser maior ou igual ao mínimo",
    path: ["maxSelect"],
  });
export type CreateModifierGroupInput = z.input<
  typeof createModifierGroupSchema
>;

export const updateModifierGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    minSelect: z.number().int().min(0).max(50).optional(),
    maxSelect: z.number().int().min(1).max(50).optional(),
    isActive: z.boolean().optional(),
    position: z.number().int().min(0).max(10_000).optional(),
  })
  .refine(
    (data) =>
      data.minSelect === undefined ||
      data.maxSelect === undefined ||
      data.maxSelect >= data.minSelect,
    {
      message: "O máximo de escolhas deve ser maior ou igual ao mínimo",
      path: ["maxSelect"],
    },
  );
export type UpdateModifierGroupInput = z.infer<
  typeof updateModifierGroupSchema
>;

export const createModifierSchema = z.object({
  name: z.string().trim().min(1).max(80),
  priceCents: priceCentsSchema.default(0),
  isAvailable: z.boolean().default(true),
  position: z.number().int().min(0).max(10_000).default(0),
});
export type CreateModifierInput = z.input<typeof createModifierSchema>;

export const updateModifierSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  priceCents: priceCentsSchema.optional(),
  isAvailable: z.boolean().optional(),
  position: z.number().int().min(0).max(10_000).optional(),
});
export type UpdateModifierInput = z.infer<typeof updateModifierSchema>;

export const setProductModifierGroupsSchema = z.object({
  modifierGroupIds: z.array(idSchema).max(20),
});
export type SetProductModifierGroupsInput = z.infer<
  typeof setProductModifierGroupsSchema
>;

// --- Pedidos -----------------------------------------------------------------
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export const orderChannelSchema = z.enum(ORDER_CHANNELS);

export const orderItemInputSchema = z.object({
  productId: idSchema,
  quantity: z.number().int().min(1).max(99),
  notes: z.string().trim().max(200).nullish(),
  modifierIds: z.array(idSchema).max(30).optional(),
});
export type OrderItemInput = z.input<typeof orderItemInputSchema>;

export const createOrderSchema = z.object({
  channel: orderChannelSchema.default("COUNTER"),
  customerName: z.string().trim().max(80).nullish(),
  notes: z.string().trim().max(500).nullish(),
  items: z
    .array(orderItemInputSchema)
    .min(1, "O pedido precisa de ao menos 1 item")
    .max(100),
});
export type CreateOrderInput = z.input<typeof createOrderSchema>;

export const updateOrderStatusSchema = z.object({ status: orderStatusSchema });
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

export const listOrdersQuerySchema = z.object({
  /** Lista separada por vírgula, ex.: "PENDING,PREPARING". */
  status: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").filter(Boolean) : undefined))
    .pipe(z.array(orderStatusSchema).optional()),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

// --- Backoffice Master TRONO (`/api/admin/*`) --------------------------------

export const adminListClientsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: tenantStatusSchema.optional(),
  planId: idSchema.optional(),
});
export type AdminListClientsQuery = z.infer<typeof adminListClientsQuerySchema>;

export const adminCreateClientSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema,
  planId: idSchema,
  document: z.string().trim().max(32).nullish(),
  contactPhone: z.string().trim().max(32).nullish(),
  kioskExitPin: pinSchema.optional(),
  customMaxConsumerScreens: z.number().int().min(0).max(10_000).nullish(),
  customMaxKdsScreens: z.number().int().min(0).max(1_000).nullish(),
  ownerName: z.string().trim().min(2).max(120),
  ownerEmail: z.email().trim().toLowerCase(),
  ownerPassword: z.string().min(8).max(128).optional(),
  createDefaultStation: z.boolean().default(true),
  leadId: idSchema.nullish(),
});
export type AdminCreateClientInput = z.input<typeof adminCreateClientSchema>;

export const adminUpdateClientSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  slug: slugSchema.optional(),
  planId: idSchema.nullish(),
  document: z.string().trim().max(32).nullish(),
  contactPhone: z.string().trim().max(32).nullish(),
  kioskExitPin: pinSchema.optional(),
  customMaxConsumerScreens: z.number().int().min(0).max(10_000).nullish(),
  customMaxKdsScreens: z.number().int().min(0).max(1_000).nullish(),
});
export type AdminUpdateClientInput = z.infer<typeof adminUpdateClientSchema>;

export const adminResetClientPasswordSchema = z.object({
  userId: z.string().trim().min(1).optional(),
});
export type AdminResetClientPasswordInput = z.infer<
  typeof adminResetClientPasswordSchema
>;

export const adminCreatePlatformUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase(),
  platformRole: platformRoleSchema,
  password: z.string().min(8).max(128).optional(),
});
export type AdminCreatePlatformUserInput = z.infer<
  typeof adminCreatePlatformUserSchema
>;

export const adminUpdatePlatformUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  platformRole: platformRoleSchema.optional(),
  isActive: z.boolean().optional(),
});
export type AdminUpdatePlatformUserInput = z.infer<
  typeof adminUpdatePlatformUserSchema
>;

export const adminListLeadsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: leadStatusSchema.optional(),
});
export type AdminListLeadsQuery = z.infer<typeof adminListLeadsQuerySchema>;

export const adminListAuditQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  actorUserId: z.string().trim().max(128).optional(),
  targetTenantId: idSchema.optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminListAuditQuery = z.infer<typeof adminListAuditQuerySchema>;

// --- Área do Cliente-TRONO (Marco 4) -----------------------------------------

export const forceChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Informe sua senha atual"),
  newPassword: z
    .string()
    .min(8, "A nova senha deve ter no mínimo 8 caracteres")
    .max(128),
});
export type ForceChangePasswordInput = z.infer<
  typeof forceChangePasswordSchema
>;

export const updateKioskExitPinSchema = z.object({
  pin: pinSchema,
});
export type UpdateKioskExitPinInput = z.infer<typeof updateKioskExitPinSchema>;

export const createStationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  position: z.number().int().min(0).max(10_000).default(0),
});
export type CreateStationInput = z.input<typeof createStationSchema>;

export const updateStationSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  position: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateStationInput = z.infer<typeof updateStationSchema>;

export const createTeamMemberSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase(),
  role: tenantRoleSchema,
  password: z.string().min(8).max(128).optional(),
});
export type CreateTeamMemberInput = z.input<typeof createTeamMemberSchema>;

export const updateTeamMemberSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: tenantRoleSchema.optional(),
  isActive: z.boolean().optional(),
});
export type UpdateTeamMemberInput = z.infer<typeof updateTeamMemberSchema>;

export const createScreenSchema = z.object({
  name: z.string().trim().min(2).max(80),
  type: terminalTypeSchema,
  stationId: idSchema.nullish(),
  tableOrLabel: z.string().trim().max(60).nullish(),
  accessCode: accessCodeSchema.optional(),
  pin: pinSchema,
  isActive: z.boolean().default(true),
});
export type CreateScreenInput = z.input<typeof createScreenSchema>;

export const toggleProductAvailabilitySchema = z.object({
  isAvailable: z.boolean(),
});
export type ToggleProductAvailabilityInput = z.infer<
  typeof toggleProductAvailabilitySchema
>;

export const menuImportFileSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  /** Conteúdo do arquivo `.xlsx` ou `.csv` codificado em base64 (máx. ~5 MB). */
  fileBase64: z.string().min(1).max(7_500_000),
});
export type MenuImportFileInput = z.infer<typeof menuImportFileSchema>;

export const menuImportCommitRowSchema = z.object({
  categoryName: z.string().trim().min(1).max(80),
  productName: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullish(),
  priceCents: priceCentsSchema,
  stationName: z.string().trim().max(80).nullish(),
  isAvailable: z.boolean().default(true),
});

export const menuImportCommitSchema = z.object({
  createMissingCategoriesAndStations: z.boolean().default(true),
  rows: z.array(menuImportCommitRowSchema).min(1).max(500),
  skippedErrors: z.number().int().min(0).default(0),
});
export type MenuImportCommitInput = z.input<typeof menuImportCommitSchema>;

export const financeDateQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use o formato YYYY-MM-DD")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use o formato YYYY-MM-DD")
    .optional(),
});
export type FinanceDateQuery = z.infer<typeof financeDateQuerySchema>;

// --- Terminais de Ponta: Totem & KDS (Marco 5) -------------------------------

export const totemCreateOrderSchema = z.object({
  customerName: z.string().trim().max(80).nullish(),
  notes: z.string().trim().max(300).nullish(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
  items: z
    .array(orderItemInputSchema)
    .min(1, "Adicione ao menos um item ao pedido")
    .max(50),
});
export type TotemCreateOrderInput = z.input<typeof totemCreateOrderSchema>;

export const kdsUpdateOrderStatusSchema = z.object({
  status: z.enum(["PREPARING", "READY", "DELIVERED"]),
});
export type KdsUpdateOrderStatusInput = z.infer<
  typeof kdsUpdateOrderStatusSchema
>;
