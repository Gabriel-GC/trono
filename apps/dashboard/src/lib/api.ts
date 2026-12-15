import { TENANT_HEADER, type ApiErrorBody } from '@trono/shared';
import { getApiUrl } from './env';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiErrorBody | null,
  ) {
    super(body?.message ?? `Erro HTTP ${status}`);
    this.name = 'ApiError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  tenantId?: string | null;
  signal?: AbortSignal;
}

/**
 * Cliente HTTP da API. Envia o cookie de sessão (credentials: 'include') e,
 * quando informado, o header do tenant ativo.
 */
export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.tenantId) headers[TENANT_HEADER] = opts.tenantId;

  const res = await fetch(`${getApiUrl()}${path}`, {
    method: opts.method ?? 'GET',
    credentials: 'include',
    headers,
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
  });

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const data: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, (data as ApiErrorBody | null) ?? null);
  return data as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Erro inesperado';
}
