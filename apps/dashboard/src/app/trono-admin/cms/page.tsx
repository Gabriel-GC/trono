'use client';

import { canPlatform, type SiteContentMap, type SiteSectionKey } from '@trono/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { FALLBACK_SITE_CONTENT } from '@/components/landing/fallback-content';
import {
  formatDateTimeBR,
  useAdminCms,
  useAdminMe,
  useAdminUpdateCms,
} from '@/lib/admin-queries';
import { errorMessage } from '@/lib/api';

const SECTION_TABS: { key: SiteSectionKey; label: string }[] = [
  { key: 'hero', label: 'Hero' },
  { key: 'about', label: 'Sobre / Solução' },
  { key: 'features', label: 'Recursos' },
  { key: 'contact', label: 'Contato' },
  { key: 'footer', label: 'Footer' },
];

export default function TronoAdminCmsPage() {
  const me = useAdminMe();
  const role = me.data?.user.platformRole ?? null;

  if (!canPlatform(role, 'platform:site:read')) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil não possui permissão para editar o conteúdo do site institucional.
      </div>
    );
  }

  return <CmsEditorContent canEdit={canPlatform(role, 'platform:site:manage')} />;
}

function CmsEditorContent({ canEdit }: { canEdit: boolean }) {
  const cmsQuery = useAdminCms();
  const updateCms = useAdminUpdateCms();

  const [activeTab, setActiveTab] = useState<SiteSectionKey>('hero');
  const [hero, setHero] = useState<SiteContentMap['hero']>(FALLBACK_SITE_CONTENT.hero);
  const [about, setAbout] = useState<SiteContentMap['about']>(FALLBACK_SITE_CONTENT.about);
  const [features, setFeatures] = useState<SiteContentMap['features']>(FALLBACK_SITE_CONTENT.features);
  const [contact, setContact] = useState<SiteContentMap['contact']>(FALLBACK_SITE_CONTENT.contact);
  const [footer, setFooter] = useState<SiteContentMap['footer']>(FALLBACK_SITE_CONTENT.footer);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const items = cmsQuery.data;
    if (!items) return;
    for (const item of items) {
      if (item.sectionKey === 'hero') setHero(item.contentJson as SiteContentMap['hero']);
      if (item.sectionKey === 'about') setAbout(item.contentJson as SiteContentMap['about']);
      if (item.sectionKey === 'features') setFeatures(item.contentJson as SiteContentMap['features']);
      if (item.sectionKey === 'contact') setContact(item.contentJson as SiteContentMap['contact']);
      if (item.sectionKey === 'footer') setFooter(item.contentJson as SiteContentMap['footer']);
    }
  }, [cmsQuery.data]);

  const currentMeta = cmsQuery.data?.find((item) => item.sectionKey === activeTab);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    try {
      if (activeTab === 'hero') {
        await updateCms.mutateAsync({
          sectionKey: 'hero',
          contentJson: {
            ...hero,
            highlights: hero.highlights.map((h) => h.trim()).filter(Boolean),
          },
        });
      } else if (activeTab === 'about') {
        await updateCms.mutateAsync({ sectionKey: 'about', contentJson: about });
      } else if (activeTab === 'features') {
        await updateCms.mutateAsync({ sectionKey: 'features', contentJson: features });
      } else if (activeTab === 'contact') {
        await updateCms.mutateAsync({ sectionKey: 'contact', contentJson: contact });
      } else if (activeTab === 'footer') {
        await updateCms.mutateAsync({ sectionKey: 'footer', contentJson: footer });
      }

      setFeedback({
        type: 'success',
        text: `Seção "${SECTION_TABS.find((t) => t.key === activeTab)?.label}" salva com sucesso. Recarregue o site público (/) para visualizar.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: errorMessage(err) });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">
            Site Institucional (CMS)
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Edite os textos e dados comerciais da página pública em campos estruturados (sem HTML livre).
          </p>
        </div>

        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-semibold text-[#0B1320] hover:border-[#C5A059]"
        >
          Abrir Site Público ↗
        </a>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b border-[#E4E7EC]">
        {SECTION_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setActiveTab(tab.key);
              setFeedback(null);
            }}
            className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === tab.key
                ? 'border-[#C5A059] text-[#0B1320]'
                : 'border-transparent text-[#475467] hover:text-[#0B1320]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {cmsQuery.isPending ? (
        <div className="h-80 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
      ) : cmsQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Erro ao carregar conteúdo CMS: {errorMessage(cmsQuery.error)}
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          className="space-y-6 rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-sm"
        >
          {currentMeta?.updatedAt && (
            <p className="text-xs text-[#475467]">
              Última atualização em{' '}
              <strong className="tabular-nums">{formatDateTimeBR(currentMeta.updatedAt)}</strong>
              {currentMeta.updatedByName ? ` por ${currentMeta.updatedByName}` : ''}.
            </p>
          )}

          {/* TAB: HERO */}
          {activeTab === 'hero' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#0B1320]">Badge superior</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={hero.badge}
                    onChange={(e) => setHero({ ...hero, badge: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#0B1320]">Título principal</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={hero.title}
                    onChange={(e) => setHero({ ...hero, title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#0B1320]">Subtítulo</label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={hero.subtitle}
                    onChange={(e) => setHero({ ...hero, subtitle: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1320]">Texto CTA Principal</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={hero.primaryCtaLabel}
                    onChange={(e) => setHero({ ...hero, primaryCtaLabel: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1320]">Link CTA Principal</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={hero.primaryCtaHref}
                    onChange={(e) => setHero({ ...hero, primaryCtaHref: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1320]">Texto CTA Secundário</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={hero.secondaryCtaLabel}
                    onChange={(e) => setHero({ ...hero, secondaryCtaLabel: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1320]">Link CTA Secundário</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={hero.secondaryCtaHref}
                    onChange={(e) => setHero({ ...hero, secondaryCtaHref: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-[#E4E7EC] pt-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                    Destaques rápidos (1 a 6 itens)
                  </label>
                  {canEdit && hero.highlights.length < 6 && (
                    <button
                      type="button"
                      onClick={() => setHero({ ...hero, highlights: [...hero.highlights, 'Novo destaque'] })}
                      className="text-xs font-bold text-[#B08D47] hover:underline"
                    >
                      + Adicionar destaque
                    </button>
                  )}
                </div>
                {hero.highlights.map((h, idx) => (
                  <div key={`hero-h-${idx}`} className="flex gap-2">
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={h}
                      onChange={(e) => {
                        const next = [...hero.highlights];
                        next[idx] = e.target.value;
                        setHero({ ...hero, highlights: next });
                      }}
                      className="flex-1 rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                    {canEdit && hero.highlights.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setHero({
                            ...hero,
                            highlights: hero.highlights.filter((_, i) => i !== idx),
                          })
                        }
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: ABOUT */}
          {activeTab === 'about' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">Título da seção</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={about.title}
                  onChange={(e) => setAbout({ ...about, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">Descrição institucional</label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={about.description}
                  onChange={(e) => setAbout({ ...about, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>

              <div className="space-y-3 border-t border-[#E4E7EC] pt-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                    Pilares de Valor (1 a 6)
                  </label>
                  {canEdit && about.pillars.length < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        setAbout({
                          ...about,
                          pillars: [...about.pillars, { title: 'Novo Pilar', description: 'Descrição do pilar.' }],
                        })
                      }
                      className="text-xs font-bold text-[#B08D47] hover:underline"
                    >
                      + Adicionar pilar
                    </button>
                  )}
                </div>

                {about.pillars.map((pillar, idx) => (
                  <div
                    key={`pillar-${idx}`}
                    className="space-y-2 rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#475467]">Pilar 0{idx + 1}</span>
                      {canEdit && about.pillars.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setAbout({
                              ...about,
                              pillars: about.pillars.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-xs font-semibold text-red-700 hover:underline"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={pillar.title}
                      onChange={(e) => {
                        const next = [...about.pillars];
                        next[idx] = { ...pillar, title: e.target.value };
                        setAbout({ ...about, pillars: next });
                      }}
                      className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={pillar.description}
                      onChange={(e) => {
                        const next = [...about.pillars];
                        next[idx] = { ...pillar, description: e.target.value };
                        setAbout({ ...about, pillars: next });
                      }}
                      className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: FEATURES */}
          {activeTab === 'features' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">Título</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={features.title}
                  onChange={(e) => setFeatures({ ...features, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">Subtítulo</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={features.subtitle}
                  onChange={(e) => setFeatures({ ...features, subtitle: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>

              <div className="space-y-3 border-t border-[#E4E7EC] pt-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                    Recursos / Ambientes (1 a 12)
                  </label>
                  {canEdit && features.items.length < 12 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFeatures({
                          ...features,
                          items: [
                            ...features.items,
                            {
                              key: `recurso-${features.items.length + 1}`,
                              title: 'Novo Recurso',
                              description: 'Descrição do recurso.',
                            },
                          ],
                        })
                      }
                      className="text-xs font-bold text-[#B08D47] hover:underline"
                    >
                      + Adicionar recurso
                    </button>
                  )}
                </div>

                {features.items.map((item, idx) => (
                  <div
                    key={`feat-${idx}`}
                    className="space-y-2 rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#475467]">Card 0{idx + 1}</span>
                      {canEdit && features.items.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setFeatures({
                              ...features,
                              items: features.items.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-xs font-semibold text-red-700 hover:underline"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={item.key}
                        onChange={(e) => {
                          const next = [...features.items];
                          next[idx] = { ...item, key: e.target.value };
                          setFeatures({ ...features, items: next });
                        }}
                        placeholder="chave-curta"
                        className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 font-mono text-xs disabled:bg-slate-100"
                      />
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={item.title}
                        onChange={(e) => {
                          const next = [...features.items];
                          next[idx] = { ...item, title: e.target.value };
                          setFeatures({ ...features, items: next });
                        }}
                        placeholder="Título do card"
                        className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm sm:col-span-2 disabled:bg-slate-100"
                      />
                    </div>
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={item.description}
                      onChange={(e) => {
                        const next = [...features.items];
                        next[idx] = { ...item, description: e.target.value };
                        setFeatures({ ...features, items: next });
                      }}
                      className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: CONTACT */}
          {activeTab === 'contact' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#0B1320]">Título</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={contact.title}
                  onChange={(e) => setContact({ ...contact, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#0B1320]">Subtítulo</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={contact.subtitle}
                  onChange={(e) => setContact({ ...contact, subtitle: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">E-mail comercial</label>
                <input
                  type="email"
                  disabled={!canEdit}
                  value={contact.email}
                  onChange={(e) => setContact({ ...contact, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">WhatsApp comercial</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={contact.whatsapp}
                  onChange={(e) => setContact({ ...contact, whatsapp: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">Telefone</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={contact.phone}
                  onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">Horário de atendimento</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={contact.businessHours}
                  onChange={(e) => setContact({ ...contact, businessHours: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#0B1320]">Localização / Endereço</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={contact.address}
                  onChange={(e) => setContact({ ...contact, address: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
            </div>
          )}

          {/* TAB: FOOTER */}
          {activeTab === 'footer' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">Descrição da marca no rodapé</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={footer.brandTagline}
                  onChange={(e) => setFooter({ ...footer, brandTagline: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1320]">Texto de direitos autorais</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={footer.copyrightText}
                  onChange={(e) => setFooter({ ...footer, copyrightText: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>

              <div className="space-y-2 border-t border-[#E4E7EC] pt-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                    Links rápidos do rodapé (até 10)
                  </label>
                  {canEdit && footer.links.length < 10 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFooter({
                          ...footer,
                          links: [...footer.links, { label: 'Novo Link', href: '#planos' }],
                        })
                      }
                      className="text-xs font-bold text-[#B08D47] hover:underline"
                    >
                      + Adicionar link
                    </button>
                  )}
                </div>

                {footer.links.map((lnk, idx) => (
                  <div key={`footer-lnk-${idx}`} className="grid gap-2 sm:grid-cols-12">
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={lnk.label}
                      onChange={(e) => {
                        const next = [...footer.links];
                        next[idx] = { ...lnk, label: e.target.value };
                        setFooter({ ...footer, links: next });
                      }}
                      placeholder="Rótulo"
                      className="rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm sm:col-span-5 disabled:bg-slate-100"
                    />
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={lnk.href}
                      onChange={(e) => {
                        const next = [...footer.links];
                        next[idx] = { ...lnk, href: e.target.value };
                        setFooter({ ...footer, links: next });
                      }}
                      placeholder="#planos ou https://..."
                      className="rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-sm sm:col-span-5 disabled:bg-slate-100"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setFooter({
                            ...footer,
                            links: footer.links.filter((_, i) => i !== idx),
                          })
                        }
                        className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 sm:col-span-2"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {canEdit && (
            <div className="flex justify-end border-t border-[#E4E7EC] pt-4">
              <button
                type="submit"
                disabled={updateCms.isPending}
                className="rounded-lg bg-[#C5A059] px-6 py-2.5 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47] disabled:opacity-60"
              >
                {updateCms.isPending ? 'Salvando seção...' : 'Salvar seção no site público'}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}