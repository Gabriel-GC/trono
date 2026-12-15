'use client';

import { ROLES, ROLE_LABELS, type Role } from '@trono/shared';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api';
import { useAdminMe } from '@/lib/admin-queries';
import { useAddMember, useMembers, useRemoveMember, useUpdateMemberRole } from '@/lib/queries';
import { useTenant } from '@/lib/tenant-context';

export default function TeamPage() {
  const { can } = useTenant();
  const me = useAdminMe();
  const members = useMembers();
  const updateRole = useUpdateMemberRole();
  const remove = useRemoveMember();
  const canManage = can('members:manage');

  if (!can('members:read')) return <p className="text-sm text-gray-600">Sem permissão para ver a equipe.</p>;
  if (members.isPending) return <p className="text-sm text-gray-600">Carregando...</p>;
  if (members.error) return <p className="text-sm text-red-700">{errorMessage(members.error)}</p>;

  const error = updateRole.error ?? remove.error;

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Equipe</h1>
      {canManage && <AddMemberForm />}
      {error && <p className="text-sm text-red-700">{errorMessage(error)}</p>}
      <table className="w-full border border-gray-200 bg-white text-sm">
        <thead className="bg-gray-100 text-left">
          <tr>
            <th className="p-2">Nome</th>
            <th className="p-2">E-mail</th>
            <th className="p-2">Papel</th>
            {canManage && <th className="p-2" />}
          </tr>
        </thead>
        <tbody>
          {members.data.map((m) => (
            <tr key={m.id} className="border-t border-gray-200">
              <td className="p-2">
                {m.name} {m.userId === me.data?.user.id && <span className="text-gray-500">(você)</span>}
              </td>
              <td className="p-2">{m.email}</td>
              <td className="p-2">
                {canManage ? (
                  <select
                    className="input w-auto"
                    value={m.role}
                    disabled={updateRole.isPending}
                    onChange={(e) => updateRole.mutate({ id: m.id, role: e.target.value as Role })}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                ) : (
                  ROLE_LABELS[m.role]
                )}
              </td>
              {canManage && (
                <td className="p-2 text-right">
                  <button
                    className="btn-danger"
                    disabled={remove.isPending}
                    onClick={() => {
                      if (confirm(`Remover ${m.name} do estabelecimento?`)) remove.mutate(m.id);
                    }}
                  >
                    Remover
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AddMemberForm() {
  const add = useAddMember();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('CLIENT_STAFF');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await add.mutateAsync({ email, role });
    setEmail('');
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-wrap items-end gap-2">
      <div className="flex-1">
        <label className="label">E-mail (usuário já cadastrado)</label>
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div>
        <label className="label">Papel</label>
        <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      <button className="btn-primary" disabled={add.isPending}>
        Adicionar
      </button>
      {add.error && <p className="w-full text-sm text-red-700">{errorMessage(add.error)}</p>}
    </form>
  );
}
