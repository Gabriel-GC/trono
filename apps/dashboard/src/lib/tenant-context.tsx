'use client';

import { can, type MyTenantDTO, type Permission } from '@trono/shared';
import { createContext, useContext } from 'react';

export interface TenantContextValue {
  tenant: MyTenantDTO;
  tenants: MyTenantDTO[];
  switchTenant: (tenantId: string) => void;
  /** Atalho para `can(tenant.role, permission)` — apenas para UI; a API revalida. */
  can: (permission: Permission) => boolean;
}

export const TenantContext = createContext<TenantContextValue | null>(null);

export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant deve ser usado dentro de <TenantProvider> (área autenticada).');
  return ctx;
}

export const ACTIVE_TENANT_STORAGE_KEY = 'trono:active-tenant';

export function buildTenantContext(
  tenants: MyTenantDTO[],
  activeId: string | null,
  switchTenant: (id: string) => void,
): TenantContextValue | null {
  const tenant = tenants.find((t) => t.id === activeId) ?? tenants[0];
  if (!tenant) return null;
  return { tenant, tenants, switchTenant, can: (p) => can(tenant.role, p) };
}
