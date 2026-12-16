'use client';

import {
  PLATFORM_ROLES,
  canManagePlatformRole,
  canPlatform,
  type AdminCreatePlatformUserInput,
  type AdminPlatformUserDTO,
  type PlatformRole,
} from '@trono/shared';
import { useState, type FormEvent } from 'react';
import { copyToClipboard } from '@/components/admin/create-client-modal';
import {
  PLATFORM_ROLE_LABELS,
  formatDateTimeBR,
  useAdminCreatePlatformUser,
  useAdminMe,
  useAdminResetPlatformUserPassword,
  useAdminTeam,
  useAdminUpdatePlatformUser,
} from '@/lib/admin-queries';
import { errorMessage } from '@/lib/api';

function roleBadgeClass(role: PlatformRole): string {
  switch (role) {
    case 'TRONO_OWNER':
      return 'bg-[#0B1320] text-[#C5A059]';
    case 'TRONO_ADMIN':
      return 'bg-sky-100 text-sky-900';
    case 'TRONO_SUPPORT':
      return 'bg-amber-100 text-amber-900';
    case 'TRONO_CONTENT':
      return 'bg-slate-200 text-slate-800';
  }
}

export default function TronoAdminTeamPage() {
  const me = useAdminMe();
  const role = me.data?.user.platformRole ?? null;
  const userId = me.data?.user.id ?? '';

  if (!canPlatform(role, 'platform:users:read') || !role) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil não possui permissão para visualizar ou gerenciar a equipe interna TRONO.
      </div>
    );
  }

  return <TeamContent actorRole={role} actorUserId={userId} />;
}

