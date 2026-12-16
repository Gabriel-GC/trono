"use client";

import {
  TERMINAL_TOKEN_HEADER,
  type ApiErrorBody,
  type TerminalAuthResponseDTO,
  type TerminalType,
} from "@trono/shared";
import { ApiError } from "./api";
import { getApiUrl } from "./env";

const DEVICE_ID_STORAGE_KEY = "trono:terminal:device-id";
const TERMINAL_SESSION_STORAGE_KEY = "trono:terminal:session";

export interface StoredTerminalSession {
  token: string;
  deviceId: string;
  terminal: TerminalAuthResponseDTO["terminal"];
}

export interface TerminalLockInfo {
  code: string;
  title: string;
  reason: string;
}

/** Gera UUID v4 mesmo em contexto HTTP não-seguro na rede local (LAN). */
function generateUuidV4(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (existing && existing.trim().length >= 8) return existing.trim();
  const created = generateUuidV4();
  window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
  return created;
}

export function getTerminalSession(): StoredTerminalSession | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(TERMINAL_SESSION_STORAGE_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredTerminalSession>;
    if (
      typeof parsed.token !== "string" ||
      typeof parsed.deviceId !== "string" ||
      !parsed.terminal ||
      typeof parsed.terminal.id !== "string" ||
      typeof parsed.terminal.type !== "string"
    ) {
      return null;
    }
    return parsed as StoredTerminalSession;
  } catch {
    return null;
  }
}

export function saveTerminalSession(
  authResponse: TerminalAuthResponseDTO,
  deviceId: string,
): StoredTerminalSession {
  const session: StoredTerminalSession = {
    token: authResponse.token,
    deviceId,
    terminal: authResponse.terminal,
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(
      TERMINAL_SESSION_STORAGE_KEY,
      JSON.stringify(session),
    );
  }
  return session;
}

export function clearTerminalSession(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(TERMINAL_SESSION_STORAGE_KEY);
  }
}

export function getRouteForTerminalType(type: TerminalType): "/totem" | "/kds" {
  return type === "CONSUMER" ? "/totem" : "/kds";
}

interface TerminalRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
}

/**
 * Cliente HTTP exclusivo para terminais (`CONSUMER` / `KDS`).
 * Usa `credentials: 'omit'` para jamais misturar cookies de usuário do painel
 * com a sessão assinada do terminal (`x-terminal-token`).
 */
export async function terminalApi<T>(
  path: string,
  opts: TerminalRequestOptions = {},
): Promise<T> {
  const token = opts.token ?? getTerminalSession()?.token;
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (token) headers[TERMINAL_TOKEN_HEADER] = token;

  const res = await fetch(`${getApiUrl()}${path}`, {
    method: opts.method ?? "GET",
    credentials: "omit",
    headers,
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
  });

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const data: unknown = text ? JSON.parse(text) : null;
  if (!res.ok)
    throw new ApiError(res.status, (data as ApiErrorBody | null) ?? null);
  return data as T;
}

/** Autentica o dispositivo em `/api/terminals/authenticate` e grava a sessão local. */
export async function authenticateTerminal(input: {
  accessCode: string;
  pin: string;
}): Promise<StoredTerminalSession> {
  const deviceId = getOrCreateDeviceId();
  const response = await terminalApi<TerminalAuthResponseDTO>(
    "/api/terminals/authenticate",
    {
      method: "POST",
      body: {
        accessCode: input.accessCode.trim().toUpperCase(),
        pin: input.pin.trim(),
        deviceId,
      },
    },
  );
  return saveTerminalSession(response, deviceId);
}

/** Valida o PIN gerencial do estabelecimento para sair do modo Kiosk. */
export async function verifyTerminalExitPin(
  pin: string,
  token?: string,
): Promise<{ ok: true }> {
  return terminalApi<{ ok: true }>("/api/terminals/verify-exit-pin", {
    method: "POST",
    body: { pin: pin.trim() },
    ...(token ? { token } : {}),
  });
}

/** Identifica erros HTTP/API que exigem travar a tela do terminal imediatamente. */
export function getTerminalLockFromError(
  err: unknown,
): TerminalLockInfo | null {
  if (!(err instanceof ApiError)) return null;
  const rawBody = err.body as unknown as Record<string, unknown> | null;
  const code =
    typeof rawBody?.code === "string"
      ? rawBody.code
      : typeof rawBody?.error === "string"
        ? rawBody.error
        : "";

  if (code === "TERMINAL_SESSION_REVOKED") {
    return {
      code,
      title: "Sessão do Terminal Encerrada",
      reason:
        err.message ||
        "Outro dispositivo assumiu esta tela ou o acesso foi revogado pelo estabelecimento.",
    };
  }
  if (code === "TERMINAL_INACTIVE") {
    return {
      code,
      title: "Terminal Desativado",
      reason:
        err.message ||
        "Este terminal foi desativado no painel do estabelecimento.",
    };
  }
  if (code === "TENANT_SUSPENDED") {
    return {
      code,
      title: "Estabelecimento Suspenso ou Bloqueado",
      reason:
        err.message ||
        "O acesso operacional deste estabelecimento foi interrompido.",
    };
  }
  if (code === "TERMINAL_TYPE_FORBIDDEN") {
    return {
      code,
      title: "Ambiente Não Permitido",
      reason: "Este dispositivo está pareado para outro tipo de tela.",
    };
  }
  if (err.status === 401) {
    return {
      code: "UNAUTHORIZED",
      title: "Pareamento Expirado",
      reason:
        "A sessão deste terminal expirou. Realize o pareamento novamente.",
    };
  }

  return null;
}

/** Mapeia códigos de erro retornados no handshake do Socket.io para bloqueio de tela. */
export function getTerminalLockFromSocketError(
  message: string,
): TerminalLockInfo | null {
  const code = message.trim();
  if (code === "TERMINAL_SESSION_REVOKED") {
    return {
      code,
      title: "Sessão do Terminal Encerrada",
      reason:
        "Outro dispositivo assumiu esta tela ou o painel desvinculou este aparelho.",
    };
  }
  if (code === "TERMINAL_INACTIVE") {
    return {
      code,
      title: "Terminal Desativado",
      reason: "Este terminal foi desativado no painel do estabelecimento.",
    };
  }
  if (code === "TENANT_SUSPENDED") {
    return {
      code,
      title: "Estabelecimento Suspenso ou Bloqueado",
      reason:
        "O acesso operacional deste estabelecimento foi interrompido pela plataforma TRONO.",
    };
  }
  if (code === "UNAUTHORIZED") {
    return {
      code,
      title: "Sessão Expirada",
      reason:
        "Credencial do terminal inválida ou expirada. Pareie novamente este dispositivo.",
    };
  }
  return null;
}
