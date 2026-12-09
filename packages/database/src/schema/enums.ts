import { ORDER_CHANNELS, ORDER_STATUSES, ROLES } from '@trono/shared';
import { pgEnum } from 'drizzle-orm/pg-core';

/** Enums nativos do PostgreSQL, derivados das tuplas de @trono/shared. */
export const roleEnum = pgEnum('role', ROLES);
export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);
export const orderChannelEnum = pgEnum('order_channel', ORDER_CHANNELS);
