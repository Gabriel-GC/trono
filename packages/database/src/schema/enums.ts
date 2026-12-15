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
} from '@trono/shared';
import { pgEnum } from 'drizzle-orm/pg-core';

/** Enums nativos do PostgreSQL, derivados das tuplas de @trono/shared. */
export const userScopeEnum = pgEnum('user_scope', USER_SCOPES);
export const actorScopeEnum = pgEnum('actor_scope', ACTOR_SCOPES);
export const platformRoleEnum = pgEnum('platform_role', PLATFORM_ROLES);
export const tenantRoleEnum = pgEnum('tenant_role', TENANT_ROLES);
export const tenantStatusEnum = pgEnum('tenant_status', TENANT_STATUSES);
export const billingCycleEnum = pgEnum('billing_cycle', BILLING_CYCLES);
export const terminalTypeEnum = pgEnum('terminal_type', TERMINAL_TYPES);
export const leadStatusEnum = pgEnum('lead_status', LEAD_STATUSES);
export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);
export const orderChannelEnum = pgEnum('order_channel', ORDER_CHANNELS);
