import type { ClientToServerEvents, ServerToClientEvents } from '@trono/shared';
import { io, type Socket } from 'socket.io-client';
import { getApiUrl } from './env';

export type TronoSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: TronoSocket | null = null;

/** Socket único por aba; autenticado pelo cookie de sessão (withCredentials). */
export function getSocket(): TronoSocket {
  if (!socket) {
    socket = io(getApiUrl(), {
      path: '/socket.io',
      withCredentials: true,
      autoConnect: false,
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
