"use client";

import {
  ROLES,
  ROLE_LABELS,
  canManageTenantRole,
  type Role,
  type TeamMemberDTO,
} from "@trono/shared";
import { useMemo, useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/api";
import {
  useCreateTeamMember,
  useMe,
  useRemoveMember,
  useResetTeamMemberPassword,
  useTeamSummary,
  useUpdateTeamMember,
} from "@/lib/queries";
import { useTenant } from "@/lib/tenant-context";

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function TeamPage() {
  const { tenant, can } = useTenant();
  const me = useMe();
  const canRead = can("members:read");
  const canManage = can("members:manage");

  const summaryQuery = useTeamSummary(canRead);
  const updateMember = useUpdateTeamMember();
  const resetPassword = useResetTeamMemberPassword();
  const removeMember = useRemoveMember();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMemberDTO | null>(
    null,
  );
  const [credentialsModal, setCredentialsModal] = useState<{
    title: string;
    email: string;
    temporaryPassword: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const filteredMembers = useMemo(() => {
    const members = summaryQuery.data?.members ?? [];
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter === "ACTIVE" && !m.isActive) return false;
      if (statusFilter === "INACTIVE" && m.isActive) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
      );
    });
  }, [summaryQuery.data?.members, search, statusFilter]);

  if (!canRead) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil ({ROLE_LABELS[tenant.role]}) não possui permissão para
        acessar a gestão de equipe.
      </div>
    );
  }

  if (summaryQuery.isPending) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
        <div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
      </div>
    );
  }

  if (summaryQuery.isError) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        <p className="font-semibold">
          Erro ao carregar equipe: {errorMessage(summaryQuery.error)}
        </p>
        <button
          type="button"
          onClick={() => void summaryQuery.refetch()}
          className="mt-3 rounded-xl bg-[#0B1320] px-4 py-2 text-xs font-bold text-[#C5A059]"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const { members, limits } = summaryQuery.data;
  const currentUserId = me.data?.user.id ?? "";
  const manageableRoles = ROLES.filter((r) =>
    canManageTenantRole(tenant.role, r),
  );
  const atLimit = limits.usedDashboardUsers >= limits.maxDashboardUsers;
  const usagePct =
    limits.maxDashboardUsers > 0
      ? Math.min(
          100,
          Math.round(
            (limits.usedDashboardUsers / limits.maxDashboardUsers) * 100,
          ),
        )
      : 100;

  const activeCount = members.filter((m) => m.isActive).length;
  const inactiveCount = members.length - activeCount;

  async function handleToggleActive(member: TeamMemberDTO) {
    const label = member.isActive ? "desativar" : "reativar";
    if (
      !window.confirm(
        `Deseja ${label} o acesso de ${member.name} (${member.email})?`,
      )
    )
      return;
    setBanner(null);
    try {
      await updateMember.mutateAsync({
        id: member.id,
        input: { isActive: !member.isActive },
      });
      setBanner({
        type: "success",
        text: `Funcionário ${member.name} ${member.isActive ? "desativado" : "reativado"} com sucesso.`,
      });
    } catch (err) {
      setBanner({ type: "error", text: errorMessage(err) });
    }
  }

  async function handleReset(member: TeamMemberDTO) {
    if (
      !window.confirm(
        `Gerar nova senha temporária para ${member.name}? As sessões ativas serão encerradas.`,
      )
    ) {
      return;
    }
    setBanner(null);
    try {
      const res = await resetPassword.mutateAsync(member.id);
      setCopied(false);
      setCredentialsModal({
        title: `Nova senha temporária — ${member.name}`,
        email: res.email,
        temporaryPassword: res.temporaryPassword,
      });
    } catch (err) {
      setBanner({ type: "error", text: errorMessage(err) });
    }
  }

  async function handleRemove(member: TeamMemberDTO) {
    if (
      !window.confirm(
        `Remover ${member.name} do estabelecimento ${tenant.name}?`,
      )
    )
      return;
    setBanner(null);
    try {
      await removeMember.mutateAsync(member.id);
      setBanner({
        type: "success",
        text: `${member.name} removido da equipe.`,
      });
    } catch (err) {
      setBanner({ type: "error", text: errorMessage(err) });
    }
  }

  async function handleCopyCredentials() {
    if (!credentialsModal) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const text = [
      `Acesso TRONO — ${tenant.name}`,
      `Link de login: ${origin}/login`,
      `E-mail: ${credentialsModal.email}`,
      `Senha temporária: ${credentialsModal.temporaryPassword}`,
      "Obs.: No primeiro acesso, defina uma nova senha pessoal.",
    ].join("\n");
    const ok = await copyText(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">
            Equipe do Estabelecimento
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Cadastre gerentes e operadores com acesso controlado conforme o
            plano contratado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={summaryQuery.isFetching}
            onClick={() => void summaryQuery.refetch()}
            className="rounded-xl border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-xs font-bold text-[#0B1320] shadow-sm transition hover:border-[#C5A059] disabled:opacity-50"
          >
            {summaryQuery.isFetching ? "Atualizando..." : "Atualizar"}
          </button>

          {canManage && (
            <button
              type="button"
              disabled={atLimit}
              title={
                atLimit
                  ? `Limite do plano atingido (${limits.usedDashboardUsers}/${limits.maxDashboardUsers} usuários ativos)`
                  : "Cadastrar novo funcionário"
              }
              onClick={() => setCreateOpen(true)}
              className="rounded-xl bg-[#C5A059] px-4 py-2.5 text-sm font-extrabold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-50"
            >
              + Novo Funcionário
            </button>
          )}
        </div>
      </div>

      {/* Medidor do Plano */}
      <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#475467]">
              Usuários do Painel · Plano {limits.planName ?? "Atual"}
            </p>
            <p className="mt-1 text-xl font-extrabold text-[#0B1320] tabular-nums">
              {limits.usedDashboardUsers} / {limits.maxDashboardUsers}{" "}
              <span className="text-sm font-normal text-[#475467]">ativos</span>
            </p>
          </div>
          {atLimit && (
            <span className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
              {limits.exceeded
                ? "Acima do limite do plano atual — desative contas excedentes ou solicite upgrade."
                : "Limite de usuários do plano atingido. Fale com a TRONO para fazer upgrade."}
            </span>
          )}
        </div>
        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all ${
              limits.exceeded
                ? "bg-red-500"
                : atLimit
                  ? "bg-amber-500"
                  : "bg-[#C5A059]"
            }`}
            style={{ width: `${usagePct}%` }}
          />
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-bold underline"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Filtros + Busca */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E7EC] bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "ALL", label: `Todos (${members.length})` },
              { key: "ACTIVE", label: `Ativos (${activeCount})` },
              { key: "INACTIVE", label: `Inativos (${inactiveCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                statusFilter === tab.key
                  ? "bg-[#0B1320] text-[#C5A059]"
                  : "border border-[#D0D5DD] bg-white text-[#475467] hover:border-[#C5A059]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar funcionário por nome ou e-mail..."
          className="w-full rounded-xl border border-[#D0D5DD] bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#0B1320] outline-none focus:border-[#C5A059] focus:bg-white sm:w-72"
        />
      </div>

      {/* Tabela */}
      <div className="overflow-x-auto rounded-2xl border border-[#E4E7EC] bg-white shadow-sm">
        <table className="min-w-full divide-y divide-[#E4E7EC] text-left text-sm">
          <thead className="bg-[#F6F7F9] text-xs font-bold uppercase tracking-wider text-[#475467]">
            <tr>
              <th className="px-4 py-3.5">Funcionário</th>
              <th className="px-4 py-3.5">Papel</th>
              <th className="px-4 py-3.5">Status</th>
              {canManage && <th className="px-4 py-3.5 text-right">Ações</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7EC]">
            {filteredMembers.length === 0 ? (
              <tr>
                <td
                  colSpan={canManage ? 4 : 3}
                  className="px-4 py-10 text-center text-sm text-[#475467]"
                >
                  Nenhum funcionário encontrado neste filtro.
                </td>
              </tr>
            ) : (
              filteredMembers.map((m) => {
                const isSelf = m.userId === currentUserId;
                const canManageTarget =
                  canManage && canManageTenantRole(tenant.role, m.role);

                return (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-4">
                      <p className="font-bold text-[#0B1320]">
                        {m.name}
                        {isSelf && (
                          <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-[#475467]">
                            Você
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#475467]">{m.email}</p>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-block rounded-md px-2.5 py-1 text-xs font-bold ${
                          m.role === "CLIENT_OWNER"
                            ? "bg-[#0B1320] text-[#C5A059]"
                            : m.role === "CLIENT_MANAGER"
                              ? "bg-sky-100 text-sky-900"
                              : "bg-slate-100 text-[#0B1320]"
                        }`}
                      >
                        {ROLE_LABELS[m.role]}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          m.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {m.isActive ? "Ativo" : "Inativo"}
                      </span>
                      {m.mustChangePassword && (
                        <p className="mt-1 text-[11px] font-medium text-amber-700">
                          Aguardando troca de senha no 1º acesso
                        </p>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-4 text-right">
                        {canManageTarget ? (
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingMember(m)}
                              className="rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              disabled={resetPassword.isPending}
                              onClick={() => void handleReset(m)}
                              className="rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                            >
                              Resetar Senha
                            </button>
                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  disabled={updateMember.isPending}
                                  onClick={() => void handleToggleActive(m)}
                                  className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                                    m.isActive
                                      ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
                                      : "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                                  }`}
                                >
                                  {m.isActive ? "Desativar" : "Reativar"}
                                </button>
                                <button
                                  type="button"
                                  disabled={removeMember.isPending}
                                  onClick={() => void handleRemove(m)}
                                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                                >
                                  Remover
                                </button>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-[#475467]">
                            Protegido pela hierarquia
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Criar Funcionário */}
      {createOpen && (
        <CreateMemberModal
          allowedRoles={manageableRoles}
          onClose={() => setCreateOpen(false)}
          onCreated={(res) => {
            setCreateOpen(false);
            setCopied(false);
            setCredentialsModal({
              title: `Funcionário cadastrado — ${res.member.name}`,
              email: res.member.email,
              temporaryPassword: res.temporaryPassword,
            });
          }}
        />
      )}

      {/* Modal Editar Funcionário */}
      {editingMember && (
        <EditMemberModal
          member={editingMember}
          allowedRoles={manageableRoles}
          isSelf={editingMember.userId === currentUserId}
          onClose={() => setEditingMember(null)}
          onSaved={() => {
            setEditingMember(null);
            setBanner({
              type: "success",
              text: "Dados do funcionário atualizados.",
            });
          }}
        />
      )}

      {/* Modal Credenciais Copiáveis */}
      {credentialsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#C5A059]/40 bg-[#0B1320] p-6 text-white shadow-2xl">
            <h2 className="text-lg font-extrabold text-[#C5A059]">
              {credentialsModal.title}
            </h2>
            <p className="mt-2 text-xs text-slate-300">
              Envie esta senha temporária ao funcionário. No primeiro login ele
              será obrigado a criar uma senha pessoal.
            </p>
            <div className="mt-4 space-y-2 rounded-xl border border-[#23334D] bg-[#111C2E] p-4 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">E-mail</span>
                <code className="text-xs text-white">
                  {credentialsModal.email}
                </code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Senha temporária</span>
                <code className="font-bold text-[#C5A059]">
                  {credentialsModal.temporaryPassword}
                </code>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCredentials()}
                className="rounded-xl bg-[#C5A059] px-4 py-2 text-xs font-extrabold text-[#0B1320] hover:bg-[#B08D47]"
              >
                {copied ? "Copiado!" : "Copiar credenciais"}
              </button>
              <button
                type="button"
                onClick={() => setCredentialsModal(null)}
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

function CreateMemberModal({
  allowedRoles,
  onClose,
  onCreated,
}: {
  allowedRoles: Role[];
  onClose: () => void;
  onCreated: (res: {
    member: TeamMemberDTO;
    temporaryPassword: string;
  }) => void;
}) {
  const createMember = useCreateTeamMember();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>(
    allowedRoles.includes("CLIENT_STAFF")
      ? "CLIENT_STAFF"
      : (allowedRoles[0] ?? "CLIENT_STAFF"),
  );
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      const res = await createMember.mutateAsync({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        role,
        ...(password.trim() ? { password: password.trim() } : {}),
      });
      onCreated(res);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-2xl"
      >
        <h2 className="text-lg font-extrabold text-[#0B1320]">
          Novo Funcionário
        </h2>
        <p className="mt-1 text-xs text-[#475467]">
          A conta será criada vinculada a este estabelecimento com troca
          obrigatória de senha no 1º acesso.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">
              Nome completo *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">
              E-mail de acesso *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="operador@restaurante.com.br"
              className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">
              Nível de permissão *
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            >
              {allowedRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">
              Senha inicial (opcional — deixe em branco para gerar
              automaticamente)
            </label>
            <input
              type="text"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 font-mono text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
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
            disabled={createMember.isPending}
            className="rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-extrabold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
          >
            {createMember.isPending ? "Criando..." : "Criar acesso"}
          </button>
        </div>
      </form>
    </div>
  );
}

function EditMemberModal({
  member,
  allowedRoles,
  isSelf,
  onClose,
  onSaved,
}: {
  member: TeamMemberDTO;
  allowedRoles: Role[];
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const updateMember = useUpdateTeamMember();
  const [name, setName] = useState(member.name);
  const [role, setRole] = useState<Role>(member.role);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await updateMember.mutateAsync({
        id: member.id,
        input: {
          name: name.trim(),
          ...(isSelf ? {} : { role }),
        },
      });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-2xl"
      >
        <h2 className="text-lg font-extrabold text-[#0B1320]">
          Editar — {member.email}
        </h2>
        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">
              Nome
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          {!isSelf && (
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">
                Nível de permissão
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
              >
                {allowedRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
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
            disabled={updateMember.isPending}
            className="rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-extrabold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
          >
            {updateMember.isPending ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </div>
  );
}
