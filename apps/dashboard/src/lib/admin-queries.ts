"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AdminAuditLogListDTO,
  AdminClientDetailDTO,
  AdminClientSummaryDTO,
  AdminCreateClientInput,
  AdminCreateClientResponseDTO,
  AdminCreatePlatformUserInput,
  AdminCreatePlatformUserResponseDTO,
  AdminLeadDTO,
  AdminOverviewDTO,
  AdminPlanDTO,
  AdminPlatformUserDTO,
  AdminResetPasswordResponseDTO,
  AdminSiteContentItemDTO,
  AdminUpdateClientInput,
  AdminUpdateClientResponseDTO,
  AdminUpdatePlatformUserInput,
  CreatePlanInput,
  LeadStatus,
  PlatformRole,
  SiteContentMap,
  SiteSectionKey,
  TenantStatus,
  TerminalDTO,
  UpdatePlanInput,
  UpdateTenantStatusInput,
  MeDTO,
} from "@trono/shared";
import { api } from "./api";

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  TRONO_OWNER: "Dono TRONO",
  TRONO_ADMIN: "Admin TRONO",
  TRONO_SUPPORT: "Suporte TRONO",
  TRONO_CONTENT: "Conteúdo / CMS",
};

export const TENANT_STATUS_LABELS: Record<TenantStatus, string> = {
  ACTIVE: "Ativo",
  SUSPENDED: "Suspenso",
  BLOCKED: "Bloqueado",
};

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  NEW: "Novo",
  CONTACTED: "Contatado",
  CONVERTED: "Convertido",
  ARCHIVED: "Arquivado",
};

export function formatMoneyBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

export function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export function slugifyText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** Converte entrada monetária pt-BR ("149,90", "149.90", "R$ 1.299,50") para centavos inteiros. */
export function parseMoneyToCents(raw: string): number | null {
  const cleaned = raw.replace(/[R$\s]/g, "").trim();
  if (!cleaned) return null;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [wholePart, fracPart = ""] = normalized.split(".");
  const whole = Number.parseInt(wholePart ?? "0", 10);
  const cents = Number.parseInt(fracPart.padEnd(2, "0").slice(0, 2), 10);
  if (!Number.isFinite(whole) || !Number.isFinite(cents)) return null;
  return whole * 100 + cents;
}

export function centsToInputBRL(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export const adminQk = {
  me: ["admin", "me"] as const,
  overview: ["admin", "overview"] as const,
  clientsRoot: ["admin", "clients"] as const,
  clients: (filters: { q?: string; status?: string; planId?: string }) =>
    ["admin", "clients", filters] as const,
  clientDetail: (tenantId: string) => ["admin", "client", tenantId] as const,
  team: ["admin", "team"] as const,
  plans: ["admin", "plans"] as const,
  cms: ["admin", "cms"] as const,
  leadsRoot: ["admin", "leads"] as const,
  leads: (filters: { q?: string; status?: string }) =>
    ["admin", "leads", filters] as const,
  audit: (filters: Record<string, string | number | undefined>) =>
    ["admin", "audit", filters] as const,
};

function toQueryString(
  params: Record<string, string | number | undefined>,
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && String(v).trim() !== "") {
      sp.set(k, String(v).trim());
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

// --- Visão Geral -------------------------------------------------------------
export function useAdminOverview(enabled = true) {
  return useQuery({
    queryKey: adminQk.overview,
    queryFn: () => api<AdminOverviewDTO>("/api/admin/overview"),
    enabled,
  });
}

// --- Clientes-TRONO ----------------------------------------------------------
export function useAdminClients(
  filters: { q?: string; status?: string; planId?: string } = {},
) {
  return useQuery({
    queryKey: adminQk.clients(filters),
    queryFn: () =>
      api<AdminClientSummaryDTO[]>(
        `/api/admin/clients${toQueryString(filters)}`,
      ),
  });
}

export function useAdminClientDetail(tenantId: string | null) {
  return useQuery({
    queryKey: adminQk.clientDetail(tenantId ?? ""),
    queryFn: () => api<AdminClientDetailDTO>(`/api/admin/clients/${tenantId}`),
    enabled: Boolean(tenantId),
  });
}

export function useAdminCreateClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCreateClientInput) =>
      api<AdminCreateClientResponseDTO>("/api/admin/clients", {
        method: "POST",
        body: input,
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminQk.clientsRoot }),
        qc.invalidateQueries({ queryKey: adminQk.leadsRoot }),
        qc.invalidateQueries({ queryKey: adminQk.overview }),
        qc.invalidateQueries({ queryKey: adminQk.plans }),
      ]);
    },
  });
}

export function useAdminUpdateClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      tenantId,
      input,
    }: {
      tenantId: string;
      input: AdminUpdateClientInput;
    }) =>
      api<AdminUpdateClientResponseDTO>(`/api/admin/clients/${tenantId}`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: async (_, vars) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminQk.clientsRoot }),
        qc.invalidateQueries({ queryKey: adminQk.clientDetail(vars.tenantId) }),
        qc.invalidateQueries({ queryKey: adminQk.overview }),
        qc.invalidateQueries({ queryKey: adminQk.plans }),
      ]);
    },
  });
}

