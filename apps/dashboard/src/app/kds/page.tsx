"use client";

import {
  ORDER_STATUS_LABELS,
  type KdsOrderDTO,
  type KdsQueueDTO,
  type OrderChannel,
  type OrderDTO,
  type OrderStatus,
} from "@trono/shared";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TronoLogo } from "@/components/brand/trono-logo";
import {
  KioskExitPinModal,
  KioskLockedScreen,
} from "@/components/kiosk/kiosk-exit-pin-modal";
import { errorMessage } from "@/lib/api";
import {
  playKdsCanceledAlert,
  playKdsNewOrderChime,
  unlockKdsAudio,
} from "@/lib/kds-sound";
import {
  clearTerminalSession,
  getRouteForTerminalType,
  getTerminalLockFromError,
  getTerminalSession,
  terminalApi,
  type StoredTerminalSession,
  type TerminalLockInfo,
} from "@/lib/terminal-session";
import { useTerminalRealtime } from "@/lib/use-terminal-realtime";

type KdsFilterStatus = "ALL" | "PENDING" | "PREPARING" | "READY";
type KdsNextStatus = "PREPARING" | "READY" | "DELIVERED";
type SlaTier = "ok" | "warn" | "late";

interface CanceledAlertItem {
  id: string;
  number: number;
  customerName: string | null;
  itemsSummary: string;
  canceledAtIso: string;
}

const CHANNEL_LABELS: Partial<Record<OrderChannel, string>> = {
  TABLE: "Mesa",
  COUNTER: "Balcão",
  KIOSK: "Totem",
  ONLINE: "Online",
};

const SLA_WARN_SECONDS = 10 * 60; // 10 minutos
const SLA_LATE_SECONDS = 15 * 60; // 15 minutos

