'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { TenantStatus } from '@trono/shared';
import { useEffect, useRef, useState } from 'react';
import { qk } from './queries';
import { getSocket } from './socket';

export type RealtimeStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface TenantStatusEventPayload {
  tenantId: string;
  status: TenantStatus;
  reason: string | null;
}

/**
 * Conecta o Socket.io, entra na sala do tenant ativo e mantém o cache do
 * TanStack Query sincronizado com os eventos do servidor.
 */
export function useRealtime(
  tenantId: string,
  onTenantStatusChanged?: (payload: TenantStatusEventPayload) => void,
): RealtimeStatus {
  const qc = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  const statusCbRef = useRef(onTenantStatusChanged);

  useEffect(() => {
    statusCbRef.current = onTenantStatusChanged;
  }, [onTenantStatusChanged]);

  useEffect(() => {
    const socket = getSocket();

    const join = () => {
      socket.emit('tenant:join', tenantId, (res) => setStatus(res.ok ? 'connected' : 'error'));
    };
    const onDisconnect = () => setStatus('disconnected');
    const onConnectError = () => setStatus('error');
    const onOrder = () => {
      void qc.invalidateQueries({ queryKey: qk.orders(tenantId) });
      void qc.invalidateQueries({ queryKey: qk.financeRoot(tenantId) });
    };
    const onMenu = () => {
      void qc.invalidateQueries({ queryKey: qk.categories(tenantId) });
      void qc.invalidateQueries({ queryKey: qk.products(tenantId) });
    };
    const onTenantStatus = (payload: TenantStatusEventPayload) => {
      statusCbRef.current?.(payload);
      void qc.invalidateQueries({ queryKey: qk.me });
    };

    socket.on('connect', join);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('order:created', onOrder);
    socket.on('order:updated', onOrder);
    socket.on('menu:changed', onMenu);
    socket.on('tenant:status-changed', onTenantStatus);

    if (socket.connected) join();
    else socket.connect();

    return () => {
      socket.emit('tenant:leave', tenantId);
      socket.off('connect', join);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('order:created', onOrder);
      socket.off('order:updated', onOrder);
      socket.off('menu:changed', onMenu);
      socket.off('tenant:status-changed', onTenantStatus);
    };
  }, [tenantId, qc]);

  return status;
}