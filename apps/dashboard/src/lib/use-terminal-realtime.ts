"use client";

import type {
  ClientToServerEvents,
  OrderDTO,
  ServerToClientEvents,
  TenantStatus,
} from "@trono/shared";
import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { getApiUrl } from "./env";
import {
  getTerminalLockFromSocketError,
  type TerminalLockInfo,
} from "./terminal-session";

export type TerminalSocketStatus =
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";

type TerminalSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface UseTerminalRealtimeOptions {
  token: string | null;
  onReconnect?: () => void;
  onMenuChanged?: () => void;
  onOrderCreated?: (order: OrderDTO) => void;
  onOrderUpdated?: (order: OrderDTO) => void;
  onLocked?: (lock: TerminalLockInfo) => void;
}

export function useTerminalRealtime(
  options: UseTerminalRealtimeOptions,
): TerminalSocketStatus {
  const { token } = options;
  const [status, setStatus] = useState<TerminalSocketStatus>("connecting");

  const callbacksRef = useRef(options);
  useEffect(() => {
    callbacksRef.current = options;
  }, [options]);

  useEffect(() => {
    if (!token) {
      setStatus("disconnected");
      return;
    }

    setStatus("connecting");
    let hasConnectedOnce = false;

    const socket: TerminalSocket = io(getApiUrl(), {
      path: "/socket.io",
      withCredentials: false,
      auth: { terminalToken: token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    const onConnect = () => {
      socket.emit("terminal:join", (res) => {
        setStatus(res.ok ? "connected" : "error");
      });
      if (hasConnectedOnce) {
        callbacksRef.current.onReconnect?.();
      }
      hasConnectedOnce = true;
    };

    const onDisconnect = () => {
      setStatus("disconnected");
    };

    const onConnectError = (err: Error) => {
      const lock = getTerminalLockFromSocketError(err.message);
      if (lock) {
        setStatus("error");
        socket.disconnect();
        callbacksRef.current.onLocked?.(lock);
        return;
      }
      setStatus("disconnected");
    };

    const onTerminalRevoked = (payload: {
      tenantId: string;
      terminalId: string;
      reason: string;
    }) => {
      socket.disconnect();
      callbacksRef.current.onLocked?.({
        code: "TERMINAL_SESSION_REVOKED",
        title: "Sessão do Terminal Encerrada",
        reason: payload.reason,
      });
    };

    const onTenantStatusChanged = (payload: {
      tenantId: string;
      status: TenantStatus;
      reason: string | null;
    }) => {
      if (payload.status !== "ACTIVE") {
        socket.disconnect();
        callbacksRef.current.onLocked?.({
          code: "TENANT_SUSPENDED",
          title:
            payload.status === "BLOCKED"
              ? "Estabelecimento Bloqueado"
              : "Estabelecimento Suspenso",
          reason:
            payload.reason ??
            "O acesso operacional deste estabelecimento foi interrompido. Contate o suporte TRONO.",
        });
      }
    };

    const onMenuChanged = () => {
      callbacksRef.current.onMenuChanged?.();
    };

    const onOrderCreated = (order: OrderDTO) => {
      callbacksRef.current.onOrderCreated?.(order);
    };

    const onOrderUpdated = (order: OrderDTO) => {
      callbacksRef.current.onOrderUpdated?.(order);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("terminal:revoked", onTerminalRevoked);
    socket.on("tenant:status-changed", onTenantStatusChanged);
    socket.on("menu:changed", onMenuChanged);
    socket.on("order:created", onOrderCreated);
    socket.on("order:updated", onOrderUpdated);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("terminal:revoked", onTerminalRevoked);
      socket.off("tenant:status-changed", onTenantStatusChanged);
      socket.off("menu:changed", onMenuChanged);
      socket.off("order:created", onOrderCreated);
      socket.off("order:updated", onOrderUpdated);
      socket.disconnect();
    };
  }, [token]);

  return status;
}
