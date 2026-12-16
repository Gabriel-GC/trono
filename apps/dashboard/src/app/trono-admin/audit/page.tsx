'use client';

import { canPlatform, type AdminAuditLogDTO } from '@trono/shared';
import { useState } from 'react';
import { copyToClipboard } from '@/components/admin/create-client-modal';
import {
  PLATFORM_ROLE_LABELS,
  formatDateTimeBR,
  useAdminAudit,
  useAdminClients,
  useAdminMe,
  useAdminTeam,
} from '@/lib/admin-queries';
import { errorMessage } from '@/lib/api';

const PAGE_SIZE = 25;

export default function TronoAdminAuditPage() {
  const me = useAdminMe();
  const role = me.data?.user.platformRole ?? null;

  if (!canPlatform(role, 'platform:audit:read')) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil não possui permissão para consultar os logs de auditoria.
      </div>
    );
  }

  return <AuditContent />;
}

function AuditContent() {
  const [actionFilter, setActionFilter] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [tenantFilter, setTenantFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogDTO | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const clientsQuery = useAdminClients();
  const teamQuery = useAdminTeam();
  const auditQuery = useAdminAudit({
    ...(actionFilter.trim() ? { action: actionFilter.trim() } : {}),
    ...(actorFilter ? { actorUserId: actorFilter } : {}),
    ...(tenantFilter ? { targetTenantId: tenantFilter } : {}),
    ...(fromDate ? { from: fromDate } : {}),
    ...(toDate ? { to: toDate } : {}),
    page,
    pageSize: PAGE_SIZE,
  });

  function clearFilters() {
    setActionFilter('');
    setActorFilter('');
    setTenantFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  async function handleCopyMetadata() {
    if (!selectedLog) return;
    const ok = await copyToClipboard(JSON.stringify(selectedLog.metadataJson, null, 2));
    if (ok) {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    }
  }

  const data = auditQuery.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">Logs de Auditoria</h1>
        <p className="mt-1 text-sm text-[#475467]">
          Registro cronológico de ações críticas executadas na plataforma e nos estabelecimentos.
        </p>
      </div>

      {/* Filtros */}
      <div className="grid gap-3 rounded-xl border border-[#E4E7EC] bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <input
          type="text"
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          placeholder="Filtrar ação (ex.: TENANT_CREATED)"
          className="rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-xs outline-none focus:border-[#C5A059]"
        />

        <select
          value={actorFilter}
          onChange={(e) => {
            setActorFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs outline-none focus:border-[#C5A059]"
        >
          <option value="">Todos os atores</option>
          {(teamQuery.data ?? []).map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.email})
            </option>
          ))}
        </select>

        <select
          value={tenantFilter}
          onChange={(e) => {
            setTenantFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs outline-none focus:border-[#C5A059]"
        >
          <option value="">Todos os estabelecimentos</option>
          {(clientsQuery.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <input
          type="date"
          aria-label="Data inicial"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs outline-none focus:border-[#C5A059]"
        />

        <input
          type="date"
          aria-label="Data final"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs outline-none focus:border-[#C5A059]"
        />

        <button
          type="button"
          onClick={clearFilters}
          className="rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
        >
          Limpar filtros
        </button>
      </div>

      {/* Tabela */}
      {auditQuery.isPending ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />
          ))}
        </div>
      ) : auditQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Erro ao carregar auditoria: {errorMessage(auditQuery.error)}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#E4E7EC] bg-white p-10 text-center text-sm text-[#475467]">
          Nenhum registro encontrado para os filtros selecionados.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E4E7EC] text-left text-sm">
              <thead className="bg-[#F6F7F9] text-xs font-bold uppercase tracking-wider text-[#475467]">
                <tr>
                  <th className="px-4 py-3">Data / Hora</th>
                  <th className="px-4 py-3">Ação</th>
                  <th className="px-4 py-3">Ator</th>
                  <th className="px-4 py-3">Alvo</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3 text-right">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {items.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[#475467] tabular-nums">
                      {formatDateTimeBR(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block rounded bg-[#0B1320] px-2 py-0.5 font-mono text-[11px] font-bold text-[#C5A059]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-semibold text-[#0B1320]">
                        {log.actorName ?? 'Sistema'}
                      </p>
                      <p className="text-[11px] text-[#475467]">
                        {log.actorEmail ?? log.actorScope}
                        {log.actorPlatformRole
                          ? ` · ${PLATFORM_ROLE_LABELS[log.actorPlatformRole]}`
                          : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#0B1320]">
                      {log.targetTenantName ?? <span className="text-[#475467]">Plataforma</span>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#475467]">
                      {log.ipAddress ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLog(log);
                          setCopiedJson(false);
                        }}
                        className="rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                      >
                        Ver JSON
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Paginação */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E7EC] bg-[#F6F7F9] px-4 py-3 text-xs text-[#475467]">
            <span className="tabular-nums">
              Total: <strong>{total}</strong> registro(s) · Página <strong>{page}</strong> de{' '}
              <strong>{totalPages}</strong>
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 font-semibold text-[#0B1320] disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 font-semibold text-[#0B1320] disabled:opacity-40"
              >
                Próxima
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Inspecionar Metadata JSON */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] pb-3">
              <div>
                <span className="font-mono text-xs font-bold text-[#B08D47]">{selectedLog.action}</span>
                <h2 className="mt-1 text-base font-extrabold text-[#0B1320]">
                  Metadados do Registro
                </h2>
                <p className="text-xs text-[#475467] tabular-nums">
                  {formatDateTimeBR(selectedLog.createdAt)} · {selectedLog.actorName ?? 'Sistema'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-xs font-semibold text-[#475467]"
              >
                Fechar
              </button>
            </div>

            <pre className="mt-4 overflow-x-auto rounded-xl bg-[#0B1320] p-4 font-mono text-xs text-slate-100">
              {JSON.stringify(selectedLog.metadataJson, null, 2)}
            </pre>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyMetadata}
                className="rounded-lg bg-[#C5A059] px-4 py-2 text-xs font-bold text-[#0B1320] hover:bg-[#B08D47]"
              >
                {copiedJson ? 'JSON copiado!' : 'Copiar JSON'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-lg border border-[#D0D5DD] px-4 py-2 text-xs font-semibold text-[#0B1320]"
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