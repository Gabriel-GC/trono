'use client';

import {
  canPlatform,
  type AdminPlanDTO,
  type CreatePlanInput,
  type PlatformRole,
  type UpdatePlanInput,
} from '@trono/shared';
import { useEffect, useState, type FormEvent } from 'react';
import {
  centsToInputBRL,
  formatMoneyBRL,
  parseMoneyToCents,
  slugifyText,
  useAdminCreatePlan,
  useAdminDeletePlan,
  useAdminMe,
  useAdminPlans,
  useAdminUpdatePlan,
} from '@/lib/admin-queries';
import { errorMessage } from '@/lib/api';

type BillingCycle = AdminPlanDTO['billingCycle'];

export default function TronoAdminPlansPage() {
  const me = useAdminMe();
  const role = me.data?.user.platformRole ?? null;

  if (!canPlatform(role, 'platform:plans:read')) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil não possui permissão para visualizar Planos e Preços.
      </div>
    );
  }

  return <PlansContent role={role} />;
}

function PlansContent({ role }: { role: PlatformRole | null }) {
  const canManage = canPlatform(role, 'platform:plans:manage');
  const plansQuery = useAdminPlans();
  const updatePlan = useAdminUpdatePlan();
  const deletePlan = useAdminDeletePlan();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<AdminPlanDTO | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  function openCreate() {
    setEditingPlan(null);
    setModalOpen(true);
  }

  function openEdit(plan: AdminPlanDTO) {
    setEditingPlan(plan);
    setModalOpen(true);
  }

  async function handleToggleActive(plan: AdminPlanDTO) {
    setBanner(null);
    try {
      await updatePlan.mutateAsync({
        planId: plan.id,
        input: { isActive: !plan.isActive },
      });
      setBanner({
        type: 'success',
        text: `Plano "${plan.name}" ${plan.isActive ? 'desativado' : 'ativado'} com sucesso. O site público já reflete a mudança.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: errorMessage(err) });
    }
  }

  async function handleDelete(plan: AdminPlanDTO) {
    if (plan.tenantsCount > 0) {
      setBanner({
        type: 'error',
        text: `O plano "${plan.name}" possui ${plan.tenantsCount} cliente(s) vinculado(s). Desative-o em vez de excluir.`,
      });
      return;
    }

    const ok = window.confirm(
      `Excluir definitivamente o plano "${plan.name}"? Esta ação não pode ser desfeita.`,
    );
    if (!ok) return;

    setBanner(null);
    try {
      await deletePlan.mutateAsync(plan.id);
      setBanner({ type: 'success', text: `Plano "${plan.name}" excluído.` });
    } catch (err) {
      setBanner({ type: 'error', text: errorMessage(err) });
    }
  }

  const plans = plansQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">Planos e Preços</h1>
          <p className="mt-1 text-sm text-[#475467]">
            Configure valores, limites de telas Cliente-Final/KDS e benefícios exibidos na vitrine pública.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!canManage && (
            <span className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
              Somente leitura (edição exclusiva do Dono TRONO)
            </span>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openCreate}
              className="rounded-lg bg-[#C5A059] px-4 py-2.5 text-sm font-bold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47]"
            >
              + Novo Plano
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[#C5A059]/35 bg-[#0B1320] px-4 py-3 text-xs text-slate-200">
        <strong className="text-[#C5A059]">Sincronização imediata:</strong> qualquer alteração de preço,
        limite de telas, benefícios ou destaque atualiza automaticamente o site institucional{' '}
        <a href="/#planos" target="_blank" rel="noreferrer" className="font-semibold text-[#C5A059] underline">
          /#planos ↗
        </a>
        .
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

      {plansQuery.isPending ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
          ))}
        </div>
      ) : plansQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Erro ao carregar planos: {errorMessage(plansQuery.error)}
        </div>
      ) : plans.length === 0 ? (
        <div className="rounded-xl border border-[#E4E7EC] bg-white p-10 text-center text-sm text-[#475467]">
          Nenhum plano cadastrado ainda.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {plans.map((p) => (
            <article
              key={p.id}
              className={`flex flex-col rounded-2xl border bg-white p-6 shadow-sm ${
                p.isFeatured ? 'border-2 border-[#C5A059]' : 'border-[#E4E7EC]'
              } ${!p.isActive ? 'opacity-70' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold text-[#0B1320]">{p.name}</h2>
                  <p className="font-mono text-xs text-[#475467]">
                    {p.slug} · Ordem #{p.sortOrder}
                  </p>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {p.isFeatured && (
                    <span className="rounded-full bg-[#C5A059] px-2.5 py-0.5 text-[11px] font-bold text-[#0B1320]">
                      Destaque
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      p.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {p.isActive ? 'Ativo' : 'Inativo'}
                  </span>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-[#475467]">{p.description}</p>

              <div className="mt-4 flex items-baseline gap-1.5 border-y border-[#E4E7EC] py-4">
                <span className="text-3xl font-extrabold text-[#0B1320] tabular-nums">
                  {formatMoneyBRL(p.priceCents)}
                </span>
                <span className="text-xs font-medium text-[#475467]">
                  {p.billingCycle === 'YEARLY' ? '/ano' : '/mês'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-[#F6F7F9] p-2.5">
                  <p className="text-[#475467]">Totens</p>
                  <p className="mt-0.5 text-base font-extrabold text-[#0B1320] tabular-nums">
                    {p.maxConsumerScreens}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F6F7F9] p-2.5">
                  <p className="text-[#475467]">KDS</p>
                  <p className="mt-0.5 text-base font-extrabold text-[#0B1320] tabular-nums">
                    {p.maxKdsScreens}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F6F7F9] p-2.5">
                  <p className="text-[#475467]">Painel</p>
                  <p className="mt-0.5 text-base font-extrabold text-[#0B1320] tabular-nums">
                    {p.maxDashboardUsers}
                  </p>
                </div>
              </div>

              <p className="mt-3 text-xs font-medium text-[#475467] tabular-nums">
                Clientes vinculados: <strong className="text-[#0B1320]">{p.tenantsCount}</strong>
              </p>

              {p.featuresJson.length > 0 && (
                <ul className="mt-4 flex-1 space-y-1.5 border-t border-[#E4E7EC] pt-3 text-xs text-[#475467]">
                  {p.featuresJson.map((feat, idx) => (
                    <li key={`${p.id}-f-${idx}`} className="flex items-start gap-2">
                      <span className="font-bold text-[#B08D47]">✓</span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              )}

              {canManage && (
                <div className="mt-5 flex flex-wrap gap-2 border-t border-[#E4E7EC] pt-4">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="flex-1 rounded-lg bg-[#0B1320] px-3 py-2 text-xs font-bold text-white hover:bg-[#18263D]"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={updatePlan.isPending}
                    onClick={() => handleToggleActive(p)}
                    className="rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                  >
                    {p.isActive ? 'Desativar' : 'Ativar'}
                  </button>
                  <button
                    type="button"
                    disabled={deletePlan.isPending || p.tenantsCount > 0}
                    title={
                      p.tenantsCount > 0
                        ? 'Não é possível excluir plano com clientes vinculados'
                        : 'Excluir plano'
                    }
                    onClick={() => handleDelete(p)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Excluir
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {canManage && modalOpen && (
        <PlanFormModal
          plan={editingPlan}
          onClose={() => setModalOpen(false)}
          onSaved={(msg) => {
            setModalOpen(false);
            setBanner({ type: 'success', text: msg });
          }}
        />
      )}
    </div>
  );
}

function PlanFormModal({
  plan,
  onClose,
  onSaved,
}: {
  plan: AdminPlanDTO | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const createPlan = useAdminCreatePlan();
  const updatePlan = useAdminUpdatePlan();

  const [name, setName] = useState(plan?.name ?? '');
  const [slug, setSlug] = useState(plan?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(plan));
  const [description, setDescription] = useState(plan?.description ?? '');
  const [priceReais, setPriceReais] = useState(plan ? centsToInputBRL(plan.priceCents) : '149,90');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(plan?.billingCycle ?? 'MONTHLY');
  const [maxDashboardUsers, setMaxDashboardUsers] = useState(String(plan?.maxDashboardUsers ?? 2));
  const [maxConsumerScreens, setMaxConsumerScreens] = useState(String(plan?.maxConsumerScreens ?? 5));
  const [maxKdsScreens, setMaxKdsScreens] = useState(String(plan?.maxKdsScreens ?? 1));
  const [sortOrder, setSortOrder] = useState(String(plan?.sortOrder ?? 0));
  const [isFeatured, setIsFeatured] = useState(plan?.isFeatured ?? false);
  const [isActive, setIsActive] = useState(plan?.isActive ?? true);
  const [features, setFeatures] = useState<string[]>(plan?.featuresJson ?? []);
  const [newFeature, setNewFeature] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [plan]);

  function handleNameChange(value: string) {
    setName(value);
    if (!slugTouched) setSlug(slugifyText(value));
  }

  function addFeature() {
    const trimmed = newFeature.trim();
    if (trimmed.length < 2) return;
    setFeatures((prev) => [...prev, trimmed]);
    setNewFeature('');
  }

  function removeFeature(index: number) {
    setFeatures((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const priceCents = parseMoneyToCents(priceReais);
    if (priceCents === null || priceCents < 0) {
      setError('Informe um preço válido em reais (ex.: 149,90).');
      return;
    }

    const dashNum = Number.parseInt(maxDashboardUsers, 10);
    const consumerNum = Number.parseInt(maxConsumerScreens, 10);
    const kdsNum = Number.parseInt(maxKdsScreens, 10);
    const orderNum = Number.parseInt(sortOrder, 10);

    if (Number.isNaN(dashNum) || dashNum < 1) {
      setError('O limite de usuários do painel deve ser ao menos 1.');
      return;
    }
    if (Number.isNaN(consumerNum) || consumerNum < 0 || Number.isNaN(kdsNum) || kdsNum < 0) {
      setError('Os limites de telas devem ser números inteiros maiores ou iguais a zero.');
      return;
    }

    const cleanFeatures = features.map((f) => f.trim()).filter((f) => f.length >= 2);

    try {
      if (plan) {
        const input: UpdatePlanInput = {
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          description: description.trim(),
          priceCents,
          billingCycle,
          maxDashboardUsers: dashNum,
          maxConsumerScreens: consumerNum,
          maxKdsScreens: kdsNum,
          sortOrder: Number.isNaN(orderNum) ? 0 : Math.max(0, orderNum),
          featuresJson: cleanFeatures,
          isFeatured,
          isActive,
        };
        await updatePlan.mutateAsync({ planId: plan.id, input });
        onSaved(`Plano "${name.trim()}" atualizado. O site público já reflete os novos valores.`);
      } else {
        const input: CreatePlanInput = {
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          description: description.trim(),
          priceCents,
          billingCycle,
          maxDashboardUsers: dashNum,
          maxConsumerScreens: consumerNum,
          maxKdsScreens: kdsNum,
          sortOrder: Number.isNaN(orderNum) ? 0 : Math.max(0, orderNum),
          featuresJson: cleanFeatures,
          isFeatured,
          isActive,
        };
        await createPlan.mutateAsync(input);
        onSaved(`Plano "${name.trim()}" criado com sucesso.`);
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const pending = createPlan.isPending || updatePlan.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={handleSubmit}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] pb-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#0B1320]">
              {plan ? `Editar Plano — ${plan.name}` : 'Novo Plano Comercial'}
            </h2>
            <p className="mt-1 text-xs text-[#475467]">
              Os valores são salvos em centavos inteiros (priceCents) e aplicados imediatamente no site e nos limites.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-xs font-semibold text-[#475467]"
          >
            Fechar
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Nome do Plano *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Ex.: Profissional"
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Slug *</label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              placeholder="profissional"
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-sm outline-none focus:border-[#C5A059]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#0B1320]">Descrição curta *</label>
            <textarea
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Preço em R$ *</label>
            <input
              type="text"
              required
              value={priceReais}
              onChange={(e) => setPriceReais(e.target.value)}
              placeholder="299,90"
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm tabular-nums outline-none focus:border-[#C5A059]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">Ciclo</label>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
              >
                <option value="MONTHLY">Mensal</option>
                <option value="YEARLY">Anual</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">Ordem</label>
              <input
                type="number"
                min={0}
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm tabular-nums outline-none focus:border-[#C5A059]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:col-span-2">
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">Telas Cliente-Final</label>
              <input
                type="number"
                min={0}
                required
                value={maxConsumerScreens}
                onChange={(e) => setMaxConsumerScreens(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm tabular-nums outline-none focus:border-[#C5A059]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">Telas Cozinha (KDS)</label>
              <input
                type="number"
                min={0}
                required
                value={maxKdsScreens}
                onChange={(e) => setMaxKdsScreens(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm tabular-nums outline-none focus:border-[#C5A059]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">Usuários Painel</label>
              <input
                type="number"
                min={1}
                required
                value={maxDashboardUsers}
                onChange={(e) => setMaxDashboardUsers(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm tabular-nums outline-none focus:border-[#C5A059]"
              />
            </div>
          </div>

          {/* Benefícios dinâmicos */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#0B1320]">
              Lista de Benefícios exibida no site
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={newFeature}
                onChange={(e) => setNewFeature(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addFeature();
                  }
                }}
                placeholder="Digite um benefício e clique em Adicionar"
                className="flex-1 rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
              />
              <button
                type="button"
                onClick={addFeature}
                className="rounded-lg bg-[#0B1320] px-4 py-2 text-xs font-bold text-white hover:bg-[#18263D]"
              >
                Adicionar
              </button>
            </div>
            {features.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {features.map((feat, idx) => (
                  <li
                    key={`${feat}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] px-3 py-1.5 text-xs"
                  >
                    <span className="text-[#0B1320]">{feat}</span>
                    <button
                      type="button"
                      onClick={() => removeFeature(idx)}
                      className="font-semibold text-red-700 hover:underline"
                    >
                      Remover
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap gap-6 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm text-[#0B1320]">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Destacar como &ldquo;Mais Escolhido&rdquo; no site
            </label>
            <label className="flex items-center gap-2 text-sm text-[#0B1320]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Plano ativo (visível no site público)
            </label>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2 border-t border-[#E4E7EC] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#D0D5DD] px-4 py-2 text-sm font-semibold text-[#475467]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-[#C5A059] px-5 py-2 text-sm font-bold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
          >
            {pending ? 'Salvando...' : plan ? 'Salvar alterações' : 'Criar plano'}
          </button>
        </div>
      </form>
    </div>
  );
}