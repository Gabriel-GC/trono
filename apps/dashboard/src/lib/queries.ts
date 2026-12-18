"use client";

import type {
  AddMemberInput,
  CategoryDTO,
  CreateCategoryInput,
  CreateOrderInput,
  CreateProductInput,
  CreateScreenInput,
  CreateScreenResponseDTO,
  CreateStationInput,
  CreateTeamMemberInput,
  CreateTeamMemberResponseDTO,
  CreateTenantInput,
  FinanceSummaryDTO,
  ForceChangePasswordInput,
  MeDTO,
  MemberDTO,
  MenuImportCommitInput,
  MenuImportCommitResponseDTO,
  MenuImportFileInput,
  MenuImportPreviewDTO,
  MyTenantDTO,
  OrderDTO,
  OrderStatus,
  ProductDTO,
  ResetTeamMemberPasswordResponseDTO,
  Role,
  ScreensSummaryDTO,
  StationDTO,
  TeamMemberDTO,
  TeamSummaryDTO,
  TerminalDTO,
  UpdateCategoryInput,
  UpdateKioskExitPinInput,
  UpdateProductInput,
  UpdateTeamMemberInput,
  UpdateTerminalInput,
} from "@trono/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { useTenant } from "./tenant-context";

/** Chaves de cache centralizadas (sempre escopadas por tenant). */
export const qk = {
  me: ["me"] as const,
  orders: (tenantId: string) => ["orders", tenantId] as const,
  ordersByStatus: (tenantId: string, statuses: readonly OrderStatus[]) =>
    ["orders", tenantId, statuses.join(",")] as const,
  stations: (tenantId: string) => ["stations", tenantId] as const,
  categories: (tenantId: string) => ["categories", tenantId] as const,
  products: (tenantId: string) => ["products", tenantId] as const,
  members: (tenantId: string) => ["members", tenantId] as const,
  teamSummary: (tenantId: string) => ["team-summary", tenantId] as const,
  screensSummary: (tenantId: string) => ["screens-summary", tenantId] as const,
  financeRoot: (tenantId: string) => ["finance", tenantId] as const,
  financeSummary: (tenantId: string, from: string, to: string) =>
    ["finance", tenantId, from, to] as const,
};

// --- Sessão / tenants ---------------------------------------------------------
export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: () => api<MeDTO>("/me"),
    retry: false,
  });
}

export function useForceChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ForceChangePasswordInput) =>
      api<{ ok: true }>("/me/change-password", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.me }),
  });
}

export function useCreateTenant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTenantInput) =>
      api<MyTenantDTO>("/tenants", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.me }),
  });
}

export function useUpdateKioskExitPin() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateKioskExitPinInput) =>
      api<{ ok: true }>("/tenant/kiosk-pin", {
        method: "PATCH",
        body: input,
        tenantId: tenant.id,
      }),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: qk.screensSummary(tenant.id) }),
  });
}

// --- Pedidos ------------------------------------------------------------------
export function useOrders(statuses: readonly OrderStatus[], limit = 100) {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.ordersByStatus(tenant.id, statuses),
    queryFn: () =>
      api<OrderDTO[]>(`/orders?status=${statuses.join(",")}&limit=${limit}`, {
        tenantId: tenant.id,
      }),
  });
}

export function useCreateOrder() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateOrderInput) =>
      api<OrderDTO>("/orders", {
        method: "POST",
        body: input,
        tenantId: tenant.id,
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.orders(tenant.id) }),
        qc.invalidateQueries({ queryKey: qk.financeRoot(tenant.id) }),
      ]);
    },
  });
}

export function useUpdateOrderStatus() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) =>
      api<OrderDTO>(`/orders/${id}/status`, {
        method: "PATCH",
        body: { status },
        tenantId: tenant.id,
      }),
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.orders(tenant.id) }),
        qc.invalidateQueries({ queryKey: qk.financeRoot(tenant.id) }),
      ]);
    },
  });
}

// --- Praças & Cardápio --------------------------------------------------------
export function useStations() {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.stations(tenant.id),
    queryFn: () => api<StationDTO[]>("/stations", { tenantId: tenant.id }),
  });
}

export function useCreateStation() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateStationInput) =>
      api<StationDTO>("/stations", {
        method: "POST",
        body: input,
        tenantId: tenant.id,
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.stations(tenant.id) }),
        qc.invalidateQueries({ queryKey: qk.screensSummary(tenant.id) }),
      ]);
    },
  });
}

