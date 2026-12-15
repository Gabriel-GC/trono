import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { forbidden } from '../errors.js';

/**
 * Encaminha /api/auth/* para o handler Fetch do Better Auth
 * (sign-in, sign-out, get-session, etc.).
 *
 * O auto-cadastro público (`/api/auth/sign-up/*`) está desativado: contas de
 * clientes e equipe são provisionadas exclusivamente pela plataforma TRONO.
 */
export function registerAuthRoutes(app: FastifyInstance, ctx: AppContext) {
  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    async handler(request, reply) {
      const pathname = request.url.split('?')[0] ?? '';
      if (request.method === 'POST' && pathname.startsWith('/api/auth/sign-up')) {
        throw forbidden(
          'O auto-cadastro público está desativado. Novas contas são provisionadas pela equipe TRONO.',
          'SELF_SIGNUP_DISABLED',
        );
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
      const response = await ctx.auth.handler(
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
