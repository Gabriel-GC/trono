"use client";

import {
  canPlatform,
  type AdminClientSummaryDTO,
  type AdminResetPasswordResponseDTO,
  type AdminUpdateClientInput,
  type TenantRole,
  type TenantStatus,
} from "@trono/shared";
import { useEffect, useState, type FormEvent } from "react";
import {
  CreateClientModal,
  copyToClipboard,
} from "@/components/admin/create-client-modal";
import {
  TENANT_STATUS_LABELS,
  formatDateTimeBR,
  formatMoneyBRL,
  useAdminClientDetail,
  useAdminClients,
  useAdminMe,
  useAdminPlans,
  useAdminResetClientPassword,
  useAdminRevokeClientTerminal,
  useAdminUpdateClient,
  useAdminUpdateClientStatus,
} from "@/lib/admin-queries";
import { errorMessage } from "@/lib/api";

const TENANT_ROLE_LABELS: Record<TenantRole, string> = {
  CLIENT_OWNER: "Proprietário",
  CLIENT_MANAGER: "Gerente",
  CLIENT_STAFF: "Operação",
};

function statusBadgeClass(status: TenantStatus): string {
  if (status === "ACTIVE") return "bg-emerald-100 text-emerald-800";
  if (status === "SUSPENDED") return "bg-amber-100 text-amber-800";
  return "bg-red-100 text-red-800";
}

