'use client';

import type {
  AddMemberInput,
  CategoryDTO,
  CreateCategoryInput,
  CreateOrderInput,
  CreateProductInput,
  CreateTenantInput,
  MeDTO,
  MemberDTO,
  MyTenantDTO,
  OrderDTO,
  OrderStatus,
  ProductDTO,
  Role,
  UpdateCategoryInput,
  UpdateProductInput,
} from '@trono/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useTenant } from './tenant-context';

/** Chaves de cache centralizadas (sempre escopadas por tenant). */
export const qk = {
  me: ['me'] as const,
  orders: (tenantId: string) => ['orders', tenantId] as const,
  ordersByStatus: (tenantId: string, statuses: readonly OrderStatus[]) =>
    ['orders', tenantId, statuses.join(',')] as const,
  categories: (tenantId: string) => ['categories', tenantId] as const,
  products: (tenantId: string) => ['products', tenantId] as const,
  members: (tenantId: string) => ['members', tenantId] as const,
};

// --- Sessão / tenants ---------------------------------------------------------
export function useAdminMe() {
  return useQuery({ queryKey: qk.me, queryFn: () => api<MeDTO>('/me'), retry: false });
}

export function useCreateTenant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTenantInput) => api<MyTenantDTO>('/tenants', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.me }),
  });
}

// --- Pedidos ------------------------------------------------------------------
export function useOrders(statuses: readonly OrderStatus[], limit = 100) {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.ordersByStatus(tenant.id, statuses),
    queryFn: () => api<OrderDTO[]>(`/orders?status=${statuses.join(',')}&limit=${limit}`, { tenantId: tenant.id }),
  });
}

export function useCreateOrder() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateOrderInput) =>
      api<OrderDTO>('/orders', { method: 'POST', body: input, tenantId: tenant.id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orders(tenant.id) }),
  });
}

export function useUpdateOrderStatus() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) =>
      api<OrderDTO>(`/orders/${id}/status`, { method: 'PATCH', body: { status }, tenantId: tenant.id }),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.orders(tenant.id) }),
  });
}

// --- Cardápio -----------------------------------------------------------------
export function useCategories() {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.categories(tenant.id),
    queryFn: () => api<CategoryDTO[]>('/categories', { tenantId: tenant.id }),
  });
}

export function useProducts() {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.products(tenant.id),
    queryFn: () => api<ProductDTO[]>('/products', { tenantId: tenant.id }),
  });
}

function useMenuMutation<TVars, TResult>(fn: (vars: TVars, tenantId: string) => Promise<TResult>) {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: TVars) => fn(vars, tenant.id),
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.categories(tenant.id) }),
        qc.invalidateQueries({ queryKey: qk.products(tenant.id) }),
      ]);
    },
  });
}

export const useCreateCategory = () =>
  useMenuMutation((input: CreateCategoryInput, tenantId) =>
    api<CategoryDTO>('/categories', { method: 'POST', body: input, tenantId }),
  );
export const useUpdateCategory = () =>
  useMenuMutation(({ id, ...input }: UpdateCategoryInput & { id: string }, tenantId) =>
    api<CategoryDTO>(`/categories/${id}`, { method: 'PATCH', body: input, tenantId }),
  );
export const useDeleteCategory = () =>
  useMenuMutation((id: string, tenantId) => api<void>(`/categories/${id}`, { method: 'DELETE', tenantId }));

export const useCreateProduct = () =>
  useMenuMutation((input: CreateProductInput, tenantId) =>
    api<ProductDTO>('/products', { method: 'POST', body: input, tenantId }),
  );
export const useUpdateProduct = () =>
  useMenuMutation(({ id, ...input }: UpdateProductInput & { id: string }, tenantId) =>
    api<ProductDTO>(`/products/${id}`, { method: 'PATCH', body: input, tenantId }),
  );
export const useDeleteProduct = () =>
  useMenuMutation((id: string, tenantId) => api<void>(`/products/${id}`, { method: 'DELETE', tenantId }));

// --- Equipe -------------------------------------------------------------------
export function useMembers() {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.members(tenant.id),
    queryFn: () => api<MemberDTO[]>('/members', { tenantId: tenant.id }),
  });
}

function useMemberMutation<TVars, TResult>(fn: (vars: TVars, tenantId: string) => Promise<TResult>) {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: TVars) => fn(vars, tenant.id),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.members(tenant.id) }),
  });
}

export const useAddMember = () =>
  useMemberMutation((input: AddMemberInput, tenantId) =>
    api<MemberDTO>('/members', { method: 'POST', body: input, tenantId }),
  );
export const useUpdateMemberRole = () =>
  useMemberMutation(({ id, role }: { id: string; role: Role }, tenantId) =>
    api<MemberDTO>(`/members/${id}`, { method: 'PATCH', body: { role }, tenantId }),
  );
export const useRemoveMember = () =>
  useMemberMutation((id: string, tenantId) => api<void>(`/members/${id}`, { method: 'DELETE', tenantId }));
