import type { Role } from './enums.js';

/**
 * Matriz de permissões (RBAC) por tenant.
 *
 * A API é a fonte da verdade: todas as rotas verificam `can()` no servidor.
 * O dashboard usa a mesma matriz apenas para esconder ações na interface.
 */
export const PERMISSIONS = {
  'tenant:read': ['OWNER', 'MANAGER', 'KITCHEN'],
  'tenant:update': ['OWNER'],
  'members:read': ['OWNER', 'MANAGER'],
  'members:manage': ['OWNER'],
  'menu:read': ['OWNER', 'MANAGER', 'KITCHEN'],
  'menu:manage': ['OWNER', 'MANAGER'],
  'orders:read': ['OWNER', 'MANAGER', 'KITCHEN'],
  'orders:create': ['OWNER', 'MANAGER'],
  'orders:update-status': ['OWNER', 'MANAGER', 'KITCHEN'],
  'orders:cancel': ['OWNER', 'MANAGER'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
