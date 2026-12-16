"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { TronoLogo } from "@/components/brand/trono-logo";
import { errorMessage } from "@/lib/api";
import {
  authenticateTerminal,
  clearTerminalSession,
  getOrCreateDeviceId,
  getRouteForTerminalType,
  getTerminalSession,
  type StoredTerminalSession,
} from "@/lib/terminal-session";

export default function ScreenLoginPage() {
  const router = useRouter();

  const [deviceId, setDeviceId] = useState("");
  const [existingSession, setExistingSession] =
    useState<StoredTerminalSession | null>(null);
  const [accessCode, setAccessCode] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDeviceId(getOrCreateDeviceId());
    setExistingSession(getTerminalSession());

    const params = new URLSearchParams(window.location.search);
    const prefilledCode = params.get("code");
    if (prefilledCode) {
      setAccessCode(prefilledCode.trim().toUpperCase());
    }
  }, []);

  async function requestFullscreenBestEffort() {
    try {
      if (
        typeof document !== "undefined" &&
        !document.fullscreenElement &&
        typeof document.documentElement.requestFullscreen === "function"
      ) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Alguns navegadores móveis/iOS ignoram fullscreen fora de gesto específico; segue normalmente.
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (accessCode.trim().length < 4) {
      setError("Informe o código de acesso da tela (ex.: DEMO-T01).");
      return;
    }
    if (pin.trim().length < 4) {
      setError("Informe o PIN da tela (mínimo 4 caracteres).");
      return;
    }

    setPending(true);
    try {
      const session = await authenticateTerminal({ accessCode, pin });
      await requestFullscreenBestEffort();
      router.replace(getRouteForTerminalType(session.terminal.type));
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  function handleResumeExisting() {
    if (!existingSession) return;
    void requestFullscreenBestEffort().finally(() => {
      router.replace(getRouteForTerminalType(existingSession.terminal.type));
    });
  }

  function handleForgetLocalSession() {
    clearTerminalSession();
    setExistingSession(null);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0B1320] px-4 py-10 text-white">
      <div className="w-full max-w-md space-y-5">
        <div className="rounded-2xl border border-[#23334D] bg-[#111C2E] p-8 shadow-2xl">
          <div className="flex flex-col items-center text-center">
            <TronoLogo variant="dark" showSubtitle />
            <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#C5A059]/45 bg-[#0B1320] px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[#C5A059]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C5A059]" />
              Pareamento de Terminal · Modo Kiosk
            </span>
            <h1 className="mt-4 text-xl font-extrabold text-white">
              Conectar Tela Operacional
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Digite o código e o PIN cadastrados em{" "}
              <strong className="text-slate-200">Telas &amp; Terminais</strong>{" "}
              no painel do estabelecimento.
            </p>
          </div>

          {/* Card de retomada se já houver sessão pareada neste dispositivo */}
          {existingSession && (
            <div className="mt-6 rounded-xl border border-[#C5A059]/40 bg-[#0B1320] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#C5A059]">
                  Tela já pareada neste aparelho
                </p>
                <span className="rounded bg-[#18263D] px-2 py-0.5 text-[10px] font-bold text-slate-200">
                  {existingSession.terminal.type === "CONSUMER"
                    ? "TOTEM"
                    : "KDS"}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-white">
                {existingSession.terminal.name}
              </p>
              <p className="text-xs text-slate-400">
                {existingSession.terminal.tenantName} · Código{" "}
                <code className="font-mono text-slate-200">
                  {existingSession.terminal.accessCode}
                </code>
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={handleResumeExisting}
                  className="flex-1 rounded-lg bg-[#C5A059] px-3 py-2 text-xs font-extrabold text-[#0B1320] hover:bg-[#B08D47]"
                >
                  Continuar nesta tela
                </button>
                <button
                  type="button"
                  onClick={handleForgetLocalSession}
                  className="rounded-lg border border-[#23334D] px-3 py-2 text-xs font-semibold text-slate-300 hover:border-red-400 hover:text-red-300"
                >
                  Descartar
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="access-code"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Código de Acesso da Tela
              </label>
              <input
                id="access-code"
                type="text"
                required
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                placeholder="Ex.: DEMO-T01 ou DEMO-K01"
                className="mt-1.5 w-full rounded-xl border border-[#23334D] bg-[#0B1320] px-4 py-3 font-mono text-base font-bold tracking-wider text-[#C5A059] placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-500 outline-none focus:border-[#C5A059]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="terminal-pin"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
                >
                  PIN da Tela
                </label>
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="text-[11px] font-semibold text-[#C5A059] hover:underline"
                >
                  {showPin ? "Ocultar" : "Mostrar"}
                </button>
              </div>
              <input
                id="terminal-pin"
                type={showPin ? "text" : "password"}
                inputMode="numeric"
                required
                minLength={4}
                maxLength={12}
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="mt-1.5 w-full rounded-xl border border-[#23334D] bg-[#0B1320] px-4 py-3 font-mono text-lg tracking-[0.25em] text-white placeholder:text-slate-500 outline-none focus:border-[#C5A059]"
              />
            </div>

            <button
              type="submit"
              disabled={pending}
              className="mt-2 inline-flex w-full items-center justify-center rounded-xl bg-[#C5A059] px-4 py-3.5 text-sm font-extrabold text-[#0B1320] transition hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Autenticando e pareando..." : "Parear e Iniciar Tela"}
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-[#23334D] pt-4 text-[11px] text-slate-400">
            <span className="font-mono">
              Dispositivo: {deviceId ? deviceId.slice(0, 8) : "..."}
            </span>
            <Link
              href="/login"
              className="font-semibold text-[#C5A059] hover:underline"
            >
              Painel do Estabelecimento →
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
