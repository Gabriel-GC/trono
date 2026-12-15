import { loadRootEnv } from '@trono/database';
import { z } from 'zod';

loadRootEnv();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  BETTER_AUTH_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET precisa ter ao menos 32 caracteres'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    ),
  ALLOW_LAN_ORIGINS: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v),
})
  .transform((data) => ({
    ...data,
    ALLOW_LAN_ORIGINS:
      data.ALLOW_LAN_ORIGINS !== undefined
        ? data.ALLOW_LAN_ORIGINS === 'true'
        : data.NODE_ENV === 'development',
  }));

export type Env = z.infer<typeof envSchema>;

function parseEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('✖ Variáveis de ambiente inválidas:\n' + z.prettifyError(parsed.error));
    process.exit(1);
  }
  return parsed.data;
}

export const env = parseEnv();
