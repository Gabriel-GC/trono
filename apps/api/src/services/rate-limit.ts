import type { FastifyReply } from 'fastify';
import type { Redis } from 'ioredis';
import { tooManyRequests } from '../errors.js';

export interface RateLimitRule {
  /** Identificador lógico da rota (ex.: "terminal-auth", "exit-pin", "public-lead"). */
  bucket: string;
  /** Chave do ator (ex.: IP ou terminalId). */
  identifier: string;
  /** Máximo de requisições dentro da janela. */
  max: number;
  /** Duração da janela em segundos. */
  windowSeconds: number;
  /** Mensagem customizada caso estoure o limite. */
  message?: string;
}

/**
 * Rate limiter atômico via Redis (janela fixa com INCR + EXPIRE).
 * Protege rotas sensíveis (PINs de terminal, saída Kiosk, login e captação de leads)
 * contra ataques de força bruta ou spam, sem derrubar a requisição caso o Redis oscile.
 */
export async function enforceRateLimit(
  redis: Redis,
  reply: FastifyReply,
  rule: RateLimitRule,
): Promise<void> {
  const key = `trono:rl:${rule.bucket}:${rule.identifier}`;
  let current = 0;
  let ttl = rule.windowSeconds;

  try {
    current = await redis.incr(key);
    if (current === 1) {
      await redis.expire(key, rule.windowSeconds);
    } else {
      const remaining = await redis.ttl(key);
      if (remaining > 0) ttl = remaining;
      else await redis.expire(key, rule.windowSeconds);
    }
  } catch {
    // Fail-open controlado se o Redis oscilar momentaneamente.
    return;
  }

  reply.header('x-ratelimit-limit', String(rule.max));
  reply.header('x-ratelimit-remaining', String(Math.max(0, rule.max - current)));

  if (current > rule.max) {
    reply.header('retry-after', String(Math.max(1, ttl)));
    throw tooManyRequests(
      rule.message ??
        `Muitas tentativas em sequência. Aguarde ${Math.max(1, ttl)}s antes de tentar novamente.`,
    );
  }
}

export const RateLimitService = {
  enforceRateLimit,
};