export function useCategories() {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.categories(tenant.id),
    queryFn: () => api<CategoryDTO[]>("/categories", { tenantId: tenant.id }),
  });
}

export function useProducts() {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.products(tenant.id),
    queryFn: () => api<ProductDTO[]>("/products", { tenantId: tenant.id }),
  });
}

function useMenuMutation<TVars, TResult>(
  fn: (vars: TVars, tenantId: string) => Promise<TResult>,
) {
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
    api<CategoryDTO>("/categories", { method: "POST", body: input, tenantId }),
  );
export const useUpdateCategory = () =>
  useMenuMutation(
    ({ id, ...input }: UpdateCategoryInput & { id: string }, tenantId) =>
      api<CategoryDTO>(`/categories/${id}`, {
        method: "PATCH",
        body: input,
        tenantId,
      }),
  );
export const useDeleteCategory = () =>
  useMenuMutation((id: string, tenantId) =>
    api<void>(`/categories/${id}`, { method: "DELETE", tenantId }),
  );

export const useCreateProduct = () =>
  useMenuMutation((input: CreateProductInput, tenantId) =>
    api<ProductDTO>("/products", { method: "POST", body: input, tenantId }),
  );
export const useUpdateProduct = () =>
  useMenuMutation(
    ({ id, ...input }: UpdateProductInput & { id: string }, tenantId) =>
      api<ProductDTO>(`/products/${id}`, {
        method: "PATCH",
        body: input,
        tenantId,
      }),
  );
export const useToggleProductAvailability = () =>
  useMenuMutation(
    ({ id, isAvailable }: { id: string; isAvailable: boolean }, tenantId) =>
      api<ProductDTO>(`/products/${id}/availability`, {
        method: "PATCH",
        body: { isAvailable },
        tenantId,
      }),
  );
export const useDeleteProduct = () =>
  useMenuMutation((id: string, tenantId) =>
    api<void>(`/products/${id}`, { method: "DELETE", tenantId }),
  );

export function useMenuImportPreview() {
  const { tenant } = useTenant();
  return useMutation({
    mutationFn: (input: MenuImportFileInput) =>
      api<MenuImportPreviewDTO>("/menu/import/preview", {
        method: "POST",
        body: input,
        tenantId: tenant.id,
      }),
  });
}

export function useMenuImportCommit() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: MenuImportCommitInput) =>
      api<MenuImportCommitResponseDTO>("/menu/import/commit", {
        method: "POST",
        body: input,
        tenantId: tenant.id,
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.categories(tenant.id) }),
        qc.invalidateQueries({ queryKey: qk.products(tenant.id) }),
        qc.invalidateQueries({ queryKey: qk.stations(tenant.id) }),
        qc.invalidateQueries({ queryKey: qk.screensSummary(tenant.id) }),
      ]);
    },
  });
}

// --- Equipe -------------------------------------------------------------------
export function useMembers() {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.members(tenant.id),
    queryFn: () => api<MemberDTO[]>("/members", { tenantId: tenant.id }),
  });
}

export function useTeamSummary(enabled = true) {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.teamSummary(tenant.id),
    queryFn: () =>
      api<TeamSummaryDTO>("/members/summary", { tenantId: tenant.id }),
    enabled,
  });
}

function useMemberMutation<TVars, TResult>(
  fn: (vars: TVars, tenantId: string) => Promise<TResult>,
) {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: TVars) => fn(vars, tenant.id),
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.members(tenant.id) }),
        qc.invalidateQueries({ queryKey: qk.teamSummary(tenant.id) }),
      ]);
    },
  });
}

export const useAddMember = () =>
  useMemberMutation((input: AddMemberInput, tenantId) =>
    api<MemberDTO>("/members", { method: "POST", body: input, tenantId }),
  );
export const useCreateTeamMember = () =>
  useMemberMutation((input: CreateTeamMemberInput, tenantId) =>
    api<CreateTeamMemberResponseDTO>("/members/create", {
      method: "POST",
      body: input,
      tenantId,
    }),
  );
export const useUpdateTeamMember = () =>
  useMemberMutation(
    ({ id, input }: { id: string; input: UpdateTeamMemberInput }, tenantId) =>
      api<TeamMemberDTO>(`/members/${id}`, {
        method: "PATCH",
        body: input,
        tenantId,
      }),
  );
