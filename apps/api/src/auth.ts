import { account, session, user, verification, type Database } from '@trono/database';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { Env } from './env.js';
import { isOriginAllowed } from './origins.js';

/**
 * Better Auth (self-hosted). Sessões ficam no PostgreSQL (tabela `session`)
 * e são identificadas por cookie httpOnly assinado.
 *
 * O controle de acesso por tenant (OWNER/MANAGER/KITCHEN) NÃO fica no Better
 * Auth: é feito pela tabela `membership` + matriz `PERMISSIONS` (@trono/shared).
 */
export function createAuth(db: Database, env: Env) {
  return betterAuth({
    appName: 'TRONO',
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: (request) => {
      const origins = [...env.CORS_ORIGINS];
      const reqOrigin = request?.headers.get('origin')?.replace(/\/+$/, '');
      if (reqOrigin && isOriginAllowed(reqOrigin, env) && !origins.includes(reqOrigin)) {
        origins.push(reqOrigin);
      }
      return origins;
    },
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 dias
      updateAge: 60 * 60 * 24, // renova a cada 24h de uso
    },
    advanced: {
      useSecureCookies: env.BETTER_AUTH_URL.startsWith('https://'),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>;