export function useAdminUpdateClientStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      tenantId,
      input,
    }: {
      tenantId: string;
      input: UpdateTenantStatusInput;
    }) =>
      api<AdminClientSummaryDTO>(`/api/admin/clients/${tenantId}/status`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: async (_, vars) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminQk.clientsRoot }),
        qc.invalidateQueries({ queryKey: adminQk.clientDetail(vars.tenantId) }),
        qc.invalidateQueries({ queryKey: adminQk.overview }),
      ]);
    },
  });
}

export function useAdminResetClientPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tenantId, userId }: { tenantId: string; userId?: string }) =>
      api<AdminResetPasswordResponseDTO>(
        `/api/admin/clients/${tenantId}/reset-password`,
        {
          method: "POST",
          body: userId ? { userId } : {},
        },
      ),
    onSuccess: async (_, vars) => {
      await qc.invalidateQueries({
        queryKey: adminQk.clientDetail(vars.tenantId),
      });
    },
  });
}

export function useAdminRevokeClientTerminal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      tenantId,
      terminalId,
    }: {
      tenantId: string;
      terminalId: string;
    }) =>
      api<TerminalDTO>(
        `/api/admin/clients/${tenantId}/terminals/${terminalId}/revoke`,
        {
          method: "POST",
        },
      ),
    onSuccess: async (_, vars) => {
      await qc.invalidateQueries({
        queryKey: adminQk.clientDetail(vars.tenantId),
      });
    },
  });
}

// --- Equipe Interna TRONO ----------------------------------------------------
export function useAdminTeam() {
  return useQuery({
    queryKey: adminQk.team,
    queryFn: () => api<AdminPlatformUserDTO[]>("/api/admin/team"),
  });
}

export function useAdminCreatePlatformUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCreatePlatformUserInput) =>
      api<AdminCreatePlatformUserResponseDTO>("/api/admin/team", {
        method: "POST",
        body: input,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminQk.team }),
  });
}

export function useAdminUpdatePlatformUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: AdminUpdatePlatformUserInput;
    }) =>
      api<AdminPlatformUserDTO>(`/api/admin/team/${userId}`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminQk.team }),
  });
}

export function useAdminResetPlatformUserPassword() {
  return useMutation({
    mutationFn: (userId: string) =>
      api<AdminResetPasswordResponseDTO>(
        `/api/admin/team/${userId}/reset-password`,
        {
          method: "POST",
        },
      ),
  });
}

// --- Planos e Preços ---------------------------------------------------------
export function useAdminPlans(enabled = true) {
  return useQuery({
    queryKey: adminQk.plans,
    queryFn: () => api<AdminPlanDTO[]>("/api/admin/plans"),
    enabled,
  });
}

export function useAdminCreatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePlanInput) =>
      api<AdminPlanDTO>("/api/admin/plans", { method: "POST", body: input }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminQk.plans }),
        qc.invalidateQueries({ queryKey: ["public-site"] }),
      ]);
    },
  });
}

export function useAdminUpdatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      planId,
      input,
    }: {
      planId: string;
      input: UpdatePlanInput;
    }) =>
      api<AdminPlanDTO>(`/api/admin/plans/${planId}`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminQk.plans }),
        qc.invalidateQueries({ queryKey: adminQk.overview }),
        qc.invalidateQueries({ queryKey: ["public-site"] }),
      ]);
    },
  });
}

export function useAdminDeletePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) =>
      api<void>(`/api/admin/plans/${planId}`, { method: "DELETE" }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminQk.plans }),
        qc.invalidateQueries({ queryKey: ["public-site"] }),
      ]);
    },
  });
}

// --- CMS do Site Institucional -----------------------------------------------
export function useAdminCms() {
  return useQuery({
    queryKey: adminQk.cms,
    queryFn: () => api<AdminSiteContentItemDTO[]>("/api/admin/cms"),
  });
}

export type UpdateCmsInput = {
  [K in SiteSectionKey]: { sectionKey: K; contentJson: SiteContentMap[K] };
}[SiteSectionKey];

export function useAdminUpdateCms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sectionKey, contentJson }: UpdateCmsInput) =>
      api<AdminSiteContentItemDTO>(`/api/admin/cms/${sectionKey}`, {
        method: "PUT",
        body: { contentJson },
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminQk.cms }),
        qc.invalidateQueries({ queryKey: ["public-site"] }),
      ]);
    },
  });
}

// --- Leads -------------------------------------------------------------------
export function useAdminLeads(filters: { q?: string; status?: string } = {}) {
  return useQuery({
    queryKey: adminQk.leads(filters),
    queryFn: () =>
      api<AdminLeadDTO[]>(`/api/admin/leads${toQueryString(filters)}`),
  });
}

export function useAdminUpdateLeadStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, status }: { leadId: string; status: LeadStatus }) =>
      api<AdminLeadDTO>(`/api/admin/leads/${leadId}/status`, {
        method: "PATCH",
        body: { status },
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminQk.leadsRoot }),
        qc.invalidateQueries({ queryKey: adminQk.overview }),
      ]);
    },
  });
}

// --- Auditoria ---------------------------------------------------------------
export function useAdminAudit(filters: {
  action?: string;
  actorUserId?: string;
  targetTenantId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}) {
  return useQuery({
    queryKey: adminQk.audit(filters),
    queryFn: () =>
      api<AdminAuditLogListDTO>(`/api/admin/audit${toQueryString(filters)}`),
  });
}

export function useAdminMe() {
  return useQuery({
    queryKey: adminQk.me,
    queryFn: () => api<MeDTO>("/api/admin/me"),
    retry: false,
  });
}
