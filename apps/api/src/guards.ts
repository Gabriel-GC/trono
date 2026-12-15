import { and, eq, membership, tenant, terminal, user } from '@trono/database';
import {
  PERMISSIONS,
  TENANT_HEADER,
  hasPlatformRole,
  hasTenantRole,
  idSchema,
  type Permission,
  type PlatformRole,
  type TenantRole,
  type TerminalType,
  type UserScope,
} from '@trono/shared';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyRequest } from 'fastify';
import type { AuthSession } from './auth.js';
import type { AppContext, PlatformContext, TenantContext, TerminalContext } from './context.js';
import { HttpError, badRequest, forbidden, tenantSuspended, unauthorized } from './errors.js';
import { extractTerminalToken, terminalDeviceRedisKey, verifyTerminalToken } from './terminal-token.js';

export interface ActiveUserRecord {
  id: string;
  name: string;
  email: string;
  scope: UserScope;
  platformRole: PlatformRole | null;
  mustChangePassword: boolean;
  isActive: boolean;
}

export type AuthScopeKind = 'client' | 'admin';

/** Exige sessão válida do Better Auth (cookie isolado por escopo) e rejeita tokens de terminal. */
export async function requireSession(
  ctx: AppContext,
  request: FastifyRequest,
  kind: AuthScopeKind = 'client',
): Promise<AuthSession> {
  if (extractTerminalToken(request.headers)) {
    throw forbidden('Terminais não podem acessar rotas de usuários', 'TERMINAL_FORBIDDEN');
  }
  const authInstance = kind === 'admin' ? ctx.adminAuth : ctx.auth;
  const session = await authInstance.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (!session) throw unauthorized();
  return session;
}

/** Carrega os atributos atualizados do usuário autenticado diretamente do PostgreSQL. */
export async function requireActiveUser(
  ctx: AppContext,
  request: FastifyRequest,
  kind: AuthScopeKind = 'client',
): Promise<ActiveUserRecord> {
  const session = await requireSession(ctx, request, kind);
  const [dbUser] = await ctx.db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      scope: user.scope,
      platformRole: user.platformRole,
      mustChangePassword: user.mustChangePassword,
      isActive: user.isActive,
    })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);

  if (!dbUser || !dbUser.isActive) {
    throw forbidden('Conta de usuário desativada', 'USER_INACTIVE');
  }
  return dbUser;
}

/** Busca o vínculo do usuário em um tenant + status atual do tenant. */
export async function findMembershipWithTenantStatus(ctx: AppContext, userId: string, tenantId: string) {
  const [row] = await ctx.db
    .select({
      role: membership.role,
      tenantStatus: tenant.status,
      statusReason: tenant.statusReason,
    })
    .from(membership)
    .innerJoin(tenant, eq(tenant.id, membership.tenantId))
    .where(and(eq(membership.userId, userId), eq(membership.tenantId, tenantId)))
    .limit(1);
  return row ?? null;
}

/**
 * Guard exclusivo da equipe interna TRONO (`user.scope === 'PLATFORM'`).
 * Valida exclusivamente a sessão corporativa (`trono_admin`).
 */
export async function requirePlatformRole(
  ctx: AppContext,
  request: FastifyRequest,
  allowedRoles: readonly PlatformRole[],
): Promise<PlatformContext> {
  const dbUser = await requireActiveUser(ctx, request, 'admin');
  if (dbUser.scope !== 'PLATFORM' || !hasPlatformRole(dbUser.platformRole, allowedRoles)) {
    throw forbidden('Acesso restrito à equipe da plataforma TRONO');
  }
  return { userId: dbUser.id, platformRole: dbUser.platformRole };
}

/**
 * Guard exclusivo de usuários de estabelecimento (`user.scope === 'TENANT'`).
 * Valida exclusivamente a sessão do cliente (`trono_client`).
 */
export async function requireTenantRole(
  ctx: AppContext,
  request: FastifyRequest,
  allowedRoles: readonly TenantRole[],
): Promise<TenantContext> {
  const dbUser = await requireActiveUser(ctx, request, 'client');
  if (dbUser.scope !== 'TENANT') {
    throw forbidden('Esta rota é exclusiva para usuários de estabelecimentos');
  }

  const raw = request.headers[TENANT_HEADER];
  const parsed = idSchema.safeParse(Array.isArray(raw) ? raw[0] : raw);
  if (!parsed.success) throw badRequest(`Header ${TENANT_HEADER} ausente ou inválido`);
  const tenantId = parsed.data;

  const link = await findMembershipWithTenantStatus(ctx, dbUser.id, tenantId);
  if (!link) throw forbidden('Você não é membro deste estabelecimento');
  if (link.tenantStatus !== 'ACTIVE') throw tenantSuspended(link.tenantStatus, link.statusReason);
  if (!hasTenantRole(link.role, allowedRoles)) throw forbidden();

  return { userId: dbUser.id, tenantId, role: link.role };
}

