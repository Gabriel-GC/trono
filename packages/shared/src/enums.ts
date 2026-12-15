/**
 * Enums de domínio do TRONO (Plataforma SaaS + Estabelecimentos + Terminais).
 *
 * Definidos como tuplas `as const` para servirem de fonte única da verdade:
 * - tipos TypeScript
 * - schemas Zod (`z.enum(...)`)
 * - enums nativos do PostgreSQL (`pgEnum(...)` em @trono/database)
 */

/** Escopo principal de uma conta de usuário. */
export const USER_SCOPES = ['PLATFORM', 'TENANT'] as const;
export type UserScope = (typeof USER_SCOPES)[number];

/** Escopo do ator em registros de auditoria (`audit_logs`). */
export const ACTOR_SCOPES = ['PLATFORM', 'TENANT', 'SYSTEM'] as const;
export type ActorScope = (typeof ACTOR_SCOPES)[number];

/** Papéis internos da equipe TRONO (`user.scope === 'PLATFORM'`). */
export const PLATFORM_ROLES = ['TRONO_OWNER', 'TRONO_ADMIN', 'TRONO_SUPPORT', 'TRONO_CONTENT'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  TRONO_OWNER: 'Proprietário TRONO',
  TRONO_ADMIN: 'Administrador TRONO',
  TRONO_SUPPORT: 'Suporte TRONO',
  TRONO_CONTENT: 'Conteúdo TRONO',
};

/** Papéis de um usuário dentro de um estabelecimento (`membership.role`). */
export const TENANT_ROLES = ['CLIENT_OWNER', 'CLIENT_MANAGER', 'CLIENT_STAFF'] as const;
export type TenantRole = (typeof TENANT_ROLES)[number];

export const TENANT_ROLE_LABELS: Record<TenantRole, string> = {
  CLIENT_OWNER: 'Proprietário',
  CLIENT_MANAGER: 'Gerente',
  CLIENT_STAFF: 'Operação / Cozinha',
};

// Aliases de compatibilidade com código existente da Sprint 1.
export const ROLES = TENANT_ROLES;
export type Role = TenantRole;
export const ROLE_LABELS = TENANT_ROLE_LABELS;

/** Status operacional/financeiro do estabelecimento na plataforma TRONO. */
export const TENANT_STATUSES = ['ACTIVE', 'SUSPENDED', 'BLOCKED'] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const TENANT_STATUS_LABELS: Record<TenantStatus, string> = {
  ACTIVE: 'Ativo',
  SUSPENDED: 'Suspenso',
  BLOCKED: 'Bloqueado',
};

/** Ciclos de cobrança dos planos SaaS. */
export const BILLING_CYCLES = ['MONTHLY', 'YEARLY'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  MONTHLY: 'Mensal',
  YEARLY: 'Anual',
};

/** Tipos de terminais dedicados (telas pareadas). */
export const TERMINAL_TYPES = ['CONSUMER', 'KDS'] as const;
export type TerminalType = (typeof TERMINAL_TYPES)[number];

export const TERMINAL_TYPE_LABELS: Record<TerminalType, string> = {
  CONSUMER: 'Totem / Autoatendimento',
  KDS: 'Tela de Cozinha (KDS)',
};

/** Status de atendimento de leads captados no site institucional. */
export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'CONVERTED', 'ARCHIVED'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  NEW: 'Novo',
  CONTACTED: 'Em contato',
  CONVERTED: 'Convertido',
  ARCHIVED: 'Arquivado',
};

/** Chaves das seções estruturadas do CMS do site institucional (`site_content`). */
export const SITE_SECTION_KEYS = ['hero', 'about', 'features', 'contact', 'footer'] as const;
export type SiteSectionKey = (typeof SITE_SECTION_KEYS)[number];

/** Ciclo de vida de um pedido. */
export const ORDER_STATUSES = ['PENDING', 'PREPARING', 'READY', 'DELIVERED', 'CANCELED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pendente',
  PREPARING: 'Em preparo',
  READY: 'Pronto',
  DELIVERED: 'Entregue',
  CANCELED: 'Cancelado',
};

/** Status em que o pedido ainda está "em aberto" (aparece no board ativo). */
export const ACTIVE_ORDER_STATUSES = ['PENDING', 'PREPARING', 'READY'] as const satisfies readonly OrderStatus[];

/** Canal de origem do pedido. */
export const ORDER_CHANNELS = ['COUNTER', 'KIOSK', 'TABLE', 'ONLINE'] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  COUNTER: 'Balcão',
  KIOSK: 'Totem',
  TABLE: 'Mesa',
  ONLINE: 'Online',
};
