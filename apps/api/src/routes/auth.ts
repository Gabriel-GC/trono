import type { FastifyInstance } from 'fastify';
import type { Auth } from '../auth.js';
import type { AppContext } from '../context.js';
import { forbidden } from '../errors.js';
import { RateLimitService } from '../services/rate-limit.js';

function mountAuthHandler(app: FastifyInstance, ctx: AppContext, basePath: string, authInstance: Auth) {
  app.route({
    method: ['GET', 'POST'],
    url: `${basePath}/*`,
    async handler(request, reply) {
      const pathname = request.url.split('?')[0] ?? '';
      if (request.method === 'POST' && pathname.startsWith(`${basePath}/sign-up`)) {
        throw forbidden(
          'O auto-cadastro público está desativado. Novas contas são provisionadas pela equipe TRONO.',
          'SELF_SIGNUP_DISABLED',
        );
      }

      if (request.method === 'POST' && pathname.startsWith(`${basePath}/sign-in`)) {
        await RateLimitService.enforceRateLimit(ctx.redis, reply, {
          bucket: `auth-signin:${basePath}`,
          identifier: request.ip || 'unknown',
          max: 20,
          windowSeconds: 60,
          message: 'Muitas tentativas de login. Aguarde 1 minuto antes de tentar novamente.',
        });
      }

      const host = request.headers.host;
      const base = host ? `${request.protocol}://${host}` : ctx.env.BETTER_AUTH_URL;
      const url = new URL(request.url, base);

      const headers = new Headers();
      for (const [key, value] of Object.entries(request.headers)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
        else headers.append(key, String(value));
      }

      const hasBody = request.method !== 'GET' && request.body !== undefined && request.body !== null;
      const response = await authInstance.handler(
        new Request(url, {
          method: request.method,
          headers,
          ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
        }),
      );

      reply.status(response.status);
      response.headers.forEach((value, key) => {
        if (key.toLowerCase() !== 'set-cookie') reply.header(key, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) reply.header('set-cookie', cookies);

      return reply.send(response.body ? await response.text() : null);
    },
  });
}

/**
 * Encaminha `/api/auth/*` (Área do Cliente) e `/api/admin-auth/*` (Backoffice Master)
 * para suas respectivas instâncias isoladas do Better Auth.
 */
export function registerAuthRoutes(app: FastifyInstance, ctx: AppContext) {
  mountAuthHandler(app, ctx, '/api/auth', ctx.auth);
  mountAuthHandler(app, ctx, '/api/admin-auth', ctx.adminAuth);
}