/**
 * Atalho baseado na matriz `PERMISSIONS` (@trono/shared), delegando integralmente
 * para `requireTenantRole` (mantém 100% das rotas da Sprint 1 blindadas).
 */
export async function requireTenant(
  ctx: AppContext,
  request: FastifyRequest,
  permission: Permission,
): Promise<TenantContext> {
  return requireTenantRole(ctx, request, PERMISSIONS[permission]);
}

/**
 * Guard exclusivo de terminais pareados (`CONSUMER` ou `KDS`).
 *
 * Valida:
 * 1. Assinatura HMAC e validade do token de terminal (`x-terminal-token` ou `Bearer`);
 * 2. Tipo exato esperado (`CONSUMER` jamais acessa rotas `KDS` e vice-versa → `HTTP 403`);
 * 3. `terminal.isActive === true` e `tenant.status === 'ACTIVE'`;
 * 4. Trava de sessão única (`deviceId === activeDeviceId`) no Redis e no PostgreSQL.
 */
export async function requireTerminalAuth(
  ctx: AppContext,
  request: FastifyRequest,
  expectedType: TerminalType | readonly TerminalType[],
): Promise<TerminalContext> {
  const rawToken = extractTerminalToken(request.headers);
  if (!rawToken) {
    const existingSession = await ctx.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (existingSession) throw forbidden('Rotas de terminal são exclusivas para dispositivos pareados');
    throw unauthorized('Token de terminal ausente');
  }

  const payload = verifyTerminalToken(rawToken, ctx.env.BETTER_AUTH_SECRET);
  if (!payload) throw unauthorized('Token de terminal inválido ou expirado');

  const allowedTypes: readonly TerminalType[] = Array.isArray(expectedType)
    ? expectedType
    : [expectedType as TerminalType];

  if (!allowedTypes.includes(payload.type)) {
    throw new HttpError(403, 'TERMINAL_TYPE_FORBIDDEN', 'Este tipo de terminal não tem permissão para esta rota');
  }

  const [row] = await ctx.db
    .select({ terminal, tenantStatus: tenant.status, statusReason: tenant.statusReason })
    .from(terminal)
    .innerJoin(tenant, eq(tenant.id, terminal.tenantId))
    .where(and(eq(terminal.id, payload.sub), eq(terminal.tenantId, payload.tenantId)))
    .limit(1);

  if (!row) throw unauthorized('Terminal não encontrado');
  if (!row.terminal.isActive) {
    throw new HttpError(403, 'TERMINAL_INACTIVE', 'Este terminal está desativado');
  }
  if (row.tenantStatus !== 'ACTIVE') {
    throw tenantSuspended(row.tenantStatus, row.statusReason);
  }
  if (!allowedTypes.includes(row.terminal.type)) {
    throw new HttpError(403, 'TERMINAL_TYPE_FORBIDDEN', 'Este tipo de terminal não tem permissão para esta rota');
  }

  const redisKey = terminalDeviceRedisKey(row.terminal.id);
  const redisDeviceId = await ctx.redis.get(redisKey);
  const activeDeviceId = redisDeviceId ?? row.terminal.activeDeviceId;

  if (!activeDeviceId || activeDeviceId !== payload.deviceId || row.terminal.activeDeviceId !== payload.deviceId) {
    throw new HttpError(
      403,
      'TERMINAL_SESSION_REVOKED',
      'Sessão encerrada: outro dispositivo assumiu este terminal ou o acesso foi revogado',
    );
  }

  if (!redisDeviceId) {
    await ctx.redis.set(redisKey, payload.deviceId);
  }

  return {
    terminalId: row.terminal.id,
    tenantId: row.terminal.tenantId,
    type: row.terminal.type,
    stationId: row.terminal.stationId,
    tableOrLabel: row.terminal.tableOrLabel,
    deviceId: payload.deviceId,
  };
}
