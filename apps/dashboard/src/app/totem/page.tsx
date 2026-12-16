"use client";

import type { OrderDTO, TotemMenuDTO, TotemProductDTO } from "@trono/shared";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TronoLogo } from "@/components/brand/trono-logo";
import {
  KioskExitPinModal,
  KioskLockedScreen,
} from "@/components/kiosk/kiosk-exit-pin-modal";
import { TotemOrderTracker } from "@/components/totem/totem-order-tracker";
import { ApiError, errorMessage } from "@/lib/api";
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

interface CartEntry {
  key: string;
  productId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  notes: string;
}

function formatMoneyBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

/** Gera chave de idempotência compatível com HTTP na LAN (sem depender só de crypto.randomUUID). */
function generateIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 10);
  return `totem-${Date.now().toString(36)}-${rand}-${rand2}`;
}

function makeCartKey(productId: string, notes: string): string {
  return `${productId}::${notes.trim().toLowerCase()}`;
}

export default function TotemPage() {
  const router = useRouter();

  const [session, setSession] = useState<StoredTerminalSession | null>(null);
  const [bootChecked, setBootChecked] = useState(false);
  const [menu, setMenu] = useState<TotemMenuDTO | null>(null);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lock, setLock] = useState<TerminalLockInfo | null>(null);

  // Navegação do cardápio
  const [activeCategoryId, setActiveCategoryId] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] =
    useState<TotemProductDTO | null>(null);
  const [modalQty, setModalQty] = useState(1);
  const [modalNotes, setModalNotes] = useState("");

  // Carrinho e checkout
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  // Acompanhamento de pedido recém-enviado
  const [trackedOrder, setTrackedOrder] = useState<OrderDTO | null>(null);
  const trackedOrderIdRef = useRef<string | null>(null);

  // Modo Kiosk
  const [exitPinOpen, setExitPinOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    trackedOrderIdRef.current = trackedOrder?.id ?? null;
  }, [trackedOrder]);

  useEffect(() => {
    const onFsChange = () =>
      setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // 1. Valida sessão pareada local
  useEffect(() => {
    const stored = getTerminalSession();
    if (!stored) {
      router.replace("/screen-login");
      return;
    }
    if (stored.terminal.type !== "CONSUMER") {
      router.replace(getRouteForTerminalType(stored.terminal.type));
      return;
    }
    setSession(stored);
    setBootChecked(true);
  }, [router]);

  // 2. Carrega / atualiza cardápio da API isolada do Totem
  const fetchMenu = useCallback(
    async (silent = false) => {
      if (!session) return;
      if (!silent) setLoadingMenu(true);
      setLoadError(null);

      try {
        const data = await terminalApi<TotemMenuDTO>("/api/totem/menu", {
          token: session.token,
        });
        setMenu(data);
        setCart((prev) => {
          const byId = new Map(data.products.map((p) => [p.id, p]));
          return prev.map((entry) => {
            const latest = byId.get(entry.productId);
            if (!latest) return entry;
            return {
              ...entry,
              name: latest.name,
              unitPriceCents: latest.priceCents,
            };
          });
        });
      } catch (err) {
        const lockInfo = getTerminalLockFromError(err);
        if (lockInfo) {
          setLock(lockInfo);
        } else {
          setLoadError(errorMessage(err));
        }
      } finally {
        if (!silent) setLoadingMenu(false);
      }
    },
    [session],
  );

  const syncTrackedOrder = useCallback(async () => {
    if (!session || !trackedOrderIdRef.current) return;
    try {
      const latest = await terminalApi<OrderDTO>(
        `/api/totem/orders/${trackedOrderIdRef.current}`,
        {
          token: session.token,
        },
      );
      setTrackedOrder(latest);
    } catch (err) {
      const lockInfo = getTerminalLockFromError(err);
      if (lockInfo) setLock(lockInfo);
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      void fetchMenu(false);
    }
  }, [session, fetchMenu]);

  // 3. Tempo real via Socket.io autenticado pelo token do terminal
  const realtimeStatus = useTerminalRealtime({
    token: lock ? null : (session?.token ?? null),
    onMenuChanged: () => {
      void fetchMenu(true);
    },
    onReconnect: () => {
      void fetchMenu(true);
      void syncTrackedOrder();
    },
    onOrderUpdated: (updated) => {
      if (
        trackedOrderIdRef.current &&
        updated.id === trackedOrderIdRef.current
      ) {
        setTrackedOrder(updated);
      }
    },
    onLocked: (lockInfo) => {
      setLock(lockInfo);
    },
  });

  // Invalida a chave de idempotência sempre que o carrinho ou observações mudarem
  const invalidateIdempotencyKey = useCallback(() => {
    idempotencyKeyRef.current = null;
    setCheckoutError(null);
  }, []);

  const productsById = useMemo(() => {
    return new Map((menu?.products ?? []).map((p) => [p.id, p]));
  }, [menu]);

  const unavailableInCart = useMemo(() => {
    return cart.filter((entry) => {
      const prod = productsById.get(entry.productId);
      return !prod || !prod.isAvailable;
    });
  }, [cart, productsById]);

  const cartItemsCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const cartTotalCents = useMemo(
    () =>
      cart.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0),
    [cart],
  );

  const filteredProducts = useMemo(() => {
    const list = menu?.products ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (activeCategoryId !== "ALL" && p.categoryId !== activeCategoryId)
        return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [menu, activeCategoryId, search]);

  function openProductModal(product: TotemProductDTO) {
    if (!product.isAvailable) return;
    setSelectedProduct(product);
    setModalQty(1);
    setModalNotes("");
  }

  function addItemToCart(
    product: TotemProductDTO,
    quantity: number,
    notes: string,
  ) {
    if (!product.isAvailable || quantity < 1) return;
    const cleanNotes = notes.trim();
    const key = makeCartKey(product.id, cleanNotes);

    invalidateIdempotencyKey();
    setCart((prev) => {
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        return prev.map((item) =>
          item.key === key
            ? { ...item, quantity: Math.min(99, item.quantity + quantity) }
            : item,
        );
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          name: product.name,
          unitPriceCents: product.priceCents,
          quantity: Math.min(99, quantity),
          notes: cleanNotes,
        },
      ];
    });
  }

  function updateCartQuantity(key: string, delta: number) {
    invalidateIdempotencyKey();
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key
            ? { ...item, quantity: Math.min(99, item.quantity + delta) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  function removeUnavailableItems() {
    invalidateIdempotencyKey();
    setCart((prev) =>
      prev.filter((entry) => {
        const prod = productsById.get(entry.productId);
        return Boolean(prod && prod.isAvailable);
      }),
    );
  }

  async function handleSubmitOrder() {
    if (
      !session ||
      submitting ||
      cart.length === 0 ||
      unavailableInCart.length > 0
    )
      return;

    setSubmitting(true);
    setCheckoutError(null);

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }

    try {
      const created = await terminalApi<OrderDTO>("/api/totem/orders", {
        method: "POST",
        token: session.token,
        body: {
          customerName: customerName.trim() || null,
          notes: orderNotes.trim() || null,
          idempotencyKey: idempotencyKeyRef.current,
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            notes: item.notes.trim() || null,
          })),
        },
      });

      idempotencyKeyRef.current = null;
      setCart([]);
      setCustomerName("");
      setOrderNotes("");
      setMobileCartOpen(false);
      setTrackedOrder(created);
    } catch (err) {
      const lockInfo = getTerminalLockFromError(err);
      if (lockInfo) {
        setLock(lockInfo);
      } else if (err instanceof ApiError && err.status === 409) {
        // Produto esgotou entre a montagem do carrinho e o envio — recarrega cardápio preservando o carrinho
        setCheckoutError(errorMessage(err));
        idempotencyKeyRef.current = null;
        void fetchMenu(true);
      } else {
        setCheckoutError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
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

  if (lock) {
    return (
      <KioskLockedScreen lock={lock} onReturnToLogin={handleReturnAfterLock} />
    );
  }

  if (!bootChecked || !session) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0B1320] text-sm text-slate-300">
        Inicializando Totem TRONO...
      </main>
    );
  }

  const tenantName = menu?.terminal.tenantName ?? session.terminal.tenantName;
  const terminalLabel =
    menu?.terminal.tableOrLabel ??
    session.terminal.tableOrLabel ??
    menu?.terminal.name ??
    session.terminal.name;

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7F9] text-[#0B1320]">
      {/* HEADER MODO KIOSK (isolado do painel administrativo) */}
      <header className="sticky top-0 z-30 border-b border-[#23334D] bg-[#0B1320] text-white shadow-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <TronoLogo variant="dark" />
            <div className="hidden h-7 w-px bg-[#23334D] sm:block" />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-white sm:text-base">
                {tenantName}
              </p>
              <p className="truncate text-xs font-semibold text-[#C5A059]">
                {terminalLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span
              title="Status da conexão em tempo real"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#23334D] bg-[#111C2E] px-3 py-1.5 text-xs font-semibold text-slate-200"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  realtimeStatus === "connected"
                    ? "bg-emerald-400"
                    : realtimeStatus === "connecting"
                      ? "bg-amber-400"
                      : "bg-red-400"
                }`}
              />
              <span className="hidden sm:inline">
                {realtimeStatus === "connected"
                  ? "Cardápio ao vivo"
                  : realtimeStatus === "connecting"
                    ? "Conectando..."
                    : "Reconectando..."}
              </span>
            </span>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
              className="hidden rounded-xl border border-[#23334D] bg-[#111C2E] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-[#C5A059] hover:text-[#C5A059] md:inline-flex"
            >
              {isFullscreen ? "Janela" : "Tela cheia"}
            </button>

            <button
              type="button"
              onClick={() => setExitPinOpen(true)}
              title="Sair do modo Kiosk (requer PIN do Gerente)"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#23334D] bg-[#111C2E] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-[#C5A059] hover:text-[#C5A059]"
            >
              <span aria-hidden="true">🔒</span>
              <span className="hidden sm:inline">Gerente</span>
            </button>
          </div>
        </div>
      </header>

      {/* ACOMPANHAMENTO DE PEDIDO CONFIRMADO */}
      {trackedOrder ? (
        <TotemOrderTracker
          order={trackedOrder}
          tenantName={tenantName}
          terminalLabel={terminalLabel}
          onStartNewOrder={() => {
            setTrackedOrder(null);
            setCheckoutError(null);
            void fetchMenu(true);
          }}
        />
      ) : (
        /* VITRINE DO CARDÁPIO + CARRINHO */
        <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 px-4 py-5 pb-28 sm:px-6 lg:pb-8">
          {/* COLUNA PRINCIPAL: CATEGORIAS + PRODUTOS */}
          <section className="min-w-0 flex-1 space-y-5">
            {/* Barra de Categorias Touch-First + Busca */}
            <div className="space-y-3 rounded-2xl border border-[#E4E7EC] bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-lg font-extrabold text-[#0B1320] sm:text-xl">
                  Monte seu pedido
                </h1>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar no cardápio..."
                  className="w-full rounded-xl border border-[#D0D5DD] bg-[#F6F7F9] px-4 py-2.5 text-sm outline-none focus:border-[#C5A059] focus:bg-white sm:w-72"
                />
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setActiveCategoryId("ALL")}
                  className={`min-h-[44px] shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                    activeCategoryId === "ALL"
                      ? "bg-[#0B1320] text-[#C5A059] shadow-sm"
                      : "border border-[#D0D5DD] bg-white text-[#475467] hover:border-[#C5A059]"
                  }`}
                >
                  Todos ({menu?.products.length ?? 0})
                </button>
                {(menu?.categories ?? []).map((cat) => {
                  const countInCat = (menu?.products ?? []).filter(
                    (p) => p.categoryId === cat.id,
                  ).length;
                  const active = activeCategoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategoryId(cat.id)}
                      className={`min-h-[44px] shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                        active
                          ? "bg-[#0B1320] text-[#C5A059] shadow-sm"
                          : "border border-[#D0D5DD] bg-white text-[#475467] hover:border-[#C5A059]"
                      }`}
                    >
                      {cat.name}{" "}
                      <span className="ml-1 opacity-75 tabular-nums">
                        ({countInCat})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Estados de carregamento / erro / grid de produtos */}
            {loadingMenu ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div
                    key={i}
                    className="h-44 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200"
                  />
                ))}
              </div>
            ) : loadError ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
                <p className="text-sm font-semibold text-red-700">
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => void fetchMenu(false)}
                  className="mt-4 rounded-xl bg-[#0B1320] px-5 py-2.5 text-sm font-bold text-[#C5A059]"
                >
                  Tentar novamente
                </button>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-[#E4E7EC] bg-white p-12 text-center text-sm text-[#475467]">
                Nenhum produto encontrado nesta categoria.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filteredProducts.map((product) => {
                  const qtyInCart = cart
                    .filter((item) => item.productId === product.id)
                    .reduce((sum, item) => sum + item.quantity, 0);

                  return (
                    <article
                      key={product.id}
                      className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition ${
                        product.isAvailable
                          ? "border-[#E4E7EC] hover:border-[#C5A059] hover:shadow-md"
                          : "border-red-200 bg-slate-50/90 opacity-65"
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-base font-extrabold leading-snug text-[#0B1320]">
                            {product.name}
                          </h2>
                          {!product.isAvailable ? (
                            <span className="shrink-0 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-red-700">
                              Esgotado
                            </span>
                          ) : qtyInCart > 0 ? (
                            <span className="shrink-0 rounded-full bg-[#0B1320] px-2.5 py-1 text-xs font-extrabold text-[#C5A059] tabular-nums">
                              {qtyInCart} no carrinho
                            </span>
                          ) : null}
                        </div>

                        {product.description && (
                          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[#475467]">
                            {product.description}
                          </p>
                        )}
                      </div>

                      <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#E4E7EC] pt-4">
                        <span className="text-xl font-extrabold text-[#0B1320] tabular-nums">
                          {formatMoneyBRL(product.priceCents)}
                        </span>

                        {product.isAvailable ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => openProductModal(product)}
                              className="min-h-[44px] rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-xs font-bold text-[#0B1320] transition hover:border-[#C5A059]"
                            >
                              Detalhes
                            </button>
                            <button
                              type="button"
                              onClick={() => addItemToCart(product, 1, "")}
                              className="min-h-[44px] rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-extrabold text-[#0B1320] transition active:scale-95 hover:bg-[#B08D47]"
                            >
                              + Adicionar
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-red-700">
                            Indisponível agora
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* CARRINHO FIXO LATERAL (Desktop / Tablet largo) */}
          <aside className="hidden w-96 shrink-0 lg:block">
            <div className="sticky top-24 overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white shadow-sm">
              <CartPanel
                cart={cart}
                productsById={productsById}
                unavailableCount={unavailableInCart.length}
                cartTotalCents={cartTotalCents}
                customerName={customerName}
                orderNotes={orderNotes}
                checkoutError={checkoutError}
                submitting={submitting}
                onChangeCustomerName={(v) => {
                  setCustomerName(v);
                  invalidateIdempotencyKey();
                }}
                onChangeOrderNotes={(v) => {
                  setOrderNotes(v);
                  invalidateIdempotencyKey();
                }}
                onUpdateQty={updateCartQuantity}
                onRemoveUnavailable={removeUnavailableItems}
                onClearCart={() => {
                  invalidateIdempotencyKey();
                  setCart([]);
                }}
                onSubmit={handleSubmitOrder}
              />
            </div>
          </aside>
        </div>
      )}

      {/* BARRA INFERIOR FIXA DO CARRINHO (Mobile / Tablet retrato) */}
      {!trackedOrder && cartItemsCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#23334D] bg-[#0B1320] p-4 shadow-2xl lg:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex min-h-[52px] w-full items-center justify-between rounded-2xl bg-[#C5A059] px-5 py-3 text-sm font-extrabold text-[#0B1320] shadow-lg"
          >
            <span className="tabular-nums">
              Ver Carrinho ({cartItemsCount}{" "}
              {cartItemsCount === 1 ? "item" : "itens"})
            </span>
            <span className="text-base tabular-nums">
              {formatMoneyBRL(cartTotalCents)}
            </span>
          </button>
        </div>
      )}

      {/* DRAWER DO CARRINHO MOBILE */}
      {!trackedOrder && mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/65 lg:hidden">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E4E7EC] px-5 py-4">
              <h2 className="text-base font-extrabold text-[#0B1320]">
                Seu Pedido
              </h2>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs font-bold text-[#475467]"
              >
                Continuar comprando
              </button>
            </div>
            <CartPanel
              cart={cart}
              productsById={productsById}
              unavailableCount={unavailableInCart.length}
              cartTotalCents={cartTotalCents}
              customerName={customerName}
              orderNotes={orderNotes}
              checkoutError={checkoutError}
              submitting={submitting}
              onChangeCustomerName={(v) => {
                setCustomerName(v);
                invalidateIdempotencyKey();
              }}
              onChangeOrderNotes={(v) => {
                setOrderNotes(v);
                invalidateIdempotencyKey();
              }}
              onUpdateQty={updateCartQuantity}
              onRemoveUnavailable={removeUnavailableItems}
              onClearCart={() => {
                invalidateIdempotencyKey();
                setCart([]);
              }}
              onSubmit={handleSubmitOrder}
            />
          </div>
        </div>
      )}

      {/* MODAL DETALHES DO PRODUTO + OBSERVAÇÃO DO ITEM */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#E4E7EC] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-[#0B1320]">
                  {selectedProduct.name}
                </h2>
                <p className="mt-1 text-lg font-extrabold text-[#B08D47] tabular-nums">
                  {formatMoneyBRL(selectedProduct.priceCents)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="rounded-xl border border-[#D0D5DD] px-3 py-1.5 text-xs font-bold text-[#475467]"
              >
                Fechar
              </button>
            </div>

            {selectedProduct.description && (
              <p className="mt-3 text-sm leading-relaxed text-[#475467]">
                {selectedProduct.description}
              </p>
            )}

            <div className="mt-5">
              <label
                htmlFor="item-notes"
                className="block text-xs font-bold uppercase tracking-wider text-[#0B1320]"
              >
                Alguma observação para este item? (opcional)
              </label>
              <textarea
                id="item-notes"
                rows={3}
                maxLength={200}
                value={modalNotes}
                onChange={(e) => setModalNotes(e.target.value)}
                placeholder="Ex.: Sem cebola, carne ao ponto, gelo e limão..."
                className="mt-1.5 w-full rounded-xl border border-[#D0D5DD] px-3.5 py-2.5 text-sm outline-none focus:border-[#C5A059]"
              />
            </div>

            <div className="mt-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D0D5DD] text-xl font-extrabold text-[#0B1320] active:scale-95"
                >
                  −
                </button>
                <span className="w-10 text-center text-lg font-extrabold text-[#0B1320] tabular-nums">
                  {modalQty}
                </span>
                <button
                  type="button"
                  onClick={() => setModalQty((q) => Math.min(99, q + 1))}
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D0D5DD] text-xl font-extrabold text-[#0B1320] active:scale-95"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  addItemToCart(selectedProduct, modalQty, modalNotes);
                  setSelectedProduct(null);
                }}
                className="min-h-[48px] flex-1 rounded-2xl bg-[#C5A059] px-5 py-3 text-sm font-extrabold text-[#0B1320] shadow-sm transition active:scale-[0.98] hover:bg-[#B08D47] tabular-nums"
              >
                Adicionar ·{" "}
                {formatMoneyBRL(selectedProduct.priceCents * modalQty)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PIN DO GERENTE PARA SAIR DO MODO KIOSK */}
      <KioskExitPinModal
        open={exitPinOpen}
        terminalName={terminalLabel}
        token={session.token}
        onClose={() => setExitPinOpen(false)}
        onAuthorized={handleExitAuthorized}
      />
    </div>
  );
}

interface CartPanelProps {
  cart: CartEntry[];
  productsById: Map<string, TotemProductDTO>;
  unavailableCount: number;
  cartTotalCents: number;
  customerName: string;
  orderNotes: string;
  checkoutError: string | null;
  submitting: boolean;
  onChangeCustomerName: (value: string) => void;
  onChangeOrderNotes: (value: string) => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveUnavailable: () => void;
  onClearCart: () => void;
  onSubmit: () => void;
}

function CartPanel({
  cart,
  productsById,
  unavailableCount,
  cartTotalCents,
  customerName,
  orderNotes,
  checkoutError,
  submitting,
  onChangeCustomerName,
  onChangeOrderNotes,
  onUpdateQty,
  onRemoveUnavailable,
  onClearCart,
  onSubmit,
}: CartPanelProps) {
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between border-b border-[#E4E7EC] bg-[#0B1320] px-5 py-4 text-white">
        <div>
          <h2 className="text-base font-extrabold">Seu Pedido</h2>
          <p className="text-[11px] text-slate-300 tabular-nums">
            {cart.reduce((s, i) => s + i.quantity, 0)} item(ns) selecionado(s)
          </p>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            disabled={submitting}
            onClick={onClearCart}
            className="text-xs font-semibold text-slate-300 hover:text-red-300"
          >
            Limpar
          </button>
        )}
      </div>

      <div className="max-h-[52vh] space-y-3 overflow-y-auto p-5">
        {unavailableCount > 0 && (
          <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-800">
            <p className="font-bold">
              {unavailableCount === 1
                ? "1 item do seu carrinho acabou de esgotar."
                : `${unavailableCount} itens do seu carrinho acabaram de esgotar.`}
            </p>
            <button
              type="button"
              onClick={onRemoveUnavailable}
              className="mt-2 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
            >
              Remover indisponíveis e manter o resto
            </button>
          </div>
        )}

        {checkoutError && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs font-semibold text-red-700"
          >
            {checkoutError}
          </div>
        )}

        {cart.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-bold text-[#0B1320]">Carrinho vazio</p>
            <p className="mt-1 text-xs text-[#475467]">
              Toque em <strong>+ Adicionar</strong> nos produtos do cardápio
              para montar seu pedido.
            </p>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-[#E4E7EC]">
              {cart.map((entry) => {
                const liveProd = productsById.get(entry.productId);
                const isUnavailable = !liveProd || !liveProd.isAvailable;

                return (
                  <li
                    key={entry.key}
                    className={`py-3 first:pt-0 ${isUnavailable ? "rounded-lg bg-red-50 px-2.5" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0B1320]">
                          {entry.name}
                        </p>
                        {entry.notes && (
                          <p className="mt-0.5 text-xs font-medium text-amber-800">
                            Obs.: {entry.notes}
                          </p>
                        )}
                        {isUnavailable && (
                          <p className="mt-0.5 text-[11px] font-extrabold text-red-700">
                            Esgotado agora — remova para enviar
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-sm font-extrabold text-[#0B1320] tabular-nums">
                        {formatMoneyBRL(entry.unitPriceCents * entry.quantity)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => onUpdateQty(entry.key, -1)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D0D5DD] text-base font-extrabold text-[#0B1320] active:scale-95"
                      >
                        −
                      </button>
                      <span className="w-7 text-center text-sm font-extrabold tabular-nums">
                        {entry.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={submitting || isUnavailable}
                        onClick={() => onUpdateQty(entry.key, 1)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D0D5DD] text-base font-extrabold text-[#0B1320] active:scale-95 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="space-y-3 border-t border-[#E4E7EC] pt-4">
              <div>
                <label className="block text-xs font-bold text-[#0B1320]">
                  Seu nome (para chamar o pedido)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  disabled={submitting}
                  value={customerName}
                  onChange={(e) => onChangeCustomerName(e.target.value)}
                  placeholder="Opcional"
                  className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B1320]">
                  Observação geral (opcional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  disabled={submitting}
                  value={orderNotes}
                  onChange={(e) => onChangeOrderNotes(e.target.value)}
                  placeholder="Ex.: Para viagem, talheres descartáveis..."
                  className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Rodapé com total e CTA de envio */}
      <div className="border-t border-[#E4E7EC] bg-[#F6F7F9] p-5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-[#475467]">
            Total estimado
          </span>
          <span className="text-2xl font-black text-[#0B1320] tabular-nums">
            {formatMoneyBRL(cartTotalCents)}
          </span>
        </div>

        <button
          type="button"
          disabled={cart.length === 0 || unavailableCount > 0 || submitting}
          onClick={onSubmit}
          className="mt-4 flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-[#C5A059] px-5 py-3.5 text-base font-extrabold text-[#0B1320] shadow-md transition active:scale-[0.99] hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Enviando pedido..." : "Confirmar Pedido"}
        </button>
      </div>
    </div>
  );
}
