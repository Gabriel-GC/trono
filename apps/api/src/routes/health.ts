import { sql } from '@trono/database';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';

export function registerHealthRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/health', async (_request, reply) => {
    const check = async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        return 'ok' as const;
      } catch {
        return 'error' as const;
      }
    };

    const [database, redis] = await Promise.all([
      check(() => ctx.db.execute(sql`select 1`)),
      check(() => ctx.redis.ping()),
    ]);
    const ok = database === 'ok' && redis === 'ok';

    return reply.status(ok ? 200 : 503).send({
      status: ok ? 'ok' : 'degraded',
      services: { database, redis },
      uptime: Math.round(process.uptime()),
    });
  });
}
