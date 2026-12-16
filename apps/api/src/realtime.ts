import { createAdapter } from '@socket.io/redis-adapter';
import { and, eq, tenant, terminal, user, type Database } from '@trono/database';
import { tenantRoom, terminalRoom, type TenantStatus } from '@trono/shared';
import { fromNodeHeaders } from 'better-auth/node';
import type { Redis } from 'ioredis';
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { Auth } from './auth.js';
import type { AppContext, TronoIo } from './context.js';
import type { Env } from './env.js';
import { findMembershipWithTenantStatus } from './guards.js';
import { isOriginAllowed } from './origins.js';
import { extractTerminalToken, terminalDeviceRedisKey, verifyTerminalToken } from './terminal-token.js';

/**
 * Emite para todas as telas e painéis conectados do tenant que o status do
 * estabelecimento mudou (ex.: `SUSPENDED` ou `BLOCKED` pela equipe TRONO).
 */
export function emitTenantStatusChanged(
  io: TronoIo,
  tenantId: string,
  status: TenantStatus,
  reason: string | null = null,
) {
  io.to(tenantRoom(tenantId)).emit('tenant:status-changed', { tenantId, status, reason });
}

/**
 * Emite evento de revogação para desconectar imediatamente um dispositivo
 * anterior quando outro dispositivo assume a mesma tela ou o terminal é revogado.
 */
export function emitTerminalRevoked(
  io: TronoIo,
  tenantId: string,
  terminalId: string,
  reason = 'Outro dispositivo assumiu este terminal ou a sessão foi revogada',
) {
  const payload = { tenantId, terminalId, reason };
  io.to(terminalRoom(terminalId)).emit('terminal:revoked', payload);
}

/** Notifica painéis do estabelecimento que a lista ou status de pareamento das telas mudou. */
export function emitTerminalsChanged(io: TronoIo, tenantId: string) {
  io.to(tenantRoom(tenantId)).emit('terminals:changed');
}

/** Notifica painéis do estabelecimento que a equipe de membros mudou. */
export function emitMembersChanged(io: TronoIo, tenantId: string) {
  io.to(tenantRoom(tenantId)).emit('members:changed');
}

/**
 * Cria o servidor Socket.io acoplado ao HTTP server do Fastify.
 *
 * - Redis adapter: escala horizontal entre múltiplas instâncias da API.
 * - Handshake autenticado por cookie do Better Auth (usuários) OU por token
 *   assinado de terminal (`auth.terminalToken` / `x-terminal-token` / `Bearer`).
 */
export function createRealtime(opts: {
  httpServer: HttpServer;
  db: Database;
  auth: Auth;
  redis: Redis;
  env: Env;
  onRedisError?: (err: Error) => void;
}): { io: TronoIo; close: () => Promise<void> } {
  const pub = opts.redis.duplicate({ maxRetriesPerRequest: null });
  const sub = opts.redis.duplicate({ maxRetriesPerRequest: null });
  const onError = opts.onRedisError ?? (() => {});
  pub.on('error', onError);
  sub.on('error', onError);

  const io: TronoIo = new Server(opts.httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, cb) => {
        if (!origin || isOriginAllowed(origin, opts.env)) cb(null, true);
        else cb(new Error('CORS_NOT_ALLOWED'));
      },
      credentials: true,
    },
    adapter: createAdapter(pub, sub, { key: 'trono:socket.io' }),
  });

  io.use(async (socket, next) => {
    try {
      const authToken =
        typeof socket.handshake.auth?.terminalToken === 'string'
          ? socket.handshake.auth.terminalToken.trim()
          : extractTerminalToken(socket.request.headers);

      if (authToken) {
        const payload = verifyTerminalToken(authToken, opts.env.BETTER_AUTH_SECRET);
        if (!payload) return next(new Error('UNAUTHORIZED'));

        const [row] = await opts.db
          .select({
            id: terminal.id,
            tenantId: terminal.tenantId,
            type: terminal.type,
            isActive: terminal.isActive,
            activeDeviceId: terminal.activeDeviceId,
            tenantStatus: tenant.status,
          })
          .from(terminal)
          .innerJoin(tenant, eq(tenant.id, terminal.tenantId))
          .where(and(eq(terminal.id, payload.sub), eq(terminal.tenantId, payload.tenantId)))
          .limit(1);

        if (!row || !row.isActive) return next(new Error('TERMINAL_INACTIVE'));
        if (row.tenantStatus !== 'ACTIVE') return next(new Error('TENANT_SUSPENDED'));

        const redisDevice = await opts.redis.get(terminalDeviceRedisKey(row.id));
        const activeDevice = redisDevice ?? row.activeDeviceId;
        if (!activeDevice || activeDevice !== payload.deviceId || row.activeDeviceId !== payload.deviceId) {
          return next(new Error('TERMINAL_SESSION_REVOKED'));
        }

        socket.data.principal = {
          kind: 'terminal',
          terminalId: row.id,
          tenantId: row.tenantId,
          terminalType: row.type,
          deviceId: payload.deviceId,
        };
        return next();
      }

      const session = await opts.auth.api.getSession({ headers: fromNodeHeaders(socket.request.headers) });
      if (!session) return next(new Error('UNAUTHORIZED'));

      const [dbUser] = await opts.db
        .select({ id: user.id, scope: user.scope, isActive: user.isActive })
        .from(user)
        .where(eq(user.id, session.user.id))
        .limit(1);
      if (!dbUser || !dbUser.isActive) return next(new Error('USER_INACTIVE'));

      socket.data.principal = { kind: 'user', userId: dbUser.id, scope: dbUser.scope };
      next();
    } catch (err) {
      next(err instanceof Error ? err : new Error('AUTH_ERROR'));
    }
  });

  const close = async () => {
    await io.close();
    pub.disconnect();
    sub.disconnect();
  };

  return { io, close };
}