export default function TronoAdminClientsPage() {
  const me = useAdminMe();
  const role = me.data?.user.platformRole ?? null;
  const canRead = canPlatform(role, "platform:tenants:read");
  const canManage = canPlatform(role, "platform:tenants:manage");
  const canSupport = canPlatform(role, "platform:tenants:support");
  const canReadPlans = canPlatform(role, "platform:plans:read");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [planFilter, setPlanFilter] = useState<string>("");

  const [createOpen, setCreateOpen] = useState(false);
  const [detailTenantId, setDetailTenantId] = useState<string | null>(null);
  const [statusModalClient, setStatusModalClient] =
    useState<AdminClientSummaryDTO | null>(null);
  const [resetResult, setResetResult] =
    useState<AdminResetPasswordResponseDTO | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);
  const [pageBanner, setPageBanner] = useState<string | null>(null);

  const filters = {
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(planFilter ? { planId: planFilter } : {}),
  };

  const clientsQuery = useAdminClients(filters);
  const plansQuery = useAdminPlans(canReadPlans);
  const resetPassword = useAdminResetClientPassword();

  if (!canRead) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil não possui permissão para visualizar Clientes-TRONO.
      </div>
    );
  }

  async function handleQuickResetOwnerPassword(client: AdminClientSummaryDTO) {
    const confirmed = window.confirm(
      `Gerar nova senha temporária para o proprietário de "${client.name}" (${client.ownerEmail ?? "dono"})? As sessões ativas serão encerradas.`,
    );
    if (!confirmed) return;

    try {
      const res = await resetPassword.mutateAsync({ tenantId: client.id });
      setResetResult(res);
      setCopiedReset(false);
    } catch (err) {
      setPageBanner(`Erro ao resetar senha: ${errorMessage(err)}`);
    }
  }

  async function handleCopyResetPassword() {
    if (!resetResult) return;
    const text = `E-mail: ${resetResult.email}\nNova senha temporária: ${resetResult.temporaryPassword}`;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedReset(true);
      setTimeout(() => setCopiedReset(false), 2500);
    }
  }

  const plans = plansQuery.data ?? [];
  const clients = clientsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">
            Clientes-TRONO
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Gerencie estabelecimentos, planos vinculados, limites de telas,
            reset de senhas e bloqueio em tempo real.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-xl bg-[#C5A059] px-4 py-2.5 text-sm font-bold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47]"
          >
            + Novo Cliente-TRONO
          </button>
        )}
      </div>

      {pageBanner && (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>{pageBanner}</span>
          <button
            type="button"
            onClick={() => setPageBanner(null)}
            className="text-xs font-bold underline"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Filtros */}
      <div className="grid gap-3 rounded-2xl border border-[#E4E7EC] bg-white p-4 shadow-sm sm:grid-cols-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, slug ou CNPJ..."
          className="rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
        >
          <option value="">Todos os status</option>
          <option value="ACTIVE">Ativo</option>
          <option value="SUSPENDED">Suspenso</option>
          <option value="BLOCKED">Bloqueado</option>
        </select>

        {canReadPlans ? (
          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
          >
            <option value="">Todos os planos</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="flex items-center text-xs text-[#475467]">
            Modo suporte: visualização de clientes, reset de senha e
            desvinculação de telas.
          </div>
        )}
      </div>

      {/* Tabela de Clientes */}
      {clientsQuery.isPending ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200"
            />
          ))}
        </div>
      ) : clientsQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          <p className="font-semibold">
            Erro ao carregar clientes: {errorMessage(clientsQuery.error)}
          </p>
          <button
            type="button"
            onClick={() => void clientsQuery.refetch()}
            className="mt-3 rounded-xl bg-[#0B1320] px-4 py-2 text-xs font-bold text-[#C5A059]"
          >
            Tentar novamente
          </button>
        </div>
      ) : clients.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E7EC] bg-white p-10 text-center text-sm text-[#475467]">
          Nenhum estabelecimento encontrado com os filtros informados.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E4E7EC] bg-white shadow-sm">
          <table className="min-w-full divide-y divide-[#E4E7EC] text-left text-sm">
            <thead className="bg-[#F6F7F9] text-xs font-bold uppercase tracking-wider text-[#475467]">
              <tr>
                <th className="px-4 py-3.5">Estabelecimento</th>
                <th className="px-4 py-3.5">Plano</th>
                <th className="px-4 py-3.5">Uso de Telas &amp; Painel</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC]">
              {clients.map((client) => {
                const consumerOver =
                  client.usage.consumerScreens >
                  client.usage.maxConsumerScreens;
                const kdsOver =
                  client.usage.kdsScreens > client.usage.maxKdsScreens;

                return (
                  <tr key={client.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-4">
                      <p className="font-bold text-[#0B1320]">{client.name}</p>
                      <p className="font-mono text-xs text-[#475467]">
                        {client.slug}
                      </p>
                      {client.ownerEmail && (
                        <p className="mt-0.5 text-xs text-[#475467]">
                          Dono: {client.ownerEmail}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-semibold text-[#0B1320]">
                        {client.planName ?? "Sem plano"}
                      </p>
                      {client.planPriceCents !== null && (
                        <p className="text-xs text-[#475467] tabular-nums">
                          {formatMoneyBRL(client.planPriceCents)}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-1.5 text-xs tabular-nums">
                        <span
                          className={`rounded-md px-2 py-0.5 font-semibold ${
                            consumerOver
                              ? "bg-red-100 text-red-800"
                              : "bg-slate-100 text-[#0B1320]"
                          }`}
                        >
                          Totens: {client.usage.consumerScreens}/
                          {client.usage.maxConsumerScreens}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 font-semibold ${
                            kdsOver
                              ? "bg-red-100 text-red-800"
                              : "bg-slate-100 text-[#0B1320]"
                          }`}
                        >
                          KDS: {client.usage.kdsScreens}/
                          {client.usage.maxKdsScreens}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[#475467]">
                          Painel: {client.usage.dashboardUsers}/
                          {client.usage.maxDashboardUsers}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${statusBadgeClass(
                          client.status,
                        )}`}
                      >
                        {TENANT_STATUS_LABELS[client.status]}
                      </span>
                      {client.statusReason && (
                        <p
                          className="mt-1 max-w-[200px] truncate text-xs text-red-700"
                          title={client.statusReason}
                        >
                          {client.statusReason}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-4 text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailTenantId(client.id)}
                          className="rounded-xl border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                        >
                          {canManage ? "Gerenciar" : "Detalhes"}
                        </button>

                        {canSupport && (
                          <button
                            type="button"
                            disabled={resetPassword.isPending}
                            onClick={() =>
                              void handleQuickResetOwnerPassword(client)
                            }
                            className="rounded-xl border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                          >
                            Resetar Senha
                          </button>
                        )}

                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setStatusModalClient(client)}
                            className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                              client.status === "ACTIVE"
                                ? "bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100"
                                : "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                            }`}
                          >
                            {client.status === "ACTIVE"
                              ? "Suspender / Bloquear"
                              : "Reativar"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {canManage && (
        <CreateClientModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          plans={plans}
        />
      )}

      {detailTenantId && (
        <ClientDetailModal
          tenantId={detailTenantId}
          plans={plans}
          canManage={canManage}
          canSupport={canSupport}
          onClose={() => setDetailTenantId(null)}
          onPasswordReset={(res) => {
            setResetResult(res);
            setCopiedReset(false);
          }}
        />
      )}

      {statusModalClient && canManage && (
        <ClientStatusModal
          client={statusModalClient}
          onClose={() => setStatusModalClient(null)}
        />
      )}

      {resetResult && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#C5A059]/40 bg-[#0B1320] p-6 text-white shadow-2xl">
            <h2 className="text-lg font-extrabold text-[#C5A059]">
              Nova Senha Temporária Gerada
            </h2>
            <p className="mt-2 text-xs text-slate-300">
              As sessões anteriores foram revogadas. No próximo acesso, o
              usuário será obrigado a definir uma nova senha.
            </p>
            <div className="mt-4 space-y-2 rounded-xl border border-[#23334D] bg-[#111C2E] p-4 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">E-mail</span>
                <code className="text-xs text-white">{resetResult.email}</code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Senha</span>
                <code className="font-bold text-[#C5A059]">
                  {resetResult.temporaryPassword}
                </code>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyResetPassword()}
                className="rounded-xl bg-[#C5A059] px-4 py-2 text-xs font-bold text-[#0B1320] hover:bg-[#B08D47]"
              >
                {copiedReset ? "Copiado!" : "Copiar credenciais"}
              </button>
              <button
                type="button"
                onClick={() => setResetResult(null)}
                className="rounded-xl border border-[#23334D] px-4 py-2 text-xs font-semibold text-slate-300 hover:border-[#C5A059]"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ClientStatusModal({
  client,
  onClose,
}: {
  client: AdminClientSummaryDTO;
  onClose: () => void;
}) {
  const updateStatus = useAdminUpdateClientStatus();
  const [nextStatus, setNextStatus] = useState<TenantStatus>(
    client.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
  );
  const [reason, setReason] = useState(client.statusReason ?? "");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (nextStatus !== "ACTIVE" && reason.trim().length < 3) {
      setError(
        "Informe um motivo claro para suspender ou bloquear o estabelecimento.",
      );
      return;
    }

    try {
      await updateStatus.mutateAsync({
        tenantId: client.id,
        input: {
          status: nextStatus,
          statusReason: nextStatus === "ACTIVE" ? null : reason.trim(),
        },
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-2xl"
      >
        <h2 className="text-lg font-extrabold text-[#0B1320]">
          Alterar Status — {client.name}
        </h2>
        <p className="mt-1 text-xs text-[#475467]">
          Suspender ou bloquear desconecta sessões ativas e envia bloqueio
          imediato via Socket.io para o painel e todas as telas do cliente.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">
              Novo Status
            </label>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as TenantStatus)}
              className="mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            >
              <option value="ACTIVE">Ativo (Liberar acesso)</option>
              <option value="SUSPENDED">
                Suspenso (Inadimplência / Pausa temporária)
              </option>
              <option value="BLOCKED">
                Bloqueado (Encerramento / Violação)
              </option>
            </select>
          </div>

          {nextStatus !== "ACTIVE" && (
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">
                Motivo obrigatório *
              </label>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex.: Fatura mensal em atraso há mais de 10 dias."
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
              />
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#D0D5DD] px-4 py-2 text-sm font-semibold text-[#475467]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={updateStatus.isPending}
            className={`rounded-xl px-4 py-2 text-sm font-bold text-white disabled:opacity-60 ${
              nextStatus === "ACTIVE"
                ? "bg-emerald-600 hover:bg-emerald-700"
                : "bg-red-600 hover:bg-red-700"
            }`}
          >
            {updateStatus.isPending ? "Aplicando..." : "Confirmar alteração"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ClientDetailModal({
  tenantId,
  plans,
  canManage,
  canSupport,
  onClose,
  onPasswordReset,
}: {
  tenantId: string;
  plans: {
    id: string;
    name: string;
    priceCents: number;
    maxConsumerScreens: number;
    maxKdsScreens: number;
  }[];
  canManage: boolean;
  canSupport: boolean;
  onClose: () => void;
  onPasswordReset: (res: AdminResetPasswordResponseDTO) => void;
}) {
  const detailQuery = useAdminClientDetail(tenantId);
  const updateClient = useAdminUpdateClient();
  const resetPassword = useAdminResetClientPassword();
  const revokeTerminal = useAdminRevokeClientTerminal();

  const [tab, setTab] = useState<"overview" | "users" | "terminals">(
    "overview",
  );
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [planId, setPlanId] = useState("");
  const [documentValue, setDocumentValue] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [customConsumer, setCustomConsumer] = useState("");
  const [customKds, setCustomKds] = useState("");
  const [kioskExitPin, setKioskExitPin] = useState("");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = detailQuery.data;
    if (!d) return;
    setName(d.name);
    setSlug(d.slug);
    setPlanId(d.planId ?? "");
    setDocumentValue(d.document ?? "");
    setContactPhone(d.contactPhone ?? "");
    setCustomConsumer(
      d.customMaxConsumerScreens !== null
        ? String(d.customMaxConsumerScreens)
        : "",
    );
    setCustomKds(
      d.customMaxKdsScreens !== null ? String(d.customMaxKdsScreens) : "",
    );
    setKioskExitPin("");
  }, [detailQuery.data]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaveMessage(null);
    setWarnings([]);

    const consumerNum =
      customConsumer.trim() === ""
        ? null
        : Number.parseInt(customConsumer.trim(), 10);
    const kdsNum =
      customKds.trim() === "" ? null : Number.parseInt(customKds.trim(), 10);

    const input: AdminUpdateClientInput = {
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      planId: planId || null,
      document: documentValue.trim() || null,
      contactPhone: contactPhone.trim() || null,
      customMaxConsumerScreens: consumerNum,
      customMaxKdsScreens: kdsNum,
      ...(kioskExitPin.trim() ? { kioskExitPin: kioskExitPin.trim() } : {}),
    };

    try {
      const res = await updateClient.mutateAsync({ tenantId, input });
      setSaveMessage("Dados do estabelecimento atualizados com sucesso.");
      setWarnings(res.warnings);
      setKioskExitPin("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleResetUser(userId: string, email: string) {
    if (!window.confirm(`Resetar a senha de ${email}?`)) return;
    try {
      const res = await resetPassword.mutateAsync({ tenantId, userId });
      onPasswordReset(res);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleRevokeTerminal(
    terminalId: string,
    terminalName: string,
  ) {
    if (
      !window.confirm(
        `Desvincular o dispositivo conectado em "${terminalName}"?`,
      )
    )
      return;
    try {
      await revokeTerminal.mutateAsync({ tenantId, terminalId });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const detail = detailQuery.data;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] pb-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#0B1320]">
              {detail ? detail.name : "Carregando cliente..."}
            </h2>
            {detail && (
              <p className="mt-1 text-xs text-[#475467]">
                Slug: <span className="font-mono">{detail.slug}</span> · Criado
                em {formatDateTimeBR(detail.createdAt)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#D0D5DD] px-3 py-1 text-xs font-semibold text-[#475467]"
          >
            Fechar
          </button>
        </div>

        {/* Abas */}
        <div className="mt-4 flex gap-2 border-b border-[#E4E7EC]">
          {[
            { key: "overview", label: "Dados & Plano" },
            { key: "users", label: `Usuários (${detail?.users.length ?? 0})` },
            {
              key: "terminals",
              label: `Telas / Terminais (${detail?.terminals.length ?? 0})`,
            },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as typeof tab)}
              className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                tab === t.key
                  ? "border-[#C5A059] text-[#0B1320]"
                  : "border-transparent text-[#475467] hover:text-[#0B1320]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {detailQuery.isPending ? (
          <div className="py-12 text-center text-sm text-[#475467]">
            Carregando informações...
          </div>
        ) : detailQuery.isError || !detail ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p className="font-semibold">
              Erro ao carregar detalhes: {errorMessage(detailQuery.error)}
            </p>
            <button
              type="button"
              onClick={() => void detailQuery.refetch()}
              className="mt-3 rounded-xl bg-[#0B1320] px-4 py-2 text-xs font-bold text-[#C5A059]"
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="mt-5">
            {error && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
            {saveMessage && (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                {saveMessage}
              </div>
            )}
            {warnings.length > 0 && (
              <div className="mb-4 space-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            )}

            {tab === "overview" && (
              <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Nome
                    </label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Slug
                    </label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Plano Vinculado
                    </label>
                    <select
                      disabled={!canManage}
                      value={planId}
                      onChange={(e) => setPlanId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                    >
                      <option value="">Sem plano</option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatMoneyBRL(p.priceCents)} (
                          {p.maxConsumerScreens} Totens / {p.maxKdsScreens} KDS)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      CNPJ / CPF
                    </label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={documentValue}
                      onChange={(e) => setDocumentValue(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Novo PIN Saída Kiosk (deixe vazio para manter)
                    </label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={kioskExitPin}
                      onChange={(e) => setKioskExitPin(e.target.value)}
                      placeholder="Manter atual"
                      className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Override Telas Cliente-Final (vazio = plano)
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={customConsumer}
                      onChange={(e) => setCustomConsumer(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm tabular-nums disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Override Telas KDS (vazio = plano)
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={customKds}
                      onChange={(e) => setCustomKds(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm tabular-nums disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {canManage && (
                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={updateClient.isPending}
                      className="rounded-xl bg-[#C5A059] px-5 py-2.5 text-sm font-bold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
                    >
                      {updateClient.isPending
                        ? "Salvando..."
                        : "Salvar alterações"}
                    </button>
                  </div>
                )}
              </form>
            )}

            {tab === "users" && (
              <div className="divide-y divide-[#E4E7EC] rounded-xl border border-[#E4E7EC]">
                {detail.users.length === 0 ? (
                  <p className="p-6 text-center text-sm text-[#475467]">
                    Nenhum usuário vinculado.
                  </p>
                ) : (
                  detail.users.map((u) => (
                    <div
                      key={u.membershipId}
                      className="flex flex-wrap items-center justify-between gap-3 p-4"
                    >
                      <div>
                        <p className="font-semibold text-[#0B1320]">
                          {u.name}{" "}
                          <span className="ml-1 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-[#475467]">
                            {TENANT_ROLE_LABELS[u.role]}
                          </span>
                        </p>
                        <p className="text-xs text-[#475467]">{u.email}</p>
                        {u.mustChangePassword && (
                          <p className="mt-0.5 text-[11px] font-semibold text-amber-700">
                            Aguardando troca de senha no próximo login
                          </p>
                        )}
                      </div>
                      {canSupport && (
                        <button
                          type="button"
                          disabled={resetPassword.isPending}
                          onClick={() =>
                            void handleResetUser(u.userId, u.email)
                          }
                          className="rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                        >
                          Resetar senha
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === "terminals" && (
              <div className="divide-y divide-[#E4E7EC] rounded-xl border border-[#E4E7EC]">
                {detail.terminals.length === 0 ? (
                  <p className="p-6 text-center text-sm text-[#475467]">
                    Nenhuma tela cadastrada por este estabelecimento.
                  </p>
                ) : (
                  detail.terminals.map((term) => (
                    <div
                      key={term.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-4"
                    >
                      <div>
                        <p className="font-semibold text-[#0B1320]">
                          {term.name}{" "}
                          <span className="ml-1 rounded bg-[#0B1320] px-2 py-0.5 text-[11px] font-bold text-[#C5A059]">
                            {term.type}
                          </span>
                          {!term.isActive && (
                            <span className="ml-1 rounded bg-slate-200 px-2 py-0.5 text-[11px] text-slate-600">
                              Inativa
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-[#475467]">
                          Código:{" "}
                          <strong className="font-mono">
                            {term.accessCode}
                          </strong>
                          {term.stationName
                            ? ` · Praça: ${term.stationName}`
                            : ""}
                          {term.tableOrLabel
                            ? ` · Rótulo: ${term.tableOrLabel}`
                            : ""}
                        </p>
                        <p className="text-xs text-[#475467]">
                          Status:{" "}
                          {term.activeDeviceId ? (
                            <span className="font-semibold text-emerald-700">
                              Pareado
                            </span>
                          ) : (
                            <span>Aguardando pareamento</span>
                          )}{" "}
                          · Último acesso: {formatDateTimeBR(term.lastSeenAt)}
                        </p>
                      </div>

                      {canSupport && term.activeDeviceId && (
                        <button
                          type="button"
                          disabled={revokeTerminal.isPending}
                          onClick={() =>
                            void handleRevokeTerminal(term.id, term.name)
                          }
                          className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                        >
                          Desvincular dispositivo
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
