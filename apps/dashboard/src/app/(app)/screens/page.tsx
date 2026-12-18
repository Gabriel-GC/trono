'use client';

import {
  ROLE_LABELS,
  type CreateScreenResponseDTO,
  type ScreenDTO,
  type StationDTO,
  type TerminalType,
} from '@trono/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api';
import {
  useCreateScreen,
  useCreateStation,
  useDeleteScreen,
  useRevokeScreen,
  useScreensSummary,
  useUpdateKioskExitPin,
  useUpdateScreen,
} from '@/lib/queries';
import { useTenant } from '@/lib/tenant-context';

function formatDateTimeBR(iso: string | null): string {
  if (!iso) return 'Nunca conectado';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(d);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function ScreensPage() {
  const { tenant, can } = useTenant();
  const canRead = can('terminals:read');
  const canManage = can('terminals:manage');

  const summaryQuery = useScreensSummary(canRead);
  const updateScreen = useUpdateScreen();
  const revokeScreen = useRevokeScreen();
  const deleteScreen = useDeleteScreen();
  const updateKioskPin = useUpdateKioskExitPin();

  const [filterType, setFilterType] = useState<'ALL' | TerminalType>('ALL');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingScreen, setEditingScreen] = useState<ScreenDTO | null>(null);
  const [pairingInfo, setPairingInfo] = useState<{
    name: string;
    type: TerminalType;
    accessCode: string;
    pin?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [kioskPin, setKioskPin] = useState('');
  const [kioskPinMsg, setKioskPinMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const visibleScreens = useMemo(() => {
    const all = summaryQuery.data?.screens ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((s) => {
      if (filterType !== 'ALL' && s.type !== filterType) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.accessCode.toLowerCase().includes(q) ||
        (s.tableOrLabel ?? '').toLowerCase().includes(q) ||
        (s.stationName ?? '').toLowerCase().includes(q)
      );
    });
  }, [summaryQuery.data?.screens, filterType, search]);

  if (!canRead) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Seu perfil ({ROLE_LABELS[tenant.role]}) não possui permissão para gerenciar telas e terminais.
      </div>
    );
  }

  if (summaryQuery.isPending) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-28 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
          <div className="h-28 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
        </div>
        <div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
      </div>
    );
  }

  if (summaryQuery.isError) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        <p className="font-semibold">Erro ao carregar telas: {errorMessage(summaryQuery.error)}</p>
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

  const { screens, stations, hasKioskExitPin, limits } = summaryQuery.data;
  const consumerFull = limits.consumer.active >= limits.consumer.max;
  const kdsFull = limits.kds.active >= limits.kds.max;
  const bothFull = consumerFull && kdsFull;
  const hasDowngradeExceed = limits.consumer.exceeded || limits.kds.exceeded;

  async function handleCopy(key: string, value: string) {
    const ok = await copyText(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    }
  }

  async function handleRevoke(screen: ScreenDTO) {
    if (
      !window.confirm(
        `Desvincular o dispositivo conectado em "${screen.name}"? O tablet/TV atual será desconectado imediatamente.`,
      )
    ) {
      return;
    }
    setBanner(null);
    try {
      await revokeScreen.mutateAsync(screen.id);
      setBanner({ type: 'success', text: `Dispositivo de "${screen.name}" desvinculado.` });
    } catch (err) {
      setBanner({ type: 'error', text: errorMessage(err) });
    }
  }

  async function handleToggleActive(screen: ScreenDTO) {
    const label = screen.isActive ? 'desativar' : 'reativar';
    if (!window.confirm(`Deseja ${label} a tela "${screen.name}"?`)) return;
    setBanner(null);
    try {
      await updateScreen.mutateAsync({
        id: screen.id,
        input: { isActive: !screen.isActive },
      });
      setBanner({
        type: 'success',
        text: `Tela "${screen.name}" ${screen.isActive ? 'desativada' : 'reativada'}.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: errorMessage(err) });
    }
  }

  async function handleDelete(screen: ScreenDTO) {
    if (!window.confirm(`Excluir definitivamente a tela "${screen.name}" (${screen.accessCode})?`)) return;
    setBanner(null);
    try {
      await deleteScreen.mutateAsync(screen.id);
      setBanner({ type: 'success', text: `Tela "${screen.name}" excluída.` });
    } catch (err) {
      setBanner({ type: 'error', text: errorMessage(err) });
    }
  }

  async function handleSaveKioskPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setKioskPinMsg(null);
    try {
      await updateKioskPin.mutateAsync({ pin: kioskPin.trim() });
      setKioskPin('');
      setKioskPinMsg({ type: 'success', text: 'PIN do Gerente (Saída Kiosk) atualizado com sucesso.' });
    } catch (err) {
      setKioskPinMsg({ type: 'error', text: errorMessage(err) });
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">
            Telas &amp; Terminais
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Administre totens de autoatendimento (Cliente-Final) e monitores de cozinha (KDS) com trava de sessão única.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={summaryQuery.isFetching}
            onClick={() => void summaryQuery.refetch()}
            className="rounded-xl border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-xs font-bold text-[#0B1320] shadow-sm transition hover:border-[#C5A059] disabled:opacity-50"
          >
            {summaryQuery.isFetching ? 'Atualizando...' : 'Atualizar'}
          </button>

          {canManage && (
            <button
              type="button"
              disabled={bothFull}
              title={
                bothFull
                  ? 'Limites de Totens e KDS do plano atingidos. Desative uma tela ou solicite upgrade.'
                  : 'Cadastrar nova tela'
              }
              onClick={() => setCreateOpen(true)}
              className="rounded-xl bg-[#C5A059] px-4 py-2.5 text-sm font-extrabold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-50"
            >
              + Nova Tela
            </button>
          )}
        </div>
      </div>

      {/* Medidores do Plano */}
      <div className="grid gap-4 md:grid-cols-2">
        <LimitGaugeCard
          title="Telas Cliente-Final (Totem / Mesa)"
          subtitle={`Plano ${limits.planName ?? 'Atual'}`}
          active={limits.consumer.active}
          max={limits.consumer.max}
          exceeded={limits.consumer.exceeded}
        />
        <LimitGaugeCard
          title="Telas de Cozinha (KDS)"
          subtitle={`Plano ${limits.planName ?? 'Atual'}`}
          active={limits.kds.active}
          max={limits.kds.max}
          exceeded={limits.kds.exceeded}
        />
      </div>

      {hasDowngradeExceed && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Atenção ao limite do plano:</strong> há mais telas ativas do que o limite contratado atualmente.
          Nenhuma tela foi apagada automaticamente, mas novas criações ficam bloqueadas até desativar as telas extras ou fazer upgrade.
        </div>
      )}

      {banner && (
        <div
          className={`flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-sm ${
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

      {/* Abas de filtro + busca rápida */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E7EC] bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'ALL', label: `Todas (${screens.length})` },
            {
              key: 'CONSUMER',
              label: `Cliente-Final (${screens.filter((s) => s.type === 'CONSUMER').length})`,
            },
            { key: 'KDS', label: `Cozinha KDS (${screens.filter((s) => s.type === 'KDS').length})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterType(tab.key as 'ALL' | TerminalType)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                filterType === tab.key
                  ? 'bg-[#0B1320] text-[#C5A059]'
                  : 'border border-[#D0D5DD] bg-white text-[#475467] hover:border-[#C5A059]'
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
          placeholder="Buscar nome, código, mesa ou praça..."
          className="w-full rounded-xl border border-[#D0D5DD] bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#0B1320] outline-none focus:border-[#C5A059] focus:bg-white sm:w-64"
        />
      </div>

      {/* Lista de Telas */}
      {visibleScreens.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E7EC] bg-white p-10 text-center text-sm text-[#475467]">
          Nenhuma tela encontrada neste filtro.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleScreens.map((screen) => {
            const paired = Boolean(screen.activeDeviceId);
            return (
              <article
                key={screen.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition hover:border-[#C5A059]/60 ${
                  screen.isActive ? 'border-[#E4E7EC]' : 'border-slate-200 opacity-70'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-extrabold text-[#0B1320]">{screen.name}</h2>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            screen.type === 'CONSUMER'
                              ? 'bg-[#0B1320] text-[#C5A059]'
                              : 'bg-sky-100 text-sky-900'
                          }`}
                        >
                          {screen.type === 'CONSUMER' ? 'Cliente-Final' : 'Cozinha KDS'}
                        </span>
                        {!screen.isActive && (
                          <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            Desativada
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#475467]">
                        {screen.type === 'KDS'
                          ? `Praça vinculada: ${screen.stationName ?? 'Todas as praças'}`
                          : `Identificação: ${screen.tableOrLabel ?? 'Totem / Salão'}`}
                      </p>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        paired ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${paired ? 'bg-emerald-600' : 'bg-slate-400'}`}
                      />
                      {paired ? 'Pareado' : 'Aguardando pareamento'}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] px-3.5 py-2.5 text-xs">
                    <div>
                      <span className="text-[#475467]">Código de acesso: </span>
                      <code className="font-mono text-sm font-bold text-[#0B1320]">{screen.accessCode}</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(`code-${screen.id}`, screen.accessCode)}
                      className="font-bold text-[#B08D47] hover:underline"
                    >
                      {copiedKey === `code-${screen.id}` ? 'Copiado!' : 'Copiar código'}
                    </button>
                  </div>

                  <p className="mt-2.5 text-[11px] text-[#475467] tabular-nums">
                    Última atividade: {formatDateTimeBR(screen.lastSeenAt)}
                  </p>
                </div>

                {canManage && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E4E7EC] pt-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPairingInfo({
                          name: screen.name,
                          type: screen.type,
                          accessCode: screen.accessCode,
                        })
                      }
                      className="rounded-xl bg-[#0B1320] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#18263D]"
                    >
                      Parear
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingScreen(screen)}
                      className="rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                    >
                      Editar / PIN
                    </button>
                    {paired && (
                      <button
                        type="button"
                        disabled={revokeScreen.isPending}
                        onClick={() => void handleRevoke(screen)}
                        className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                      >
                        Desvincular
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={updateScreen.isPending}
                      onClick={() => void handleToggleActive(screen)}
                      className="rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                    >
                      {screen.isActive ? 'Desativar' : 'Reativar'}
                    </button>
                    <button
                      type="button"
                      disabled={deleteScreen.isPending}
                      onClick={() => void handleDelete(screen)}
                      className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                    >
                      Excluir
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Card de Segurança: PIN do Gerente (Saída do Modo Kiosk) */}
      {can('kiosk-pin:manage') && (
        <section className="rounded-2xl border border-[#C5A059]/35 bg-[#0B1320] p-6 text-white shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <span className="inline-block rounded bg-[#C5A059]/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#C5A059]">
                Segurança Modo Kiosk
              </span>
              <h2 className="mt-2 text-lg font-extrabold text-white">
                PIN do Gerente para Saída das Telas
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Este PIN numérico (4 a 12 caracteres) é exigido nos tablets de Totem e monitores da Cozinha (KDS)
                sempre que alguém tentar sair da tela travada ou reconfigurar o dispositivo.
              </p>
              <p className="mt-2 text-xs text-slate-400">
                Status atual:{' '}
                <strong className={hasKioskExitPin ? 'text-emerald-400' : 'text-amber-300'}>
                  {hasKioskExitPin ? 'PIN configurado' : 'Ainda não configurado'}
                </strong>
              </p>
            </div>

            <form onSubmit={handleSaveKioskPin} className="flex w-full max-w-sm flex-col gap-2 sm:flex-row">
              <input
                type="password"
                required
                minLength={4}
                maxLength={12}
                value={kioskPin}
                onChange={(e) => setKioskPin(e.target.value)}
                placeholder="Novo PIN (ex.: 1234)"
                className="flex-1 rounded-xl border border-[#23334D] bg-[#111C2E] px-3.5 py-2 text-sm font-mono text-white placeholder:text-slate-500 outline-none focus:border-[#C5A059]"
              />
              <button
                type="submit"
                disabled={updateKioskPin.isPending}
                className="rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-extrabold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
              >
                {updateKioskPin.isPending ? 'Salvando...' : 'Atualizar PIN'}
              </button>
            </form>
          </div>
          {kioskPinMsg && (
            <p
              className={`mt-3 text-xs font-semibold ${
                kioskPinMsg.type === 'success' ? 'text-emerald-400' : 'text-red-300'
              }`}
            >
              {kioskPinMsg.text}
            </p>
          )}
        </section>
      )}

      {/* Modal Nova Tela */}
      {createOpen && (
        <CreateScreenModal
          stations={stations}
          consumerFull={consumerFull}
          kdsFull={kdsFull}
          onClose={() => setCreateOpen(false)}
          onCreated={(res: CreateScreenResponseDTO) => {
            setCreateOpen(false);
            setPairingInfo({
              name: res.screen.name,
              type: res.screen.type,
              accessCode: res.pairing.accessCode,
              pin: res.pairing.pin,
            });
          }}
        />
      )}

      {/* Modal Editar Tela / Redefinir PIN */}
      {editingScreen && (
        <EditScreenModal
          screen={editingScreen}
          stations={stations}
          onClose={() => setEditingScreen(null)}
          onSaved={() => {
            setEditingScreen(null);
            setBanner({ type: 'success', text: 'Configurações da tela atualizadas.' });
          }}
        />
      )}

      {/* Modal de Pareamento */}
      {pairingInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#C5A059]/40 bg-[#0B1320] p-6 text-white shadow-2xl">
            <span className="inline-block rounded bg-[#C5A059]/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#C5A059]">
              Pareamento de Dispositivo
            </span>
            <h2 className="mt-2 text-lg font-extrabold text-white">{pairingInfo.name}</h2>
            <p className="mt-1 text-xs text-slate-300">
              Abra o endereço abaixo no tablet ou TV na mesma rede Wi-Fi e informe o código e o PIN desta tela.
            </p>

            <div className="mt-4 space-y-3 rounded-xl border border-[#23334D] bg-[#111C2E] p-4 text-sm">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-400">URL de Pareamento</p>
                <p className="mt-0.5 break-all font-mono text-xs text-sky-300">
                  {typeof window !== 'undefined' ? `${window.location.origin}/screen-login` : '/screen-login'}
                </p>
              </div>
              <div className="flex items-center justify-between border-t border-[#23334D] pt-3">
                <span className="text-slate-400">Código de Acesso</span>
                <code className="font-mono text-base font-extrabold text-[#C5A059]">
                  {pairingInfo.accessCode}
                </code>
              </div>
              {pairingInfo.pin && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">PIN da Tela</span>
                  <code className="font-mono text-base font-bold text-white">{pairingInfo.pin}</code>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Ambiente Isolado</span>
                <span className="text-xs font-semibold text-slate-200">
                  {pairingInfo.type === 'CONSUMER' ? '/totem (Somente Cardápio)' : '/kds (Somente Cozinha)'}
                </span>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const origin = typeof window !== 'undefined' ? window.location.origin : '';
                  const lines = [
                    `Pareamento TRONO — ${pairingInfo.name}`,
                    `URL: ${origin}/screen-login`,
                    `Código: ${pairingInfo.accessCode}`,
                    ...(pairingInfo.pin ? [`PIN: ${pairingInfo.pin}`] : []),
                  ];
                  void handleCopy('pairing-all', lines.join('\n'));
                }}
                className="rounded-xl bg-[#C5A059] px-4 py-2 text-xs font-extrabold text-[#0B1320] hover:bg-[#B08D47]"
              >
                {copiedKey === 'pairing-all' ? 'Dados copiados!' : 'Copiar instruções'}
              </button>
              <button
                type="button"
                onClick={() => setPairingInfo(null)}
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

function LimitGaugeCard({
  title,
  subtitle,
  active,
  max,
  exceeded,
}: {
  title: string;
  subtitle: string;
  active: number;
  max: number;
  exceeded: boolean;
}) {
  const full = active >= max;
  const pct = max > 0 ? Math.min(100, Math.round((active / max) * 100)) : 100;

  return (
    <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#475467]">{title}</p>
          <p className="mt-0.5 text-[11px] text-[#475467]">{subtitle}</p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
            exceeded
              ? 'bg-red-100 text-red-800'
              : full
                ? 'bg-amber-100 text-amber-900'
                : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {active} / {max} ativas
        </span>
      </div>
      <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all ${
            exceeded ? 'bg-red-500' : full ? 'bg-amber-500' : 'bg-[#C5A059]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function CreateScreenModal({
  stations,
  consumerFull,
  kdsFull,
  onClose,
  onCreated,
}: {
  stations: StationDTO[];
  consumerFull: boolean;
  kdsFull: boolean;
  onClose: () => void;
  onCreated: (res: CreateScreenResponseDTO) => void;
}) {
  const createScreen = useCreateScreen();
  const createStation = useCreateStation();

  const [type, setType] = useState<TerminalType>(!consumerFull ? 'CONSUMER' : 'KDS');
  const [name, setName] = useState('');
  const [tableOrLabel, setTableOrLabel] = useState('');
  const [stationId, setStationId] = useState(stations[0]?.id ?? '');
  const [newStationName, setNewStationName] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [pin, setPin] = useState('1111');
  const [error, setError] = useState<string | null>(null);

  async function handleQuickStation() {
    if (newStationName.trim().length < 2) return;
    setError(null);
    try {
      const created = await createStation.mutateAsync({ name: newStationName.trim() });
      setStationId(created.id);
      setNewStationName('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    try {
      const res = await createScreen.mutateAsync({
        name: name.trim(),
        type,
        pin: pin.trim(),
        ...(accessCode.trim() ? { accessCode: accessCode.trim().toUpperCase() } : {}),
        ...(type === 'CONSUMER'
          ? { tableOrLabel: tableOrLabel.trim() || null }
          : { stationId: stationId || null }),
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
        className="w-full max-w-lg rounded-2xl border border-[#E4E7EC] bg-white p-6 shadow-2xl"
      >
        <h2 className="text-lg font-extrabold text-[#0B1320]">Nova Tela / Terminal</h2>
        <p className="mt-1 text-xs text-[#475467]">
          Cada tela recebe um código único de pareamento e opera isolada no seu papel operacional.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={consumerFull}
              onClick={() => setType('CONSUMER')}
              className={`rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                type === 'CONSUMER'
                  ? 'border-[#C5A059] bg-[#0B1320] text-white'
                  : 'border-[#D0D5DD] bg-white text-[#0B1320]'
              }`}
            >
              <p className="text-sm font-bold">Cliente-Final</p>
              <p className={`mt-0.5 text-[11px] ${type === 'CONSUMER' ? 'text-slate-300' : 'text-[#475467]'}`}>
                {consumerFull ? 'Limite do plano atingido' : 'Totem ou Tablet na mesa'}
              </p>
            </button>

            <button
              type="button"
              disabled={kdsFull}
              onClick={() => setType('KDS')}
              className={`rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                type === 'KDS'
                  ? 'border-[#C5A059] bg-[#0B1320] text-white'
                  : 'border-[#D0D5DD] bg-white text-[#0B1320]'
              }`}
            >
              <p className="text-sm font-bold">Cozinha (KDS)</p>
              <p className={`mt-0.5 text-[11px] ${type === 'KDS' ? 'text-slate-300' : 'text-[#475467]'}`}>
                {kdsFull ? 'Limite do plano atingido' : 'Monitor de preparo por praça'}
              </p>
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Nome da Tela *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={type === 'CONSUMER' ? 'Ex.: Totem Entrada 03' : 'Ex.: Cozinha Bar'}
              className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>

          {type === 'CONSUMER' ? (
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">Mesa ou Rótulo (opcional)</label>
              <input
                type="text"
                value={tableOrLabel}
                onChange={(e) => setTableOrLabel(e.target.value)}
                placeholder="Ex.: Totem 03 ou Mesa 04"
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#0B1320]">Praça da Cozinha (opcional)</label>
              <select
                value={stationId}
                onChange={(e) => setStationId(e.target.value)}
                className="w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
              >
                <option value="">Todas as praças</option>
                {stations.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newStationName}
                  onChange={(e) => setNewStationName(e.target.value)}
                  placeholder="Ou criar nova praça (ex.: Chapa, Bar)"
                  className="flex-1 rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs outline-none focus:border-[#C5A059]"
                />
                <button
                  type="button"
                  disabled={createStation.isPending}
                  onClick={() => void handleQuickStation()}
                  className="rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059]"
                >
                  + Praça
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">
                Código de Acesso (opcional)
              </label>
              <input
                type="text"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                placeholder="Automático se vazio"
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 font-mono text-sm uppercase outline-none focus:border-[#C5A059]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">PIN da Tela (4–12 chars) *</label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={12}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 font-mono text-sm outline-none focus:border-[#C5A059]"
              />
            </div>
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
            disabled={createScreen.isPending}
            className="rounded-xl bg-[#C5A059] px-5 py-2 text-sm font-extrabold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
          >
            {createScreen.isPending ? 'Criando...' : 'Criar Tela'}
          </button>
        </div>
      </form>
    </div>
  );
}

function EditScreenModal({
  screen,
  stations,
  onClose,
  onSaved,
}: {
  screen: ScreenDTO;
  stations: StationDTO[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const updateScreen = useUpdateScreen();
  const [name, setName] = useState(screen.name);
  const [tableOrLabel, setTableOrLabel] = useState(screen.tableOrLabel ?? '');
  const [stationId, setStationId] = useState(screen.stationId ?? '');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await updateScreen.mutateAsync({
        id: screen.id,
        input: {
          name: name.trim(),
          ...(screen.type === 'CONSUMER'
            ? { tableOrLabel: tableOrLabel.trim() || null }
            : { stationId: stationId || null }),
          ...(pin.trim() ? { pin: pin.trim() } : {}),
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
        <h2 className="text-lg font-extrabold text-[#0B1320]">Editar — {screen.accessCode}</h2>
        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">Nome da Tela</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          {screen.type === 'CONSUMER' ? (
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">Mesa ou Rótulo</label>
              <input
                type="text"
                value={tableOrLabel}
                onChange={(e) => setTableOrLabel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-[#0B1320]">Praça da Cozinha</label>
              <select
                value={stationId}
                onChange={(e) => setStationId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
              >
                <option value="">Todas as praças</option>
                {stations.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#0B1320]">
              Redefinir PIN da Tela (deixe em branco para manter o atual)
            </label>
            <input
              type="text"
              minLength={4}
              maxLength={12}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Manter PIN atual"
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
            disabled={updateScreen.isPending}
            className="rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-extrabold text-[#0B1320] hover:bg-[#B08D47] disabled:opacity-60"
          >
            {updateScreen.isPending ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </div>
  );
}