function getElapsedSeconds(createdAtIso: string, nowMs: number): number {
  const createdMs = Date.parse(createdAtIso);
  if (Number.isNaN(createdMs)) return 0;
  return Math.max(0, Math.floor((nowMs - createdMs) / 1000));
}

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) return `${hours}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

function getSlaTier(elapsedSeconds: number): SlaTier {
  if (elapsedSeconds >= SLA_LATE_SECONDS) return "late";
  if (elapsedSeconds >= SLA_WARN_SECONDS) return "warn";
  return "ok";
}

function getNextTransition(status: OrderStatus): {
  nextStatus: KdsNextStatus;
  label: string;
  buttonClass: string;
} | null {
  switch (status) {
    case "PENDING":
      return {
        nextStatus: "PREPARING",
        label: "Iniciar Preparo",
        buttonClass: "bg-[#C5A059] text-[#0B1320] hover:bg-[#B08D47]",
      };
    case "PREPARING":
      return {
        nextStatus: "READY",
        label: "Marcar Pronto",
        buttonClass: "bg-emerald-500 text-[#0B1320] hover:bg-emerald-400",
      };
    case "READY":
      return {
        nextStatus: "DELIVERED",
        label: "Finalizar / Entregue",
        buttonClass: "bg-sky-400 text-[#0B1320] hover:bg-sky-300",
      };
    default:
      return null;
  }
}

export default function KdsPage() {
  const router = useRouter();

  const [session, setSession] = useState<StoredTerminalSession | null>(null);
  const [bootChecked, setBootChecked] = useState(false);
  const [queue, setQueue] = useState<KdsQueueDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lock, setLock] = useState<TerminalLockInfo | null>(null);

  const [filterStatus, setFilterStatus] = useState<KdsFilterStatus>("ALL");
  const [updatingIds, setUpdatingIds] = useState<Record<string, boolean>>({});
  const [canceledAlerts, setCanceledAlerts] = useState<CanceledAlertItem[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Áudio e Kiosk
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [exitPinOpen, setExitPinOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const initializedRef = useRef(false);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const activeOrdersRef = useRef<KdsOrderDTO[]>([]);
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    activeOrdersRef.current = queue?.orders ?? [];
  }, [queue]);

  // Cronômetro ao vivo (1 segundo) para o semáforo de SLA
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFsChange = () =>
      setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Tenta desbloquear Web Audio no primeiro toque em qualquer parte da tela
  useEffect(() => {
    const tryUnlock = () => {
      void unlockKdsAudio().then((ok) => {
        if (ok) setAudioUnlocked(true);
      });
    };
    window.addEventListener("pointerdown", tryUnlock, { once: true });
    window.addEventListener("keydown", tryUnlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", tryUnlock);
      window.removeEventListener("keydown", tryUnlock);
    };
  }, []);

  // 1. Valida sessão pareada local
  useEffect(() => {
    const stored = getTerminalSession();
    if (!stored) {
      router.replace("/screen-login");
      return;
    }
    if (stored.terminal.type !== "KDS") {
      router.replace(getRouteForTerminalType(stored.terminal.type));
      return;
    }
    setSession(stored);
    setBootChecked(true);
  }, [router]);

  // 2. Carrega fila da cozinha filtrada pela praça do monitor no servidor
  const fetchQueue = useCallback(
    async (opts: { silent?: boolean; chimeOnNew?: boolean } = {}) => {
      if (!session) return;
      if (!opts.silent) setLoading(true);
      setLoadError(null);

      try {
        const data = await terminalApi<KdsQueueDTO>("/api/kds/orders", {
          token: session.token,
        });
        const nextIds = new Set(data.orders.map((o) => o.id));

        if (
          initializedRef.current &&
          opts.chimeOnNew &&
          soundEnabledRef.current
        ) {
          const hasBrandNew = data.orders.some(
            (o) => !knownOrderIdsRef.current.has(o.id),
          );
          if (hasBrandNew) {
            playKdsNewOrderChime();
          }
        }

        knownOrderIdsRef.current = nextIds;
        initializedRef.current = true;
        setQueue(data);
      } catch (err) {
        const lockInfo = getTerminalLockFromError(err);
        if (lockInfo) {
          setLock(lockInfo);
        } else {
          setLoadError(errorMessage(err));
        }
      } finally {
        if (!opts.silent) setLoading(false);
      }
    },
    [session],
  );

  useEffect(() => {
    if (session) {
      void fetchQueue({ silent: false, chimeOnNew: false });
    }
  }, [session, fetchQueue]);

  // 3. Tempo real via Socket.io autenticado pelo token do terminal
  const realtimeStatus = useTerminalRealtime({
    token: lock ? null : (session?.token ?? null),
    onReconnect: () => {
      void fetchQueue({ silent: true, chimeOnNew: true });
    },
    onOrderCreated: () => {
      void fetchQueue({ silent: true, chimeOnNew: true });
    },
    onOrderUpdated: (updated: OrderDTO) => {
      if (updated.status === "CANCELED") {
        const wasOnScreen = activeOrdersRef.current.find(
          (o) => o.id === updated.id,
        );
        if (wasOnScreen) {
          const itemsSummary = wasOnScreen.items
            .map((i) => `${i.quantity}x ${i.productName}`)
            .join(" · ");
          setCanceledAlerts((prev) => {
            if (prev.some((a) => a.id === updated.id)) return prev;
            return [
              {
                id: updated.id,
                number: updated.number,
                customerName: updated.customerName,
                itemsSummary,
                canceledAtIso: updated.updatedAt,
              },
              ...prev,
            ];
          });
          if (soundEnabledRef.current) {
            playKdsCanceledAlert();
          }
        }
      }
      void fetchQueue({ silent: true, chimeOnNew: false });
    },
    onLocked: (lockInfo) => {
      setLock(lockInfo);
    },
  });

  async function handleAdvanceOrder(
    order: KdsOrderDTO,
    nextStatus: KdsNextStatus,
  ) {
    if (!session || updatingIds[order.id]) return;

    setActionError(null);
    setUpdatingIds((prev) => ({ ...prev, [order.id]: true }));

    try {
      await terminalApi<OrderDTO>(`/api/kds/orders/${order.id}/status`, {
        method: "PATCH",
        token: session.token,
        body: { status: nextStatus },
      });

      setQueue((prev) => {
        if (!prev) return prev;
        const nextOrders =
          nextStatus === "DELIVERED"
            ? prev.orders.filter((item) => item.id !== order.id)
            : prev.orders.map((item) =>
                item.id === order.id ? { ...item, status: nextStatus } : item,
              );
        return { ...prev, orders: nextOrders };
      });

      void fetchQueue({ silent: true, chimeOnNew: false });
    } catch (err) {
      const lockInfo = getTerminalLockFromError(err);
      if (lockInfo) {
        setLock(lockInfo);
      } else {
        setActionError(`Pedido #${order.number}: ${errorMessage(err)}`);
        void fetchQueue({ silent: true, chimeOnNew: false });
      }
    } finally {
      setUpdatingIds((prev) => {
        const copy = { ...prev };
        delete copy[order.id];
        return copy;
      });
    }
  }

  async function handleToggleSound() {
    if (!soundEnabled) {
      const unlocked = await unlockKdsAudio();
      setAudioUnlocked(unlocked);
      setSoundEnabled(true);
      if (unlocked) playKdsNewOrderChime();
      return;
    }

    if (!audioUnlocked) {
      const unlocked = await unlockKdsAudio();
      setAudioUnlocked(unlocked);
      if (unlocked) {
        playKdsNewOrderChime();
        return;
      }
    }

    setSoundEnabled(false);
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (
        typeof document.documentElement.requestFullscreen === "function"
      ) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignora em navegadores sem suporte a Fullscreen API
    }
  }

  function handleExitAuthorized() {
    setExitPinOpen(false);
    clearTerminalSession();
    router.replace("/screen-login");
  }

  function handleReturnAfterLock() {
    clearTerminalSession();
    router.replace("/screen-login");
  }

  const orders = queue?.orders ?? [];

  const counts = useMemo(() => {
    let pending = 0;
    let preparing = 0;
    let ready = 0;
    for (const o of orders) {
      if (o.status === "PENDING") pending += 1;
      else if (o.status === "PREPARING") preparing += 1;
      else if (o.status === "READY") ready += 1;
    }
    return { all: orders.length, pending, preparing, ready };
  }, [orders]);

  const visibleOrders = useMemo(() => {
    if (filterStatus === "ALL") return orders;
    return orders.filter((o) => o.status === filterStatus);
  }, [orders, filterStatus]);

  if (lock) {
    return (
      <KioskLockedScreen lock={lock} onReturnToLogin={handleReturnAfterLock} />
    );
  }

  if (!bootChecked || !session) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0B1320] text-sm text-slate-300">
        Inicializando Monitor KDS TRONO...
      </main>
    );
  }

  const tenantName = queue?.terminal.tenantName ?? session.terminal.tenantName;
  const terminalName = queue?.terminal.name ?? session.terminal.name;
  const stationLabel = queue?.terminal.stationName ?? "Todas as praças";

  return (
    <div className="flex min-h-screen flex-col bg-[#070D17] text-white">
      {/* HEADER DE ALTO CONTRASTE */}
      <header className="sticky top-0 z-30 border-b border-[#23334D] bg-[#0B1320] shadow-lg">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <TronoLogo variant="dark" />
            <div className="hidden h-7 w-px bg-[#23334D] sm:block" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-extrabold text-white sm:text-base">
                  {tenantName}
                </p>
                <span className="rounded-md bg-[#C5A059] px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-[#0B1320]">
                  KDS · {stationLabel}
                </span>
              </div>
              <p className="truncate text-xs text-slate-400">
                {terminalName} · Código{" "}
                <code className="font-mono text-slate-300">
                  {session.terminal.accessCode}
                </code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Indicador Realtime */}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#23334D] bg-[#111C2E] px-3 py-1.5 text-xs font-semibold text-slate-200">
              <span
                className={`h-2 w-2 rounded-full ${
                  realtimeStatus === "connected"
                    ? "bg-emerald-400"
                    : realtimeStatus === "connecting"
                      ? "bg-amber-400"
                      : "bg-red-500 animate-pulse"
                }`}
              />
              {realtimeStatus === "connected"
                ? "Ao vivo"
                : realtimeStatus === "connecting"
                  ? "Conectando..."
                  : "Offline — reconectando"}
            </span>

            {/* Controle de Som */}
            <button
              type="button"
              onClick={() => void handleToggleSound()}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                soundEnabled && audioUnlocked
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : soundEnabled
                    ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                    : "border-[#23334D] bg-[#111C2E] text-slate-400"
              }`}
            >
              <span>
                {!soundEnabled
                  ? "Som Mudo"
                  : audioUnlocked
                    ? "Som Ativo"
                    : "Ativar Som"}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                void fetchQueue({ silent: false, chimeOnNew: false })
              }
              className="inline-flex min-h-[38px] items-center rounded-xl border border-[#23334D] bg-[#111C2E] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#C5A059] hover:text-[#C5A059]"
            >
              Atualizar
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="hidden min-h-[38px] items-center rounded-xl border border-[#23334D] bg-[#111C2E] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-[#C5A059] hover:text-[#C5A059] md:inline-flex"
            >
              {isFullscreen ? "Janela" : "Tela cheia"}
            </button>

            <button
              type="button"
              onClick={() => setExitPinOpen(true)}
              title="Sair do modo Kiosk (requer PIN do Gerente)"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#23334D] bg-[#111C2E] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-[#C5A059] hover:text-[#C5A059]"
            >
              <span>Gerente</span>
            </button>
          </div>
        </div>

        {/* Barra de Filtros + Legenda do Semáforo de SLA */}
        <div className="border-t border-[#18263D] bg-[#0B1320]/95">
          <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: "ALL", label: "Fila Ativa", count: counts.all },
                  { key: "PENDING", label: "Pendentes", count: counts.pending },
                  {
                    key: "PREPARING",
                    label: "Em Preparo",
                    count: counts.preparing,
                  },
                  { key: "READY", label: "Prontos", count: counts.ready },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterStatus(tab.key)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                    filterStatus === tab.key
                      ? "bg-[#C5A059] text-[#0B1320]"
                      : "border border-[#23334D] bg-[#111C2E] text-slate-300 hover:border-[#C5A059]"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                      filterStatus === tab.key
                        ? "bg-[#0B1320]/20 text-[#0B1320]"
                        : "bg-[#0B1320] text-[#C5A059]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="hidden items-center gap-4 text-[11px] font-semibold text-slate-300 lg:flex">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />{" "}
                0–10 min (No prazo)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> 10–15
                min (Atenção)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> 15+ min
                (Atrasado)
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
        {/* DESTAQUE DE PEDIDOS CANCELADOS ENQUANTO ESTAVAM NA FILA */}
        {canceledAlerts.length > 0 && (
          <section
            aria-live="assertive"
            className="space-y-2.5 rounded-2xl border-2 border-red-500 bg-red-950/75 p-4 shadow-xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-xs font-black text-white">
                  !
                </span>
                <h2 className="text-sm font-black uppercase tracking-wider text-red-100">
                  Pedido Cancelado — Interromper Preparo (
                  {canceledAlerts.length})
                </h2>
              </div>
              {canceledAlerts.length > 1 && (
                <button
                  type="button"
                  onClick={() => setCanceledAlerts([])}
                  className="rounded-lg border border-red-400/50 bg-red-900/60 px-3 py-1.5 text-xs font-bold text-red-100 hover:bg-red-800"
                >
                  Dispensar todos
                </button>
              )}
            </div>

            <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {canceledAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-red-400/50 bg-[#0B1320] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-base font-black text-red-300 tabular-nums">
                      Pedido #{String(alert.number).padStart(4, "0")} CANCELADO
                    </p>
                    {alert.customerName && (
                      <p className="truncate text-xs font-semibold text-white">
                        {alert.customerName}
                      </p>
                    )}
                    <p className="mt-0.5 truncate text-xs text-slate-300">
                      {alert.itemsSummary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCanceledAlerts((prev) =>
                        prev.filter((item) => item.id !== alert.id),
                      )
                    }
                    className="shrink-0 rounded-xl bg-red-500 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-red-400"
                  >
                    Ciente
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-3 text-sm text-red-200"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs font-bold underline"
            >
              Fechar
            </button>
          </div>
        )}

        {/* FILA DE PEDIDOS */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-72 animate-pulse rounded-2xl border border-[#18263D] bg-[#111C2E]"
              />
            ))}
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-8 text-center">
            <p className="text-sm font-semibold text-red-200">{loadError}</p>
            <button
              type="button"
              onClick={() =>
                void fetchQueue({ silent: false, chimeOnNew: false })
              }
              className="mt-4 rounded-xl bg-[#C5A059] px-5 py-2.5 text-sm font-extrabold text-[#0B1320]"
            >
              Tentar novamente
            </button>
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-[#18263D] bg-[#0B1320] p-12 text-center">
            <p className="text-xl font-extrabold text-white">Cozinha em dia</p>
            <p className="mt-2 max-w-md text-sm text-slate-400">
              {filterStatus === "ALL"
                ? "Nenhum pedido aguardando preparo nesta praça no momento. Novos pedidos do Totem ou do Painel aparecerão aqui automaticamente."
                : "Nenhum pedido encontrado neste filtro."}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visibleOrders.map((order) => {
              const elapsedSec = getElapsedSeconds(order.createdAt, nowMs);
              const slaTier = getSlaTier(elapsedSec);
              const transition = getNextTransition(order.status);
              const isBusy = Boolean(updatingIds[order.id]);

              const borderClass =
                order.status === "READY"
                  ? "border-sky-400/70"
                  : slaTier === "late"
                    ? "border-red-500 ring-1 ring-red-500/50"
                    : slaTier === "warn"
                      ? "border-amber-400"
                      : "border-emerald-500/70";

              const timerBadgeClass =
                slaTier === "late"
                  ? "bg-red-500 text-white animate-pulse"
                  : slaTier === "warn"
                    ? "bg-amber-400 text-[#0B1320]"
                    : "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40";

              const statusBadgeClass =
                order.status === "PENDING"
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40"
                  : order.status === "PREPARING"
                    ? "bg-[#C5A059]/20 text-[#C5A059] ring-1 ring-[#C5A059]/40"
                    : "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40";

              return (
                <article
                  key={order.id}
                  className={`flex flex-col justify-between overflow-hidden rounded-2xl border-2 bg-[#111C2E] shadow-xl ${borderClass}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 border-b border-[#23334D] bg-[#0B1320] px-4 py-3.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-2xl font-black tracking-tight text-white tabular-nums">
                            #{String(order.number).padStart(4, "0")}
                          </span>
                          <span className="rounded bg-[#18263D] px-2 py-0.5 text-[11px] font-bold text-slate-200">
                            {CHANNEL_LABELS[order.channel] ?? order.channel}
                          </span>
                        </div>
                        {order.customerName && (
                          <p className="mt-1 text-xs font-bold text-[#C5A059]">
                            {order.customerName}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1.5">
                        <span
                          className={`rounded-lg px-2.5 py-1 font-mono text-sm font-black tabular-nums ${timerBadgeClass}`}
                        >
                          {formatDuration(elapsedSec)}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${statusBadgeClass}`}
                        >
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                    </div>

                    <div className="p-4">
                      <ul className="divide-y divide-[#23334D]">
                        {order.items.map((item) => (
                          <li
                            key={item.id}
                            className="py-2.5 first:pt-0 last:pb-0"
                          >
                            <div className="flex items-start gap-2.5">
                              <span className="flex h-7 min-w-[34px] shrink-0 items-center justify-center rounded-lg bg-[#0B1320] px-1.5 font-mono text-sm font-black text-[#C5A059] tabular-nums">
                                {item.quantity}x
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-base font-extrabold leading-snug text-white">
                                  {item.productName}
                                </p>
                                {!queue?.terminal.stationId &&
                                  item.stationName && (
                                    <span className="mt-1 inline-block rounded bg-[#18263D] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                                      {item.stationName}
                                    </span>
                                  )}
                                {item.notes && (
                                  <p className="mt-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-200">
                                    Obs.: {item.notes}
                                  </p>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>

                      {order.notes && (
                        <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
                          <strong className="uppercase tracking-wider text-amber-300">
                            Nota do Pedido:
                          </strong>{" "}
                          {order.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  {transition && (
                    <div className="border-t border-[#23334D] bg-[#0B1320] p-3.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleAdvanceOrder(order, transition.nextStatus)
                        }
                        className={`flex min-h-[52px] w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-black uppercase tracking-wider shadow-md transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${transition.buttonClass}`}
                      >
                        {isBusy ? "Atualizando..." : transition.label}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* MODAL PIN DO GERENTE PARA SAIR DO MODO KIOSK */}
      <KioskExitPinModal
        open={exitPinOpen}
        terminalName={`${terminalName} (${stationLabel})`}
        token={session.token}
        onClose={() => setExitPinOpen(false)}
        onAuthorized={handleExitAuthorized}
      />
    </div>
  );
}