/** Registra os handlers de eventos do cliente (depende do contexto completo). */
export function registerRealtimeHandlers(ctx: AppContext) {
  ctx.io.on('connection', (socket) => {
    const { principal } = socket.data;

    // Se for um terminal autenticado, entra automaticamente nas salas do terminal e do tenant.
    if (principal.kind === 'terminal') {
      void socket.join([terminalRoom(principal.terminalId), tenantRoom(principal.tenantId)]);
    }

    socket.on('terminal:join', async (ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (principal.kind !== 'terminal') return reply({ ok: false, error: 'FORBIDDEN' });

      try {
        const [row] = await ctx.db
          .select({
            isActive: terminal.isActive,
            activeDeviceId: terminal.activeDeviceId,
            tenantStatus: tenant.status,
          })
          .from(terminal)
          .innerJoin(tenant, eq(tenant.id, terminal.tenantId))
          .where(and(eq(terminal.id, principal.terminalId), eq(terminal.tenantId, principal.tenantId)))
          .limit(1);

        if (!row || !row.isActive) return reply({ ok: false, error: 'TERMINAL_INACTIVE' });
        if (row.tenantStatus !== 'ACTIVE') return reply({ ok: false, error: 'TENANT_SUSPENDED' });

        const redisDevice = await ctx.redis.get(terminalDeviceRedisKey(principal.terminalId));
        const activeDevice = redisDevice ?? row.activeDeviceId;
        if (!activeDevice || activeDevice !== principal.deviceId || row.activeDeviceId !== principal.deviceId) {
          return reply({ ok: false, error: 'TERMINAL_SESSION_REVOKED' });
        }

        await socket.join([terminalRoom(principal.terminalId), tenantRoom(principal.tenantId)]);
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'INTERNAL_ERROR' });
      }
    });

    socket.on('tenant:join', async (tenantId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (typeof tenantId !== 'string') return reply({ ok: false, error: 'tenantId inválido' });

        if (principal.kind === 'terminal') {
          if (principal.tenantId !== tenantId) return reply({ ok: false, error: 'FORBIDDEN' });
          await socket.join(tenantRoom(tenantId));
          return reply({ ok: true });
        }

        if (principal.scope !== 'TENANT') return reply({ ok: false, error: 'FORBIDDEN' });
        const link = await findMembershipWithTenantStatus(ctx, principal.userId, tenantId);
        if (!link) return reply({ ok: false, error: 'FORBIDDEN' });
        if (link.tenantStatus !== 'ACTIVE') return reply({ ok: false, error: 'TENANT_SUSPENDED' });

        // Um socket de usuário acompanha um tenant por vez.
        for (const room of socket.rooms) if (room.startsWith('tenant:')) await socket.leave(room);
        await socket.join(tenantRoom(tenantId));
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'INTERNAL_ERROR' });
      }
    });

    socket.on('tenant:leave', async (tenantId) => {
      if (typeof tenantId === 'string') await socket.leave(tenantRoom(tenantId));
    });
  });
}
