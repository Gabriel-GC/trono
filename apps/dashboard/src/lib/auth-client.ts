import { createAuthClient } from 'better-auth/react';
import { getApiUrl } from './env';

type AuthClient = ReturnType<typeof createAuthClient>;

let cachedClient: AuthClient | null = null;
let cachedClientUrl: string | null = null;

let cachedAdminClient: AuthClient | null = null;
let cachedAdminUrl: string | null = null;

/** Cliente Better Auth da Área do Cliente (`/api/auth`, cookie `trono_client`). */
export function getAuthClient(): AuthClient {
  const baseURL = getApiUrl();
  if (!cachedClient || cachedClientUrl !== baseURL) {
    cachedClientUrl = baseURL;
    cachedClient = createAuthClient({
      baseURL,
      basePath: '/api/auth',
      fetchOptions: { credentials: 'include' },
    });
  }
  return cachedClient;
}

/** Cliente Better Auth exclusivo do Backoffice Master (`/api/admin-auth`, cookie `trono_admin`). */
export function getAdminAuthClient(): AuthClient {
  const baseURL = getApiUrl();
  if (!cachedAdminClient || cachedAdminUrl !== baseURL) {
    cachedAdminUrl = baseURL;
    cachedAdminClient = createAuthClient({
      baseURL,
      basePath: '/api/admin-auth',
      fetchOptions: { credentials: 'include' },
    });
  }
  return cachedAdminClient;
}