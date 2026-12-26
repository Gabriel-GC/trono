"use client";

import { useEffect, useState, type FormEvent } from "react";
import { TronoLogo } from "@/components/brand/trono-logo";
import { errorMessage } from "@/lib/api";
import {
  verifyTerminalExitPin,
  type TerminalLockInfo,
} from "@/lib/terminal-session";

interface KioskExitPinModalProps {
  open: boolean;
  terminalName: string;
  token?: string;
  onClose: () => void;
  onAuthorized: () => void;
}

const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export function KioskExitPinModal({
  open,
  terminalName,
  token,
  onClose,
  onAuthorized,
}: KioskExitPinModalProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPin("");
    setError(null);
    setPending(false);
  }, [open]);

  if (!open) return null;

  function appendDigit(digit: string) {
    setError(null);
    setPin((prev) => (prev.length < 12 ? `${prev}${digit}` : prev));
  }

  function backspace() {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }

  async function handleSubmit(event?: FormEvent) {
    event?.preventDefault();
    if (pin.trim().length < 4) {
      setError("Digite pelo menos 4 caracteres do PIN do gerente.");
      return;
    }

    setPending(true);
    setError(null);

    try {
      await verifyTerminalExitPin(pin, token);
      if (typeof document !== "undefined" && document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      onAuthorized();
    } catch (err) {
      setError(errorMessage(err));
      setPin("");
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-[#C5A059]/45 bg-[#0B1320] p-6 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-block rounded bg-[#C5A059]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#C5A059]">
              Acesso Gerencial · Kiosk
            </span>
            <h2 className="mt-2 text-lg font-extrabold text-white">
              Sair da Tela Travada
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Informe o PIN do Gerente para encerrar o modo Kiosk em{" "}
              <strong className="text-slate-200">{terminalName}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#23334D] px-2.5 py-1 text-xs font-semibold text-slate-300 hover:border-[#C5A059]"
          >
            Fechar
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-200"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="kiosk-exit-pin" className="sr-only">
              PIN do Gerente
            </label>
            <input
              id="kiosk-exit-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={12}
              value={pin}
              onChange={(e) => {
                setError(null);
                setPin(e.target.value);
              }}
              placeholder="••••"
              className="w-full rounded-xl border border-[#23334D] bg-[#111C2E] px-4 py-3 text-center font-mono text-2xl tracking-[0.4em] text-[#C5A059] placeholder:text-slate-600 outline-none focus:border-[#C5A059]"
            />
          </div>

          {/* Teclado numérico touch-first */}
          <div className="grid grid-cols-3 gap-2">
            {KEYPAD_DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={pending}
                onClick={() => appendDigit(digit)}
                className="flex h-12 items-center justify-center rounded-xl border border-[#23334D] bg-[#111C2E] text-lg font-bold text-white transition active:scale-95 hover:border-[#C5A059] hover:bg-[#18263D]"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setError(null);
                setPin("");
              }}
              className="flex h-12 items-center justify-center rounded-xl border border-[#23334D] bg-[#111C2E] text-xs font-bold uppercase tracking-wider text-slate-300 transition active:scale-95 hover:border-red-400 hover:text-red-300"
            >
              Limpar
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => appendDigit("0")}
              className="flex h-12 items-center justify-center rounded-xl border border-[#23334D] bg-[#111C2E] text-lg font-bold text-white transition active:scale-95 hover:border-[#C5A059] hover:bg-[#18263D]"
            >
              0
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={backspace}
              className="flex h-12 items-center justify-center rounded-xl border border-[#23334D] bg-[#111C2E] text-xs font-bold uppercase tracking-wider text-slate-300 transition active:scale-95 hover:border-[#C5A059]"
            >
              ⌫
            </button>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={pending}
              onClick={onClose}
              className="flex-1 rounded-xl border border-[#23334D] py-3 text-sm font-semibold text-slate-300 hover:border-slate-500"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending || pin.trim().length < 4}
              className="flex-1 rounded-xl bg-[#C5A059] py-3 text-sm font-extrabold text-[#0B1320] transition hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? "Validando..." : "Desbloquear"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface KioskLockedScreenProps {
  lock: TerminalLockInfo;
  onReturnToLogin: () => void;
}

export function KioskLockedScreen({
  lock,
  onReturnToLogin,
}: KioskLockedScreenProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0B1320] p-6 text-white">
      <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#111C2E] p-8 text-center shadow-2xl">
        <div className="mb-6 flex justify-center">
          <TronoLogo variant="dark" />
        </div>

        <span className="inline-block rounded-full border border-red-500/40 bg-red-500/15 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-red-300">
          {lock.code === "TENANT_SUSPENDED"
            ? "Estabelecimento Travado"
            : "Dispositivo Desconectado"}
        </span>

        <h1 className="mt-4 text-2xl font-extrabold text-white">
          {lock.title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          {lock.reason}
        </p>

        <button
          type="button"
          onClick={onReturnToLogin}
          className="mt-7 w-full rounded-xl bg-[#C5A059] px-5 py-3.5 text-sm font-extrabold text-[#0B1320] transition hover:bg-[#B08D47]"
        >
          Ir para Pareamento de Tela
        </button>
      </div>
    </main>
  );
}