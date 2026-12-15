const CONFIGURED_API_URL = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, '') || '';
const API_PORT = process.env.NEXT_PUBLIC_API_PORT?.trim() || '3001';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Resolve a URL da API vista pelo navegador.
 *
 * - Quando `NEXT_PUBLIC_API_URL` aponta para um domínio público (produção), usa-o.
 * - Em dev local / Wi-Fi (sem `NEXT_PUBLIC_API_URL`, ou quando configurado com `localhost`
 *   mas acessado via IP da rede como `http://192.168.15.6:3000`), usa automaticamente
 *   o mesmo protocolo e hostname da aba atual na porta da API (`3001`).
 *   Isso mantém dashboard e API no mesmo site (`SameSite=Lax`), preservando cookies
 *   de sessão e Socket.io em qualquer dispositivo da rede local.
 */
export function getApiUrl(): string {
  if (typeof window === 'undefined') {
    return CONFIGURED_API_URL || `http://localhost:${API_PORT}`;
  }

  if (CONFIGURED_API_URL) {
    try {
      const url = new URL(CONFIGURED_API_URL);
      if (LOOPBACK_HOSTS.has(url.hostname) && !LOOPBACK_HOSTS.has(window.location.hostname)) {
        url.hostname = window.location.hostname;
        return url.toString().replace(/\/+$/, '');
      }
      return CONFIGURED_API_URL;
    } catch {
      return CONFIGURED_API_URL;
    }
  }

  return `${window.location.protocol}//${window.location.hostname}:${API_PORT}`;
}
