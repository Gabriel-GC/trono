import { createAuthClient } from 'better-auth/react';
import { getApiUrl } from './env';

type AuthClient = ReturnType<typeof createAuthClient>;

let cachedClient: AuthClient | null = null;
let cachedBaseUrl: string | null = null;

/**
 * Cliente do Better Auth apontando para a API (que serve `/api/auth/*`).
 * Criado sob demanda no navegador para acompanhar o host/IP atual (localhost ou Wi-Fi).
 */
export function getAuthClient(): AuthClient {
  const baseURL = getApiUrl();
  if (!cachedClient || cachedBaseUrl !== baseURL) {
    cachedBaseUrl = baseURL;
    cachedClient = createAuthClient({
      baseURL,
      fetchOptions: { credentials: 'include' },
    });
  }
  return cachedClient;
}
