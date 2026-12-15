import type { Database, DbConnection } from '@trono/database';
import type {
  ClientToServerEvents,
  PlatformRole,
  ServerToClientEvents,
  TenantRole,
  TerminalType,
  UserScope,
} from '@trono/shared';
import type { Redis } from 'ioredis';
import type { Server as SocketIOServer } from 'socket.io';
import type { Auth } from './auth.js';
import type { Env } from './env.js';

export type SocketPrincipal =
  | { kind: 'user'; userId: string; scope: UserScope }
  | { kind: 'terminal'; terminalId: string; tenantId: string; terminalType: TerminalType; deviceId: string };

export interface SocketData {
  principal: SocketPrincipal;
}

export type TronoIo = SocketIOServer<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/** Dependências compartilhadas, injetadas explicitamente nos módulos de rota. */
export interface AppContext {
  env: Env;
  db: Database;
  dbConnection: DbConnection;
  auth: Auth;
  adminAuth: Auth;
  redis: Redis;
  io: TronoIo;
}

/** Contexto resolvido de um usuário interno da plataforma TRONO (`scope === 'PLATFORM'`). */
export interface PlatformContext {
  userId: string;
  platformRole: PlatformRole;
}

/** Contexto resolvido de uma requisição autenticada dentro de um estabelecimento (`scope === 'TENANT'`). */
export interface TenantContext {
  userId: string;
  tenantId: string;
  role: TenantRole;
}

/** Contexto resolvido de um terminal autenticado (`CONSUMER` ou `KDS`). */
export interface TerminalContext {
  terminalId: string;
  tenantId: string;
  type: TerminalType;
  stationId: string | null;
  tableOrLabel: string | null;
  deviceId: string;
}
