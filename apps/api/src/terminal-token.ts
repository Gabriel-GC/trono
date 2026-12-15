import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { TERMINAL_TOKEN_HEADER, TERMINAL_TYPES, type TerminalType } from '@trono/shared';

const TOKEN_PREFIX = 'trm';
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 dias (revogável a qualquer momento via Redis/DB)

export interface TerminalTokenPayload {
  /** ID do terminal (`terminals.id`). */
  sub: string;
  tenantId: string;
  type: TerminalType;
  deviceId: string;
  iat: number;
  exp: number;
}

export const terminalDeviceRedisKey = (terminalId: string) => `trono:terminal:device:${terminalId}`;

function signHmac(bodyB64: string, secret: string): string {
  return createHmac('sha256', secret).update(`${TOKEN_PREFIX}.${bodyB64}`).digest('base64url');
}

export function signTerminalToken(
  input: { terminalId: string; tenantId: string; type: TerminalType; deviceId: string },
  secret: string,
  ttlSeconds: number = DEFAULT_TTL_SECONDS,
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: TerminalTokenPayload = {
    sub: input.terminalId,
    tenantId: input.tenantId,
    type: input.type,
    deviceId: input.deviceId,
    iat: now,
    exp: now + ttlSeconds,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signHmac(bodyB64, secret);
  return `${TOKEN_PREFIX}.${bodyB64}.${sig}`;
}

export function verifyTerminalToken(rawToken: string, secret: string): TerminalTokenPayload | null {
  const parts = rawToken.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return null;
  const [, bodyB64, providedSig] = parts;
  if (!bodyB64 || !providedSig) return null;

  const expectedSig = signHmac(bodyB64, secret);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as Partial<TerminalTokenPayload>;
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.tenantId !== 'string' ||
      typeof parsed.deviceId !== 'string' ||
      typeof parsed.type !== 'string' ||
      !(TERMINAL_TYPES as readonly string[]).includes(parsed.type) ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) return null;
    return parsed as TerminalTokenPayload;
  } catch {
    return null;
  }
}

export function extractTerminalToken(headers: IncomingHttpHeaders): string | null {
  const direct = headers[TERMINAL_TOKEN_HEADER];
  const rawDirect = Array.isArray(direct) ? direct[0] : direct;
  if (rawDirect && rawDirect.trim()) return rawDirect.trim();

  const auth = headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const candidate = auth.slice('Bearer '.length).trim();
    if (candidate.startsWith(`${TOKEN_PREFIX}.`)) return candidate;
  }
  return null;
}
