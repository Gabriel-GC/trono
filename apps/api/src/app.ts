import cors from '@fastify/cors';
import { createDb } from '@trono/database';
import Fastify from 'fastify';
import { Redis } from 'ioredis';
import { createAuth } from './auth.js';
import type { AppContext } from './context.js';
import type { Env } from './env.js';
import { registerErrorHandler } from './errors.js';
import { isOriginAllowed } from './origins.js';
import { createRealtime, registerRealtimeHandlers } from './realtime.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerFinanceRoutes } from './routes/finance.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerKdsRoutes } from './routes/kds.js';
import { registerMemberRoutes } from './routes/members.js';
import { registerMenuImportRoutes } from './routes/menu-import.js';
import { registerMenuRoutes } from './routes/menu.js';
import { registerOrderRoutes } from './routes/orders.js';
import { registerPublicRoutes } from './routes/public.js';
import { registerTenantRoutes } from './routes/tenants.js';
import { registerTerminalRoutes } from './routes/terminals.js';
import { registerTotemRoutes } from './routes/totem.js';

/** Monta a aplicação (sem iniciar o listen) — útil para testes. */
export async function buildApp(env: Env) {
  const app = Fastify({
    logger: { level: env.LOG_LEVEL },
    trustProxy: true,
  });

  const dbConnection = createDb(env.DATABASE_URL);
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3, lazyConnect: false });
  redis.on('error', (err) => app.log.error({ err }, 'redis error'));

  const auth = createAuth(dbConnection.db, env, {
    basePath: '/api/auth',
    cookiePrefix: 'trono_client',
  });
  const adminAuth = createAuth(dbConnection.db, env, {
    basePath: '/api/admin-auth',
    cookiePrefix: 'trono_admin',
  });

  const realtime = createRealtime({
    httpServer: app.server,
    db: dbConnection.db,
    auth,
    redis,
    env,
    onRedisError: (err) => app.log.error({ err }, 'redis pub/sub error'),
  });

  const ctx: AppContext = {
    env,
    db: dbConnection.db,
    dbConnection,
    auth,
    adminAuth,
    redis,
    io: realtime.io,
  };

  await app.register(cors, {
    origin: (origin, cb) => {
      cb(null, !origin || isOriginAllowed(origin, env));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    return payload;
  });

  registerErrorHandler(app);
  registerAuthRoutes(app, ctx);
  registerHealthRoutes(app, ctx);
  registerPublicRoutes(app, ctx);
  registerAdminRoutes(app, ctx);
  registerTenantRoutes(app, ctx);
  registerTerminalRoutes(app, ctx);
  registerTotemRoutes(app, ctx);
  registerKdsRoutes(app, ctx);
  registerMemberRoutes(app, ctx);
  registerMenuRoutes(app, ctx);
  registerMenuImportRoutes(app, ctx);
  registerFinanceRoutes(app, ctx);
  registerOrderRoutes(app, ctx);
  registerRealtimeHandlers(ctx);

  app.addHook('onClose', async () => {
    await realtime.close();
    redis.disconnect();
    await dbConnection.close();
  });

  return { app, ctx };
}