import type { PlatformRole, TenantRole } from './enums.js';

/**
 * Matriz de permissões (RBAC) por estabelecimento (escopo `TENANT`).
 *
 * A API é a fonte da verdade: todas as rotas verificam `can()` / `requireTenantRole()`
 * no servidor. O dashboard usa a mesma matriz apenas para esconder ações na interface.
 */
export const PERMISSIONS = {
  'tenant:read': ['CLIENT_OWNER', 'CLIENT_MANAGER', 'CLIENT_STAFF'],
  'tenant:update': ['CLIENT_OWNER'],
  'kiosk-pin:manage': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
  'members:read': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
  'members:manage': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
  'terminals:read': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
  'terminals:manage': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
  'menu:read': ['CLIENT_OWNER', 'CLIENT_MANAGER', 'CLIENT_STAFF'],
  'menu:toggle-availability': ['CLIENT_OWNER', 'CLIENT_MANAGER', 'CLIENT_STAFF'],
  'menu:manage': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
  'finance:read': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
  'orders:read': ['CLIENT_OWNER', 'CLIENT_MANAGER', 'CLIENT_STAFF'],
  'orders:create': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
  'orders:update-status': ['CLIENT_OWNER', 'CLIENT_MANAGER', 'CLIENT_STAFF'],
  'orders:cancel': ['CLIENT_OWNER', 'CLIENT_MANAGER'],
} as const satisfies Record<string, readonly TenantRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: TenantRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly TenantRole[]).includes(role);
}

export function hasTenantRole(
  role: TenantRole | null | undefined,
  allowedRoles: readonly TenantRole[],
): role is TenantRole {
  return Boolean(role && allowedRoles.includes(role));
}

/**
 * Define se um papel do estabelecimento pode gerenciar outro papel:
 * - `CLIENT_OWNER`: gerencia todos os papéis da loja (respeitando trava do último dono ativo).
 * - `CLIENT_MANAGER`: gerencia apenas `CLIENT_STAFF`.
 */
export function canManageTenantRole(
  actorRole: TenantRole | null | undefined,
  targetRole: TenantRole,
): boolean {
  if (!actorRole) return false;
  if (actorRole === 'CLIENT_OWNER') return true;
  if (actorRole === 'CLIENT_MANAGER') return targetRole === 'CLIENT_STAFF';
  return false;
}

/**
 * Hierarquia e permissões internas da plataforma TRONO (`user.scope === 'PLATFORM'`).
 */
export const PLATFORM_ROLE_RANK: Record<PlatformRole, number> = {
  TRONO_OWNER: 100,
  TRONO_ADMIN: 80,
  TRONO_SUPPORT: 50,
  TRONO_CONTENT: 30,
};

export const PLATFORM_PERMISSIONS = {
  'platform:tenants:read': ['TRONO_OWNER', 'TRONO_ADMIN', 'TRONO_SUPPORT'],
  'platform:tenants:manage': ['TRONO_OWNER', 'TRONO_ADMIN'],
  'platform:tenants:support': ['TRONO_OWNER', 'TRONO_ADMIN', 'TRONO_SUPPORT'],
  'platform:plans:read': ['TRONO_OWNER', 'TRONO_ADMIN'],
  'platform:plans:manage': ['TRONO_OWNER'],
  'platform:leads:read': ['TRONO_OWNER', 'TRONO_ADMIN', 'TRONO_SUPPORT'],
  'platform:leads:manage': ['TRONO_OWNER', 'TRONO_ADMIN', 'TRONO_SUPPORT'],
  'platform:site:read': ['TRONO_OWNER', 'TRONO_ADMIN', 'TRONO_CONTENT'],
  'platform:site:manage': ['TRONO_OWNER', 'TRONO_ADMIN', 'TRONO_CONTENT'],
  'platform:users:read': ['TRONO_OWNER', 'TRONO_ADMIN'],
  'platform:users:manage': ['TRONO_OWNER', 'TRONO_ADMIN'],
  'platform:audit:read': ['TRONO_OWNER', 'TRONO_ADMIN'],
} as const satisfies Record<string, readonly PlatformRole[]>;

export type PlatformPermission = keyof typeof PLATFORM_PERMISSIONS;

export function canPlatform(role: PlatformRole | null | undefined, permission: PlatformPermission): boolean {
  if (!role) return false;
  return (PLATFORM_PERMISSIONS[permission] as readonly PlatformRole[]).includes(role);
}

export function hasPlatformRole(
  role: PlatformRole | null | undefined,
  allowedRoles: readonly PlatformRole[],
): role is PlatformRole {
  return Boolean(role && allowedRoles.includes(role));
}

export function canManagePlatformRole(actorRole: PlatformRole | null | undefined, targetRole: PlatformRole): boolean {
  if (!actorRole) return false;
  if (actorRole === 'TRONO_OWNER') return true;
  if (actorRole === 'TRONO_ADMIN') {
    return PLATFORM_ROLE_RANK[targetRole] < PLATFORM_ROLE_RANK[actorRole];
  }
  return false;
}