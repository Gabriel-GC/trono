'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import type { LeadDTO, PublicSiteDTO } from '@trono/shared';
import Link from 'next/link';
import { type FormEvent, useMemo, useState } from 'react';
import { api, errorMessage } from '../../lib/api';
import { TronoLogo } from '../brand/trono-logo';
import { FALLBACK_SITE_CONTENT } from './fallback-content';

type PublicPlan = PublicSiteDTO['plans'][number];

interface LeadFormState {
  name: string;
  businessName: string;
  email: string;
  phone: string;
  interestedPlanId: string;
  message: string;
}

const INITIAL_FORM: LeadFormState = {
  name: '',
  businessName: '',
  email: '',
  phone: '',
  interestedPlanId: '',
  message: '',
};

function formatPriceBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
}

function formatBillingCycle(cycle: string): string {
  return cycle === 'YEARLY' ? '/ano' : '/mês';
}

function getPlanFeatures(plan: PublicPlan): string[] {
  const raw = plan as unknown as { features?: unknown; featuresJson?: unknown };
  const list = Array.isArray(raw.features)
    ? raw.features
    : Array.isArray(raw.featuresJson)
      ? raw.featuresJson
      : [];
  return list.filter((item): item is string => typeof item === 'string');
}

function formatPhoneBR(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function toWhatsappHref(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}`;
}

function CheckIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path
        d="M16.25 5.625L8.125 13.75L4.375 10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [form, setForm] = useState<LeadFormState>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedLead, setSubmittedLead] = useState<LeadDTO | null>(null);

  const siteQuery = useQuery({
    queryKey: ['public-site'],
    queryFn: () => api<PublicSiteDTO>('/api/public/site'),
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const content = useMemo(
    () => ({
      hero: siteQuery.data?.content.hero ?? FALLBACK_SITE_CONTENT.hero,
      about: siteQuery.data?.content.about ?? FALLBACK_SITE_CONTENT.about,
      features: siteQuery.data?.content.features ?? FALLBACK_SITE_CONTENT.features,
      contact: siteQuery.data?.content.contact ?? FALLBACK_SITE_CONTENT.contact,
      footer: siteQuery.data?.content.footer ?? FALLBACK_SITE_CONTENT.footer,
    }),
    [siteQuery.data],
  );

  const plans = siteQuery.data?.plans ?? [];

  const leadMutation = useMutation({
    mutationFn: (payload: {
      name: string;
      businessName: string;
      email: string;
      phone: string;
      interestedPlanId?: string;
      message?: string;
    }) => api<LeadDTO>('/api/public/leads', { method: 'POST', body: payload }),
    onSuccess: (created) => {
      setSubmittedLead(created);
      setForm(INITIAL_FORM);
      setFormError(null);
    },
    onError: (err) => {
      setFormError(errorMessage(err));
    },
  });

  function handleSelectPlan(planId: string) {
    setSubmittedLead(null);
    setForm((prev) => ({ ...prev, interestedPlanId: planId }));
    const contactEl = document.getElementById('contato');
    if (contactEl) {
      contactEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const name = form.name.trim();
    const businessName = form.businessName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    const message = form.message.trim();

    if (name.length < 2) {
      setFormError('Informe seu nome completo.');
      return;
    }
    if (businessName.length < 2) {
      setFormError('Informe o nome do estabelecimento.');
      return;
    }
    if (!email.includes('@')) {
      setFormError('Informe um e-mail válido.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setFormError('Informe um WhatsApp ou telefone válido com DDD.');
      return;
    }

    leadMutation.mutate({
      name,
      businessName,
      email,
      phone,
      ...(form.interestedPlanId ? { interestedPlanId: form.interestedPlanId } : {}),
      ...(message ? { message } : {}),
    });
  }

  return (
    <div className="min-h-screen bg-[#0B1320] text-slate-100 antialiased">
      {/* HEADER FIXO */}
      <header className="sticky top-0 z-50 border-b border-[#23334D]/80 bg-[#0B1320]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <a href="#inicio" className="focus:outline-none">
            <TronoLogo variant="dark" showSubtitle />
          </a>

          <nav aria-label="Navegação principal" className="hidden items-center gap-8 md:flex">
            <a href="#solucao" className="text-sm font-medium text-slate-300 transition hover:text-[#C5A059]">
              Solução
            </a>
            <a href="#recursos" className="text-sm font-medium text-slate-300 transition hover:text-[#C5A059]">
              Como Funciona
            </a>
            <a href="#planos" className="text-sm font-medium text-slate-300 transition hover:text-[#C5A059]">
              Planos
            </a>
            <a href="#contato" className="text-sm font-medium text-slate-300 transition hover:text-[#C5A059]">
              Contato
            </a>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-[#C5A059] px-4 py-2.5 text-sm font-semibold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47]"
            >
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4">
                <path
                  d="M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3.75 16.5a6.25 6.25 0 0 1 12.5 0"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              Área do Cliente
            </Link>
          </div>

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#23334D] text-slate-200 transition hover:border-[#C5A059] md:hidden"
          >
            {mobileMenuOpen ? (
              <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
                <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            )}
          </button>
        </div>

        {/* MENU MOBILE */}
        {mobileMenuOpen && (
          <div className="border-t border-[#23334D] bg-[#0B1320] px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3">
              <a
                href="#solucao"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-[#111C2E]"
              >
                Solução
              </a>
              <a
                href="#recursos"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-[#111C2E]"
              >
                Como Funciona
              </a>
              <a
                href="#planos"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-[#111C2E]"
              >
                Planos
              </a>
              <a
                href="#contato"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-[#111C2E]"
              >
                Contato
              </a>
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-1 inline-flex items-center justify-center rounded-lg bg-[#C5A059] px-4 py-2.5 text-sm font-semibold text-[#0B1320] transition hover:bg-[#B08D47]"
              >
                Área do Cliente
              </Link>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* HERO */}
        <section id="inicio" className="relative overflow-hidden border-b border-[#23334D] bg-[#0B1320]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(197,160,89,0.14),transparent_48%)]"
          />
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-24">
            <div className="lg:col-span-6">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#C5A059]/40 bg-[#111C2E] px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#C5A059]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C5A059]" />
                {content.hero.badge}
              </span>

              <h1 className="mt-6 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl">
                {content.hero.title}
              </h1>

              <p className="mt-5 text-base leading-relaxed text-slate-300 sm:text-lg">
                {content.hero.subtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <a
                  href={content.hero.primaryCtaHref}
                  className="inline-flex items-center justify-center rounded-lg bg-[#C5A059] px-6 py-3.5 text-sm font-bold text-[#0B1320] shadow-md transition hover:bg-[#B08D47]"
                >
                  {content.hero.primaryCtaLabel}
                </a>
                <a
                  href={content.hero.secondaryCtaHref}
                  className="inline-flex items-center justify-center rounded-lg border border-[#23334D] bg-[#111C2E] px-6 py-3.5 text-sm font-semibold text-white transition hover:border-[#C5A059] hover:text-[#C5A059]"
                >
                  {content.hero.secondaryCtaLabel}
                </a>
              </div>

              <ul className="mt-8 grid gap-3 sm:grid-cols-2">
                {content.hero.highlights.map((item) => (
                  <li key={item} className="flex items-center gap-2.5 text-sm text-slate-300">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C5A059]/15 text-[#C5A059]">
                      <CheckIcon className="h-3.5 w-3.5" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* COMPOSIÇÃO VISUAL: TOTEM -> COZINHA KDS -> PAINEL GESTOR */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-[#23334D] bg-[#111C2E] p-5 shadow-2xl sm:p-6">
                <div className="flex items-center justify-between border-b border-[#23334D] pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C5A059]">
                      Fluxo em Tempo Real
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white">
                      Totem → Cozinha KDS → Painel Gestor
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    Ao vivo
                  </span>
                </div>

                <div className="mt-5 grid gap-4">
                  {/* Etapa 1: Totem */}
                  <div className="rounded-xl border border-[#23334D] bg-[#18263D] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#C5A059]">
                        1. Tela Cliente-Final (Totem 01)
                      </span>
                      <span className="text-xs text-slate-400">Modo Kiosk Isolado</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-white">X-Burger Artesanal + Batata</p>
                        <p className="text-xs text-slate-300">Ponto: Ao ponto • Sem cebola • + Bacon</p>
                      </div>
                      <span className="shrink-0 rounded-md bg-[#C5A059] px-3 py-1.5 text-xs font-bold text-[#0B1320] tabular-nums">
                        R$ 42,90
                      </span>
                    </div>
                  </div>

                  {/* Etapa 2: KDS */}
                  <div className="rounded-xl border border-[#23334D] bg-[#18263D] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
                        2. Tela Cozinha (KDS — Chapa)
                      </span>
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300 tabular-nums">
                        SLA 03:18
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-white tabular-nums">
                          Pedido #0042 • Totem 01
                        </p>
                        <p className="text-xs text-amber-300">Obs: Sem cebola</p>
                      </div>
                      <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                        Em Preparo
                      </span>
                    </div>
                  </div>

                  {/* Etapa 3: Painel */}
                  <div className="rounded-xl border border-[#23334D] bg-[#0B1320] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        3. Painel Cliente-TRONO
                      </span>
                      <span className="text-xs text-[#C5A059]">Sincronizado</span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                      <div className="rounded-lg bg-[#111C2E] p-2.5">
                        <p className="text-[11px] text-slate-400">Pedidos Hoje</p>
                        <p className="mt-1 text-base font-bold text-white tabular-nums">128</p>
                      </div>
                      <div className="rounded-lg bg-[#111C2E] p-2.5">
                        <p className="text-[11px] text-slate-400">Faturamento</p>
                        <p className="mt-1 text-base font-bold text-[#C5A059] tabular-nums">R$ 6.480</p>
                      </div>
                      <div className="rounded-lg bg-[#111C2E] p-2.5">
                        <p className="text-[11px] text-slate-400">Telas Ativas</p>
                        <p className="mt-1 text-base font-bold text-emerald-400 tabular-nums">6 / 6</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SOLUÇÃO / APRESENTAÇÃO DA MARCA */}
        <section id="solucao" className="bg-[#F6F7F9] py-20 text-[#0B1320]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B08D47]">
                TRONO — Autoatendimento de Alta Performance
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#0B1320] sm:text-4xl">
                {content.about.title}
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#475467]">
                {content.about.description}
              </p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {content.about.pillars.map((pillar, index) => (
                <div
                  key={pillar.title}
                  className="rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-sm transition hover:border-[#C5A059]"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B1320] text-sm font-bold text-[#C5A059] tabular-nums">
                    0{index + 1}
                  </span>
                  <h3 className="mt-5 text-lg font-bold text-[#0B1320]">{pillar.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#475467]">{pillar.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* RECURSOS / COMO FUNCIONA */}
        <section id="recursos" className="border-y border-[#E4E7EC] bg-white py-20 text-[#0B1320]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B08D47]">
                Arquitetura Multi-Ambiente
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#0B1320] sm:text-4xl">
                {content.features.title}
              </h2>
              <p className="mt-4 text-base text-[#475467]">{content.features.subtitle}</p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {content.features.items.map((item) => (
                <article
                  key={item.key}
                  className="flex flex-col rounded-2xl border border-[#E4E7EC] bg-[#F6F7F9] p-6"
                >
                  <span className="inline-flex w-fit rounded-md bg-[#0B1320] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#C5A059]">
                    {item.key}
                  </span>
                  <h3 className="mt-4 text-lg font-bold text-[#0B1320]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#475467]">{item.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* PLANOS E PREÇOS DINÂMICOS */}
        <section id="planos" className="bg-[#0B1320] py-20 text-white">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#C5A059]">
                Planos &amp; Capacidade de Telas
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Escolha o plano ideal para o ritmo do seu salão
              </h2>
              <p className="mt-4 text-base text-slate-300">
                Cada plano define exatamente o limite de telas cliente-final, telas de cozinha (KDS) e
                acessos ao painel gestor — com upgrade rápido conforme o negócio cresce.
              </p>
            </div>

            {siteQuery.isLoading ? (
              <div className="mt-12 grid gap-6 lg:grid-cols-3">
                {[1, 2, 3].map((slot) => (
                  <div
                    key={slot}
                    className="h-96 animate-pulse rounded-2xl border border-[#23334D] bg-[#111C2E] p-6"
                  />
                ))}
              </div>
            ) : siteQuery.isError ? (
              <div className="mx-auto mt-12 max-w-xl rounded-2xl border border-amber-500/40 bg-[#111C2E] p-6 text-center">
                <p className="text-sm text-amber-200">
                  Não foi possível carregar os planos atualizados agora ({errorMessage(siteQuery.error)}).
                </p>
                <button
                  type="button"
                  onClick={() => siteQuery.refetch()}
                  className="mt-4 rounded-lg bg-[#C5A059] px-4 py-2 text-sm font-semibold text-[#0B1320] hover:bg-[#B08D47]"
                >
                  Tentar novamente
                </button>
              </div>
            ) : plans.length === 0 ? (
              <div className="mx-auto mt-12 max-w-xl rounded-2xl border border-[#23334D] bg-[#111C2E] p-8 text-center">
                <p className="text-sm text-slate-300">
                  Nenhum plano ativo publicado no momento. Fale com nossa equipe comercial abaixo.
                </p>
              </div>
            ) : (
              <div className="mt-12 grid gap-6 lg:grid-cols-3">
                {plans.map((plan) => {
                  const features = getPlanFeatures(plan);
                  const featured = Boolean(plan.isFeatured);

                  return (
                    <div
                      key={plan.id}
                      className={`relative flex flex-col rounded-2xl p-7 transition ${
                        featured
                          ? 'border-2 border-[#C5A059] bg-[#111C2E] shadow-xl shadow-[#C5A059]/10'
                          : 'border border-[#23334D] bg-[#111C2E]/80'
                      }`}
                    >
                      {featured && (
                        <span className="absolute -top-3.5 right-6 rounded-full bg-[#C5A059] px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#0B1320]">
                          Mais Escolhido
                        </span>
                      )}

                      <h3 className="text-xl font-bold text-white">{plan.name}</h3>
                      {plan.description && (
                        <p className="mt-2 min-h-[40px] text-sm text-slate-300">{plan.description}</p>
                      )}

                      <div className="mt-6 flex items-baseline gap-1.5 border-b border-[#23334D] pb-6">
                        <span className="text-4xl font-extrabold tracking-tight text-white tabular-nums">
                          {formatPriceBRL(plan.priceCents)}
                        </span>
                        <span className="text-sm text-slate-400">
                          {formatBillingCycle(plan.billingCycle)}
                        </span>
                      </div>

                      {/* Limites explícitos do plano */}
                      <div className="mt-5 grid gap-2.5 rounded-xl border border-[#23334D] bg-[#0B1320]/70 p-4 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-300">Telas Cliente-Final (Totem/Mesa)</span>
                          <strong className="font-bold text-[#C5A059] tabular-nums">
                            Até {plan.maxConsumerScreens}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-300">Telas de Cozinha (KDS)</span>
                          <strong className="font-bold text-[#C5A059] tabular-nums">
                            Até {plan.maxKdsScreens}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-300">Usuários no Painel Gestor</span>
                          <strong className="font-bold text-white tabular-nums">
                            Até {plan.maxDashboardUsers}
                          </strong>
                        </div>
                      </div>

                      {features.length > 0 && (
                        <ul className="mt-6 flex-1 space-y-3">
                          {features.map((feature) => (
                            <li key={feature} className="flex items-start gap-2.5 text-sm text-slate-200">
                              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C5A059]/15 text-[#C5A059]">
                                <CheckIcon className="h-3.5 w-3.5" />
                              </span>
                              <span>{feature}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <button
                        type="button"
                        onClick={() => handleSelectPlan(plan.id)}
                        className={`mt-8 w-full rounded-lg px-4 py-3 text-sm font-bold transition ${
                          featured
                            ? 'bg-[#C5A059] text-[#0B1320] hover:bg-[#B08D47]'
                            : 'border border-[#C5A059]/60 bg-transparent text-[#C5A059] hover:bg-[#C5A059] hover:text-[#0B1320]'
                        }`}
                      >
                        Quero este plano
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* CONTATO E CAPTAÇÃO DE LEADS */}
        <section id="contato" className="bg-[#F6F7F9] py-20 text-[#0B1320]">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
            <div className="lg:col-span-5">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B08D47]">
                Atendimento Comercial
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#0B1320]">
                {content.contact.title}
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#475467]">
                {content.contact.subtitle}
              </p>

              <div className="mt-8 space-y-4 rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#475467]">
                    WhatsApp Comercial
                  </p>
                  <a
                    href={toWhatsappHref(content.contact.whatsapp)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-base font-bold text-[#0B1320] hover:text-[#B08D47]"
                  >
                    {content.contact.whatsapp}
                  </a>
                </div>
                <div className="border-t border-[#E4E7EC] pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#475467]">
                    Telefone &amp; E-mail
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#0B1320]">{content.contact.phone}</p>
                  <a
                    href={`mailto:${content.contact.email}`}
                    className="text-sm font-medium text-[#B08D47] hover:underline"
                  >
                    {content.contact.email}
                  </a>
                </div>
                <div className="border-t border-[#E4E7EC] pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#475467]">
                    Localização &amp; Horário
                  </p>
                  <p className="mt-1 text-sm text-[#0B1320]">{content.contact.address}</p>
                  <p className="text-xs text-[#475467]">{content.contact.businessHours}</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-sm sm:p-8">
                {submittedLead ? (
                  <div className="space-y-4 py-6 text-center">
                    <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                      <CheckIcon className="h-6 w-6" />
                    </div>
                    <h3 className="text-2xl font-bold text-[#0B1320]">Solicitação enviada com sucesso!</h3>
                    <p className="mx-auto max-w-md text-sm text-[#475467]">
                      Recebemos o contato de <strong>{submittedLead.businessName}</strong>. Nossa equipe
                      comercial retornará pelo WhatsApp ou e-mail informado para apresentar a TRONO e
                      liberar seu acesso.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubmittedLead(null)}
                      className="mt-2 inline-flex items-center justify-center rounded-lg bg-[#0B1320] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#18263D]"
                    >
                      Enviar nova solicitação
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-5">
                    <div>
                      <h3 className="text-xl font-bold text-[#0B1320]">Solicitar demonstração ou orçamento</h3>
                      <p className="mt-1 text-sm text-[#475467]">
                        Campos marcados com * são obrigatórios.
                      </p>
                    </div>

                    {formError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                      >
                        {formError}
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="lead-name" className="block text-sm font-medium text-[#0B1320]">
                          Nome completo *
                        </label>
                        <input
                          id="lead-name"
                          type="text"
                          required
                          value={form.name}
                          onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                          placeholder="Seu nome"
                          className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm text-[#0B1320] outline-none transition focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/25"
                        />
                      </div>

                      <div>
                        <label htmlFor="lead-business" className="block text-sm font-medium text-[#0B1320]">
                          Nome do estabelecimento *
                        </label>
                        <input
                          id="lead-business"
                          type="text"
                          required
                          value={form.businessName}
                          onChange={(e) => setForm((prev) => ({ ...prev, businessName: e.target.value }))}
                          placeholder="Ex.: Burger & Café"
                          className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm text-[#0B1320] outline-none transition focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/25"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="lead-email" className="block text-sm font-medium text-[#0B1320]">
                          E-mail *
                        </label>
                        <input
                          id="lead-email"
                          type="email"
                          required
                          value={form.email}
                          onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                          placeholder="contato@sualoja.com.br"
                          className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm text-[#0B1320] outline-none transition focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/25"
                        />
                      </div>

                      <div>
                        <label htmlFor="lead-phone" className="block text-sm font-medium text-[#0B1320]">
                          WhatsApp / Telefone *
                        </label>
                        <input
                          id="lead-phone"
                          type="tel"
                          required
                          value={form.phone}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, phone: formatPhoneBR(e.target.value) }))
                          }
                          placeholder="(11) 99999-9999"
                          className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm text-[#0B1320] outline-none transition focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/25"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="lead-plan" className="block text-sm font-medium text-[#0B1320]">
                        Plano de interesse
                      </label>
                      <select
                        id="lead-plan"
                        value={form.interestedPlanId}
                        onChange={(e) => setForm((prev) => ({ ...prev, interestedPlanId: e.target.value }))}
                        className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm text-[#0B1320] outline-none transition focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/25"
                      >
                        <option value="">Ainda não decidi</option>
                        {plans.map((plan) => (
                          <option key={plan.id} value={plan.id}>
                            {plan.name} — {formatPriceBRL(plan.priceCents)}
                            {formatBillingCycle(plan.billingCycle)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="lead-message" className="block text-sm font-medium text-[#0B1320]">
                        Mensagem / quantidade estimada de telas (opcional)
                      </label>
                      <textarea
                        id="lead-message"
                        rows={3}
                        value={form.message}
                        onChange={(e) => setForm((prev) => ({ ...prev, message: e.target.value }))}
                        placeholder="Conte um pouco sobre seu restaurante e quantos totens/telas de cozinha pretende usar."
                        className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm text-[#0B1320] outline-none transition focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/25"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={leadMutation.isPending}
                      className="inline-flex w-full items-center justify-center rounded-lg bg-[#C5A059] px-5 py-3 text-sm font-bold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {leadMutation.isPending ? 'Enviando solicitação...' : 'Enviar solicitação comercial'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-[#C5A059]/25 bg-[#0B1320] text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
            <div className="max-w-sm">
              <TronoLogo variant="dark" showSubtitle />
              <p className="mt-4 text-sm leading-relaxed text-slate-400">
                {content.footer.brandTagline}
              </p>
            </div>

            <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
              {content.footer.links.map((item) => (
                <a
                  key={`${item.label}-${item.href}`}
                  href={item.href}
                  className="text-slate-300 transition hover:text-[#C5A059]"
                >
                  {item.label}
                </a>
              ))}
              <Link href="/login" className="font-semibold text-[#C5A059] transition hover:underline">
                Área do Cliente
              </Link>
            </div>
          </div>

          <div className="mt-10 border-t border-[#23334D] pt-6 text-xs text-slate-400">
            {content.footer.copyrightText}
          </div>
        </div>
      </footer>
    </div>
  );
}