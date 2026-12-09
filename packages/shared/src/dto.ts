import type { OrderChannel, OrderStatus, Role } from './enums.js';

/**
 * Contratos de SAÍDA da API (JSON). Datas trafegam como string ISO-8601.
 * O dashboard tipa as respostas com estes tipos.
 */

export interface TenantDTO {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

/** Tenant + papel do usuário logado nele. */
export interface MyTenantDTO extends TenantDTO {
  role: Role;
}

export interface MeDTO {
  user: { id: string; name: string; email: string };
  tenants: MyTenantDTO[];
}

export interface MemberDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: Role;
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
}