export const useResetTeamMemberPassword = () =>
  useMemberMutation((id: string, tenantId) =>
    api<ResetTeamMemberPasswordResponseDTO>(`/members/${id}/reset-password`, {
      method: "POST",
      tenantId,
    }),
  );
export const useUpdateMemberRole = () =>
  useMemberMutation(({ id, role }: { id: string; role: Role }, tenantId) =>
    api<TeamMemberDTO>(`/members/${id}`, {
      method: "PATCH",
      body: { role },
      tenantId,
    }),
  );
export const useRemoveMember = () =>
  useMemberMutation((id: string, tenantId) =>
    api<void>(`/members/${id}`, { method: "DELETE", tenantId }),
  );

// --- Telas / Terminais --------------------------------------------------------
export function useScreensSummary(enabled = true) {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.screensSummary(tenant.id),
    queryFn: () =>
      api<ScreensSummaryDTO>("/api/terminals/summary", { tenantId: tenant.id }),
    enabled,
  });
}

function useScreenMutation<TVars, TResult>(
  fn: (vars: TVars, tenantId: string) => Promise<TResult>,
) {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: TVars) => fn(vars, tenant.id),
    onSettled: () =>
      qc.invalidateQueries({ queryKey: qk.screensSummary(tenant.id) }),
  });
}

export const useCreateScreen = () =>
  useScreenMutation((input: CreateScreenInput, tenantId) =>
    api<CreateScreenResponseDTO>("/api/terminals", {
      method: "POST",
      body: input,
      tenantId,
    }),
  );
export const useUpdateScreen = () =>
  useScreenMutation(
    ({ id, input }: { id: string; input: UpdateTerminalInput }, tenantId) =>
      api<TerminalDTO>(`/api/terminals/${id}`, {
        method: "PATCH",
        body: input,
        tenantId,
      }),
  );
export const useRevokeScreen = () =>
  useScreenMutation((id: string, tenantId) =>
    api<TerminalDTO>(`/api/terminals/${id}/revoke`, {
      method: "POST",
      tenantId,
    }),
  );
export const useDeleteScreen = () =>
  useScreenMutation((id: string, tenantId) =>
    api<void>(`/api/terminals/${id}`, { method: "DELETE", tenantId }),
  );

// --- Financeiro ---------------------------------------------------------------
export function useFinanceSummary(from: string, to: string, enabled = true) {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: qk.financeSummary(tenant.id, from, to),
    queryFn: () =>
      api<FinanceSummaryDTO>(
        `/finance/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        { tenantId: tenant.id },
      ),
    enabled: enabled && Boolean(from) && Boolean(to),
  });
}

// --- Grupos de Acompanhamentos / Complementos --------------------------------
export interface ModifierOptionInput {
  id?: string;
  name: string;
  priceCents: number;
  isAvailable?: boolean;
  position?: number;
}

export interface ModifierGroupPayload {
  id?: string;
  name: string;
  description?: string | null;
  minSelect?: number;
  maxSelect?: number;
  isRequired?: boolean;
  isActive?: boolean;
  position?: number;
  productIds?: string[];
  modifiers?: ModifierOptionInput[];
}

export function useModifierGroups() {
  const { tenant } = useTenant();
  return useQuery({
    queryKey: ["modifier-groups", tenant.id] as const,
    queryFn: () =>
      api<ModifierGroupPayload[]>("/modifier-groups", { tenantId: tenant.id }),
    retry: false,
  });
}

export function useSaveModifierGroup() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ModifierGroupPayload) =>
      input.id
        ? api<ModifierGroupPayload>(`/modifier-groups/${input.id}`, {
            method: "PATCH",
            body: input,
            tenantId: tenant.id,
          })
        : api<ModifierGroupPayload>("/modifier-groups", {
            method: "POST",
            body: input,
            tenantId: tenant.id,
          }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["modifier-groups", tenant.id] }),
        qc.invalidateQueries({ queryKey: qk.products(tenant.id) }),
      ]);
    },
  });
}

export function useDeleteModifierGroup() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<void>(`/modifier-groups/${id}`, {
        method: "DELETE",
        tenantId: tenant.id,
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["modifier-groups", tenant.id] }),
        qc.invalidateQueries({ queryKey: qk.products(tenant.id) }),
      ]);
    },
  });
}