function TeamContent({ actorRole, actorUserId }: { actorRole: PlatformRole; actorUserId: string }) {
  const teamQuery = useAdminTeam();
  const updateUser = useAdminUpdatePlatformUser();
  const resetPassword = useAdminResetPlatformUserPassword();

  const manageableRoles = PLATFORM_ROLES.filter((r) => canManagePlatformRole(actorRole, r));
  const canCreateAny = canPlatform(actorRole, 'platform:users:manage') && manageableRoles.length > 0;

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminPlatformUserDTO | null>(null);
  const [credentialsModal, setCredentialsModal] = useState<{
    title: string;
    email: string;
    temporaryPassword: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function handleToggleActive(target: AdminPlatformUserDTO) {
    if (target.id === actorUserId) return;
    const actionLabel = target.isActive ? 'desativar' : 'reativar';
    if (!window.confirm(`Deseja ${actionLabel} o acesso de ${target.name} (${target.email})?`)) return;

    setBanner(null);
    try {
      await updateUser.mutateAsync({
        userId: target.id,
        input: { isActive: !target.isActive },
      });
      setBanner({
        type: 'success',
        text: `Usuário ${target.name} ${target.isActive ? 'desativado' : 'reativado'} com sucesso.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: errorMessage(err) });
    }
  }

  async function handleReset(target: AdminPlatformUserDTO) {
    if (
      !window.confirm(
        `Gerar nova senha temporária para ${target.name} (${target.email})? As sessões ativas serão encerradas.`,
      )
    ) {
      return;
    }

    setBanner(null);
    try {
      const res = await resetPassword.mutateAsync(target.id);
      setCopied(false);
      setCredentialsModal({
        title: `Nova senha temporária — ${target.name}`,
        email: res.email,
        temporaryPassword: res.temporaryPassword,
      });
    } catch (err) {
      setBanner({ type: 'error', text: errorMessage(err) });
    }
  }

  async function handleCopyModal() {
    if (!credentialsModal) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const text = [
      'Acesso Corporativo TRONO Master',
      `Link: ${origin}/trono-admin/login`,
      `E-mail: ${credentialsModal.email}`,
      `Senha temporária: ${credentialsModal.temporaryPassword}`,
    ].join('\n');
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  const users = teamQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">Equipe Interna TRONO</h1>
          <p className="mt-1 text-sm text-[#475467]">
            Controle hierárquico de administradores, suporte e editores de conteúdo da plataforma.
          </p>
        </div>

        {canCreateAny && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-[#C5A059] px-4 py-2.5 text-sm font-bold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47]"
          >
            + Novo Funcionário TRONO
          </button>
        )}
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs font-bold underline">
            Fechar
          </button>
        </div>
      )}

      {teamQuery.isPending ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />
          ))}
        </div>
      ) : teamQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Erro ao carregar equipe: {errorMessage(teamQuery.error)}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E4E7EC] bg-white shadow-sm">
          <table className="min-w-full divide-y divide-[#E4E7EC] text-left text-sm">
            <thead className="bg-[#F6F7F9] text-xs font-bold uppercase tracking-wider text-[#475467]">
              <tr>
                <th className="px-4 py-3.5">Funcionário</th>
                <th className="px-4 py-3.5">Papel Hierárquico</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Criado em</th>
                <th className="px-4 py-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC]">
              {users.map((u) => {
                const canManageTarget = canManagePlatformRole(actorRole, u.platformRole);
                const isSelf = u.id === actorUserId;

                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-4">
                      <p className="font-bold text-[#0B1320]">
                        {u.name}
                        {isSelf && (
                          <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-[#475467]">
                            Você
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#475467]">{u.email}</p>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-block rounded-md px-2.5 py-1 text-xs font-bold ${roleBadgeClass(
                          u.platformRole,
                        )}`}
                      >
                        {PLATFORM_ROLE_LABELS[u.platformRole]}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          u.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {u.isActive ? 'Ativo' : 'Inativo'}
                      </span>
                      {u.mustChangePassword && (
                        <p className="mt-1 text-[11px] text-amber-700">Senha temporária pendente</p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-xs text-[#475467] tabular-nums">
                      {formatDateTimeBR(u.createdAt)}
                    </td>
                    <td className="px-4 py-4 text-right">
                      {canManageTarget ? (
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingUser(u)}
                            className="rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={resetPassword.isPending}
                            onClick={() => handleReset(u)}
                            className="rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                          >
                            Resetar Senha
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={updateUser.isPending}
                              onClick={() => handleToggleActive(u)}
                              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                                u.isActive
                                  ? 'bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100'
                                  : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {u.isActive ? 'Desativar' : 'Reativar'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[#475467]">Protegido pela hierarquia</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {createOpen && (
        <CreatePlatformUserModal
          allowedRoles={manageableRoles}
          onClose={() => setCreateOpen(false)}
          onCreated={(res) => {
            setCreateOpen(false);
            setCopied(false);
            setCredentialsModal({
              title: `Funcionário criado — ${res.user.name}`,
              email: res.user.email,
              temporaryPassword: res.temporaryPassword,
            });
          }}
        />
      )}

      {editingUser && (
        <EditPlatformUserModal
          user={editingUser}
          allowedRoles={manageableRoles}
          isSelf={editingUser.id === actorUserId}
          onClose={() => setEditingUser(null)}
          onSaved={() => {
            setEditingUser(null);
            setBanner({ type: 'success', text: 'Usuário da equipe TRONO atualizado.' });
          }}
        />
      )}

      {credentialsModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#C5A059]/40 bg-[#0B1320] p-6 text-white shadow-2xl">
            <h2 className="text-lg font-extrabold text-[#C5A059]">{credentialsModal.title}</h2>
            <p className="mt-2 text-xs text-slate-300">
              Copie a senha temporária agora. Por segurança, ela não será exibida novamente.
            </p>
            <div className="mt-4 space-y-2 rounded-xl border border-[#23334D] bg-[#111C2E] p-4 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Login</span>
                <code className="text-xs text-slate-200">/trono-admin/login</code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">E-mail</span>
                <code className="text-xs text-white">{credentialsModal.email}</code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Senha</span>
                <code className="font-bold text-[#C5A059]">{credentialsModal.temporaryPassword}</code>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyModal}
                className="rounded-lg bg-[#C5A059] px-4 py-2 text-xs font-bold text-[#0B1320] hover:bg-[#B08D47]"
              >
                {copied ? 'Copiado!' : 'Copiar credenciais'}
              </button>
              <button
                type="button"
                onClick={() => setCredentialsModal(null)}
                className="rounded-lg border border-[#23334D] px-4 py-2 text-xs font-semibold text-slate-300 hover:border-[#C5A059]"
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

function CreatePlatformUserModal({
  allowedRoles,
  onClose,
  onCreated,
}: {
  allowedRoles: PlatformRole[];
  onClose: () => void;
  onCreated: (res: { user: AdminPlatformUserDTO; temporaryPassword: string }) => void;
}) {
  const createUser = useAdminCreatePlatformUser();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [platformRole, setPlatformRole] = useState<PlatformRole>(allowedRoles[0] ?? 'TRONO_SUPPORT');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const payload: AdminCreatePlatformUserInput = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      platformRole,
      ...(password.trim() ? { password: password.trim() } : {}),
    };

    try {
      const res = await createUser.mutateAsync(payload);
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
        <h2 className="text-lg font-extrabold text-[#0B1320]">Novo Funcionário TRONO</h2>
        <p className="mt-1 text-xs text-[#475467]">
          A conta nasce com escopo corporativo (PLATFORM) e acesso restrito ao papel escolhido.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Nome completo *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">E-mail corporativo *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nome@trono.com.br"
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Papel Hierárquico *</label>
            <select
              value={platformRole}
              onChange={(e) => setPlatformRole(e.target.value as PlatformRole)}
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            >
              {allowedRoles.map((r) => (
                <option key={r} value={r}>
                  {PLATFORM_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">
              Senha inicial (opcional — deixe vazio para gerar)
            </label>
            <input
              type="text"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#D0D5DD] px-4 py-2 text-sm font-semibold text-[#475467]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={createUser.isPending}
            className="rounded-lg bg-[#C5A059] px-4 py-2 text-sm font-bold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
          >
            {createUser.isPending ? 'Criando...' : 'Criar acesso'}
          </button>
        </div>
      </form>
    </div>
  );
}

function EditPlatformUserModal({
  user,
  allowedRoles,
  isSelf,
  onClose,
  onSaved,
}: {
  user: AdminPlatformUserDTO;
  allowedRoles: PlatformRole[];
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const updateUser = useAdminUpdatePlatformUser();
  const [name, setName] = useState(user.name);
  const [platformRole, setPlatformRole] = useState<PlatformRole>(user.platformRole);
  const [isActive, setIsActive] = useState(user.isActive);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    try {
      await updateUser.mutateAsync({
        userId: user.id,
        input: {
          name: name.trim(),
          platformRole,
          ...(isSelf ? {} : { isActive }),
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
        <h2 className="text-lg font-extrabold text-[#0B1320]">Editar — {user.email}</h2>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Nome</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Papel Hierárquico</label>
            <select
              value={platformRole}
              onChange={(e) => setPlatformRole(e.target.value as PlatformRole)}
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            >
              {allowedRoles.map((r) => (
                <option key={r} value={r}>
                  {PLATFORM_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          {!isSelf && (
            <label className="flex items-center gap-2 text-sm text-[#0B1320]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Conta ativa
            </label>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#D0D5DD] px-4 py-2 text-sm font-semibold text-[#475467]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={updateUser.isPending}
            className="rounded-lg bg-[#C5A059] px-4 py-2 text-sm font-bold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
          >
            {updateUser.isPending ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </div>
  );
}