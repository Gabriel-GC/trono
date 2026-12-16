import type { ApiErrorBody, TenantStatus } from '@trono/shared';
import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError, z } from 'zod';

type ErrorExtras = Omit<ApiErrorBody, 'error' | 'message'>;

/** Erro HTTP de domínio. Lançado nos handlers e convertido pelo error handler global. */
export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly extras?: ErrorExtras,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (msg: string) => new HttpError(400, 'BAD_REQUEST', msg);
export const unauthorized = (msg = 'Não autenticado') => new HttpError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'Sem permissão para esta ação', code = 'FORBIDDEN') => new HttpError(403, code, msg);
export const notFound = (msg = 'Recurso não encontrado') => new HttpError(404, 'NOT_FOUND', msg);
export const conflict = (msg: string) => new HttpError(409, 'CONFLICT', msg);
export const tooManyRequests = (msg = 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.') =>
  new HttpError(429, 'TOO_MANY_REQUESTS', msg);

export const tenantSuspended = (status: TenantStatus, reason: string | null) =>
  new HttpError(
    403,
    'TENANT_SUSPENDED',
    reason
      ? `Estabelecimento ${status === 'BLOCKED' ? 'bloqueado' : 'suspenso'}: ${reason}`
      : `Estabelecimento ${status === 'BLOCKED' ? 'bloqueado' : 'suspenso'}. Entre em contato com o suporte TRONO.`,
    { status, reason },
  );

export const planLimitReached = (resource: string, limit: number, inUse: number, label: string) =>
  new HttpError(
    403,
    'PLAN_LIMIT_REACHED',
    `Limite do plano atingido para ${label} (${inUse}/${limit} em uso). Faça upgrade de plano com a TRONO.`,
    { resource, limit, inUse },
  );

/** Extrai o erro do PostgreSQL (postgres.js) mesmo quando embrulhado pelo Drizzle (`cause`). */
function pgError(err: unknown): { code: string; constraint_name?: string } | null {
  let current: unknown = err;
  for (let i = 0; i < 3 && current; i++) {
    if (typeof current === 'object' && current !== null && 'code' in current) {
      const code = (current as { code: unknown }).code;
      if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) {
        return current as { code: string; constraint_name?: string };
      }
    }
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError | Error, request, reply) => {
    const send = (status: number, body: ApiErrorBody) => reply.status(status).send(body);

    if (err instanceof HttpError) {
      return send(err.statusCode, { error: err.code, message: err.message, ...err.extras });
    }
    if (err instanceof ZodError) {
      return send(400, { error: 'VALIDATION_ERROR', message: 'Dados inválidos', issues: z.flattenError(err) });
    }

    const pg = pgError(err);
    if (pg?.code === '23505') {
      return send(409, { error: 'CONFLICT', message: `Registro duplicado (${pg.constraint_name ?? 'unique'})` });
    }
    if (pg?.code === '23503') {
      return send(409, {
        error: 'CONFLICT',
        message: `Violação de integridade referencial (${pg.constraint_name ?? 'fk'})`,
      });
    }
    if (pg?.code === '23514') {
      return send(400, { error: 'BAD_REQUEST', message: `Valor inválido (${pg.constraint_name ?? 'check'})` });
    }

    const statusCode = 'statusCode' in err && typeof err.statusCode === 'number' ? err.statusCode : 500;
    if (statusCode >= 500) request.log.error(err);
    return send(statusCode, {
      error: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      message: statusCode >= 500 ? 'Erro interno' : err.message,
    });
  });
}
