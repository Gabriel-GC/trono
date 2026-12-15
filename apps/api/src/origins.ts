import type { Env } from './env.js';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Verifica se um hostname é loopback ou pertence às faixas IPv4 privadas
 * (RFC 1918: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16) usadas em redes Wi-Fi/LAN.
 */
export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (LOOPBACK_HOSTS.has(host)) return true;

  const parts = host.split('.');
  if (parts.length !== 4) return false;

  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;

  const [a, b] = octets as [number, number, number, number];
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/**
 * Valida se uma `Origin` HTTP/WebSocket é autorizada:
 * 1. Lista explícita em `CORS_ORIGINS`; ou
 * 2. Qualquer IP privado da LAN/Wi-Fi quando `ALLOW_LAN_ORIGINS` estiver ativo.
 */
export function isOriginAllowed(origin: string | undefined, env: Env): boolean {
  if (!origin) return false;
  if (env.CORS_ORIGINS.includes(origin)) return true;
  if (!env.ALLOW_LAN_ORIGINS) return false;

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return isPrivateOrLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}
