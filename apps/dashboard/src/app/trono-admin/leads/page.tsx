'use client';

import {
  LEAD_STATUSES,
  canPlatform,
  type AdminLeadDTO,
  type LeadStatus,
} from '@trono/shared';
import { useState } from 'react';
import { CreateClientModal } from '@/components/admin/create-client-modal';
import {
  LEAD_STATUS_LABELS,
  formatDateTimeBR,
  useAdminLeads,
  useAdminPlans,
  useAdminUpdateLeadStatus,
} from '@/lib/admin-queries';
import { errorMessage } from '@/lib/api';
import { useAdminMe } from '@/lib/admin-queries';

function leadBadgeClass(status: LeadStatus): string {
  switch (status) {
    case 'NEW':
      return 'bg-amber-100 text-amber-800';
    case 'CONTACTED':
      return 'bg-sky-100 text-sky-800';
    case 'CONVERTED':
      return 'bg-emerald-100 text-emerald-800';
    case 'ARCHIVED':
      return 'bg-slate-200 text-slate-700';
  }
}

export default function TronoAdminLeadsPage() {
  const me = useAdminMe();
  const role = me.data?.user.platformRole ?? null;
  const canRead = canPlatform(role, 'platform:leads:read');
  const canManageLeads = canPlatform(role, 'platform:leads:manage');
  const canCreateClient = canPlatform(role, 'platform:tenants:manage');
  const canReadPlans = canPlatform(role, 'platform:plans:read');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [convertingLead, setConvertingLead] = useState<AdminLeadDTO | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filters = {
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
  };

  const leadsQuery = useAdminLeads(filters);
  const plansQuery = useAdminPlans(canReadPlans);
  const updateStatus = useAdminUpdateLeadStatus();

  if (!canRead) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil não possui permissão para visualizar leads do site.
      </div>
    );
  }

  async function handleStatusChange(leadId: string, status: LeadStatus) {
    setActionError(null);
    try {
      await updateStatus.mutateAsync({ leadId, status });
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  const leads = leadsQuery.data ?? [];
  const plans = plansQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">Leads do Site</h1>
        <p className="mt-1 text-sm text-[#475467]">
          Contatos comerciais enviados pelo formulário do site institucional da TRONO.
        </p>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {/* Filtros */}
      <div className="grid gap-3 rounded-xl border border-[#E4E7EC] bg-white p-4 shadow-sm sm:grid-cols-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por estabelecimento, contato, e-mail ou telefone..."
          className="rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
        >
          <option value="">Todos os status</option>
          {LEAD_STATUSES.map((st) => (
            <option key={st} value={st}>
              {LEAD_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </div>

      {leadsQuery.isPending ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />
          ))}
        </div>
      ) : leadsQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Erro ao carregar leads: {errorMessage(leadsQuery.error)}
        </div>
      ) : leads.length === 0 ? (
        <div className="rounded-xl border border-[#E4E7EC] bg-white p-10 text-center text-sm text-[#475467]">
          Nenhum lead encontrado com os filtros atuais.
        </div>
      ) : (
        <div className="space-y-4">
          {leads.map((item) => {
            const digits = item.phone.replace(/\D/g, '');
            const waHref = digits
              ? `https://wa.me/${digits.startsWith('55') ? digits : `55${digits}`}`
              : null;

            return (
              <article
                key={item.id}
                className="rounded-xl border border-[#E4E7EC] bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-[#0B1320]">{item.businessName}</h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${leadBadgeClass(
                          item.status,
                        )}`}
                      >
                        {LEAD_STATUS_LABELS[item.status]}
                      </span>
                      {item.interestedPlanName && (
                        <span className="rounded-md bg-[#0B1320] px-2 py-0.5 text-xs font-semibold text-[#C5A059]">
                          Interesse: {item.interestedPlanName}
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 text-sm text-[#475467]">
                      Contato: <strong className="text-[#0B1320]">{item.name}</strong> ·{' '}
                      <a href={`mailto:${item.email}`} className="text-[#B08D47] hover:underline">
                        {item.email}
                      </a>{' '}
                      ·{' '}
                      {waHref ? (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-emerald-700 hover:underline"
                        >
                          {item.phone} (WhatsApp ↗)
                        </a>
                      ) : (
                        item.phone
                      )}
                    </p>

                    {item.message && (
                      <p className="mt-2 rounded-lg bg-[#F6F7F9] px-3 py-2 text-xs text-[#475467]">
                        &ldquo;{item.message}&rdquo;
                      </p>
                    )}

                    <p className="mt-2 text-[11px] text-[#475467] tabular-nums">
                      Recebido em {formatDateTimeBR(item.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canManageLeads && (
                      <select
                        aria-label={`Status do lead ${item.businessName}`}
                        value={item.status}
                        disabled={updateStatus.isPending}
                        onChange={(e) => handleStatusChange(item.id, e.target.value as LeadStatus)}
                        className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs font-semibold text-[#0B1320] outline-none focus:border-[#C5A059]"
                      >
                        {LEAD_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {LEAD_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    )}

                    {canCreateClient && item.status !== 'CONVERTED' && (
                      <button
                        type="button"
                        onClick={() => setConvertingLead(item)}
                        className="rounded-lg bg-[#C5A059] px-3.5 py-2 text-xs font-bold text-[#0B1320] transition hover:bg-[#B08D47]"
                      >
                        Converter em Cliente-TRONO
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {canCreateClient && (
        <CreateClientModal
          open={Boolean(convertingLead)}
          onClose={() => setConvertingLead(null)}
          plans={plans}
          initialLead={convertingLead}
        />
      )}
    </div>
  );
}