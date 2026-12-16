import { randomBytes } from 'node:crypto';
import { and, asc, eq, plan, station, tenant, terminal } from '@trono/database';
import {
  authenticateTerminalSchema,
  createScreenSchema,
  getEffectiveTenantLimits,
  idSchema,
  updateTerminalSchema,
  verifyExitPinSchema,
  type CreateScreenResponseDTO,
  type ScreenDTO,
  type ScreensSummaryDTO,
  type TerminalAuthResponseDTO,
  type TerminalDTO,
  type TerminalType,
} from '@trono/shared';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { HttpError, badRequest, forbidden, notFound, tenantSuspended, unauthorized } from '../errors.js';
import { requireTenantRole, requireTerminalAuth } from '../guards.js';
import { toTerminalDTO } from '../mappers.js';
import { emitTerminalRevoked, emitTerminalsChanged } from '../realtime.js';
import { AuditService } from '../services/audit.js';
import { PlanLimitsService } from '../services/plan-limits.js';
import { RateLimitService } from '../services/rate-limit.js';
import { signTerminalToken, terminalDeviceRedisKey } from '../terminal-token.js';

const paramsSchema = z.object({ id: idSchema });

function generateAccessCode(tenantSlug: string, type: TerminalType): string {
  const prefix = tenantSlug
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(3, 'X');
  const kind = type === 'CONSUMER' ? 'T' : 'K';
  const suffix = randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${kind}${suffix}`;
}

export function registerTerminalRoutes(app: FastifyInstance, ctx: AppContext) {
  /**
   * Pareamento/login de terminal (`CONSUMER` ou `KDS`).
   * Grava `activeDeviceId` no PostgreSQL e no Redis e revoga via Socket.io
   * qualquer dispositivo que estivesse conectado anteriormente na mesma tela.
   */
  app.post('/api/terminals/authenticate', async (request, reply): Promise<TerminalAuthResponseDTO> => {
    await RateLimitService.enforceRateLimit(ctx.redis, reply, {
      bucket: 'terminal-auth',
      identifier: request.ip || 'unknown',
      max: 15,
      windowSeconds: 60,
      message: 'Muitas tentativas de pareamento. Aguarde 1 minuto antes de tentar novamente.',
    });
    const input = authenticateTerminalSchema.parse(request.body);

    const [row] = await ctx.db
      .select({ terminal, tenant })
      .from(terminal)
      .innerJoin(tenant, eq(tenant.id, terminal.tenantId))
      .where(eq(terminal.accessCode, input.accessCode))
      .limit(1);

    if (!row) throw unauthorized('Código de acesso ou PIN inválido');

    const pinValid = await verifyPassword({ hash: row.terminal.pinHash, password: input.pin });
    if (!pinValid) throw unauthorized('Código de acesso ou PIN inválido');

    if (!row.terminal.isActive) {
      throw new HttpError(403, 'TERMINAL_INACTIVE', 'Este terminal está desativado pelo estabelecimento');
    }
    if (row.tenant.status !== 'ACTIVE') {
      throw tenantSuspended(row.tenant.status, row.tenant.statusReason);
    }

    const redisKey = terminalDeviceRedisKey(row.terminal.id);
    const cachedDeviceId = await ctx.redis.get(redisKey);
    const previousDeviceId = cachedDeviceId ?? row.terminal.activeDeviceId;
    const replacedPreviousDevice = Boolean(previousDeviceId && previousDeviceId !== input.deviceId);
    const now = new Date();

    await ctx.db.transaction(async (tx) => {
      await tx
        .update(terminal)
        .set({ activeDeviceId: input.deviceId, lastSeenAt: now })
        .where(eq(terminal.id, row.terminal.id));

      if (replacedPreviousDevice) {
        await AuditService.recordAuditLog(tx, {
          actorScope: 'SYSTEM',
          targetTenantId: row.tenant.id,
          action: 'TERMINAL_REVOKED',
          metadataJson: {
            terminalId: row.terminal.id,
            accessCode: row.terminal.accessCode,
            previousDeviceId,
            newDeviceId: input.deviceId,
            reason: 'SESSION_TAKEN_OVER',
          },
          ipAddress: request.ip,
        });
      }

      await AuditService.recordAuditLog(tx, {
        actorScope: 'SYSTEM',
        targetTenantId: row.tenant.id,
        action: 'TERMINAL_AUTHENTICATED',
        metadataJson: {
          terminalId: row.terminal.id,
          accessCode: row.terminal.accessCode,
          type: row.terminal.type,
          deviceId: input.deviceId,
        },
        ipAddress: request.ip,
      });
    });

    await ctx.redis.set(redisKey, input.deviceId);

    if (replacedPreviousDevice) {
      emitTerminalRevoked(
        ctx.io,
        row.tenant.id,
        row.terminal.id,
        'Outro dispositivo assumiu esta tela. Esta sessão foi encerrada.',
      );
    }

    emitTerminalsChanged(ctx.io, row.tenant.id);

    const token = signTerminalToken(
      {
        terminalId: row.terminal.id,
        tenantId: row.tenant.id,
        type: row.terminal.type,
        deviceId: input.deviceId,
      },
      ctx.env.BETTER_AUTH_SECRET,
    );

    return {
      token,
      terminal: {
        id: row.terminal.id,
        tenantId: row.tenant.id,
        tenantName: row.tenant.name,
        tenantSlug: row.tenant.slug,
        name: row.terminal.name,
        type: row.terminal.type,
        stationId: row.terminal.stationId,
        tableOrLabel: row.terminal.tableOrLabel,
        accessCode: row.terminal.accessCode,
      },
    };
  });

  /** Valida o PIN gerencial (`tenant.kioskExitPinHash`) para saída do modo Kiosk. */
  app.post('/api/terminals/verify-exit-pin', async (request, reply) => {
    const termCtx = await requireTerminalAuth(ctx, request, ['CONSUMER', 'KDS']);
    await RateLimitService.enforceRateLimit(ctx.redis, reply, {
      bucket: 'terminal-exit-pin',
      identifier: termCtx.terminalId,
      max: 10,
      windowSeconds: 60,
      message: 'Muitas tentativas de PIN incorreto. Aguarde 1 minuto antes de tentar novamente.',
    });
    const input = verifyExitPinSchema.parse(request.body);

    const [t] = await ctx.db
      .select({ kioskExitPinHash: tenant.kioskExitPinHash })
      .from(tenant)
      .where(eq(tenant.id, termCtx.tenantId))
      .limit(1);

    if (!t?.kioskExitPinHash) {
      throw forbidden('PIN de saída Kiosk não configurado neste estabelecimento', 'EXIT_PIN_NOT_CONFIGURED');
    }

    const valid = await verifyPassword({ hash: t.kioskExitPinHash, password: input.pin });
    if (!valid) {
      throw forbidden('PIN de saída inválido', 'INVALID_EXIT_PIN');
    }

    return { ok: true };
  });

  /** Endpoints base para verificação de sessão isolada por tipo de terminal (`CONSUMER` vs `KDS`). */
  app.get('/api/terminals/consumer/session', async (request) => {
    return requireTerminalAuth(ctx, request, 'CONSUMER');
  });

  app.get('/api/terminals/kds/session', async (request) => {
    return requireTerminalAuth(ctx, request, 'KDS');
  });

  // --- Gestão de Telas pelo Estabelecimento (protegida por PlanLimitsService) ---
  app.get('/api/terminals', async (request): Promise<TerminalDTO[]> => {
    const { tenantId } = await requireTenantRole(ctx, request, ['CLIENT_OWNER', 'CLIENT_MANAGER']);
    const rows = await ctx.db
      .select()
      .from(terminal)
      .where(eq(terminal.tenantId, tenantId))
      .orderBy(asc(terminal.type), asc(terminal.name));
    return rows.map(toTerminalDTO);
  });

  /** Resumo completo de telas + praças + limites do plano (usado em `/screens` e Visão Geral). */
  app.get('/api/terminals/summary', async (request): Promise<ScreensSummaryDTO> => {
    const { tenantId } = await requireTenantRole(ctx, request, ['CLIENT_OWNER', 'CLIENT_MANAGER']);

    const [[tenantRow], screenRows, stationRows] = await Promise.all([
      ctx.db
        .select({
          planId: tenant.planId,
          kioskExitPinHash: tenant.kioskExitPinHash,
          customMaxConsumerScreens: tenant.customMaxConsumerScreens,
          customMaxKdsScreens: tenant.customMaxKdsScreens,
        })
        .from(tenant)
        .where(eq(tenant.id, tenantId))
        .limit(1),
      ctx.db
        .select({ terminal, stationName: station.name })
        .from(terminal)
        .leftJoin(station, eq(station.id, terminal.stationId))
        .where(eq(terminal.tenantId, tenantId))
        .orderBy(asc(terminal.type), asc(terminal.name)),
      ctx.db
        .select()
        .from(station)
        .where(and(eq(station.tenantId, tenantId), eq(station.isActive, true)))
        .orderBy(asc(station.position), asc(station.name)),
    ]);

    if (!tenantRow) throw notFound('Estabelecimento não encontrado');

    const [planRow] = tenantRow.planId
      ? await ctx.db.select().from(plan).where(eq(plan.id, tenantRow.planId)).limit(1)
      : [undefined];

    const limits = getEffectiveTenantLimits(tenantRow, planRow);
    const screens: ScreenDTO[] = screenRows.map((row) => ({
      ...toTerminalDTO(row.terminal),
      stationName: row.stationName ?? null,
    }));

    const activeConsumer = screens.filter((s) => s.isActive && s.type === 'CONSUMER').length;
    const activeKds = screens.filter((s) => s.isActive && s.type === 'KDS').length;

    return {
      screens,
      stations: stationRows.map((st) => ({
        id: st.id,
        name: st.name,
        position: st.position,
        isActive: st.isActive,
        createdAt: st.createdAt.toISOString(),
        updatedAt: st.updatedAt.toISOString(),
      })),
      hasKioskExitPin: Boolean(tenantRow.kioskExitPinHash),
      limits: {
        planName: planRow?.name ?? null,
        consumer: {
          active: activeConsumer,
          max: limits.maxConsumerScreens,
          exceeded: activeConsumer > limits.maxConsumerScreens,
        },
        kds: {
          active: activeKds,
          max: limits.maxKdsScreens,
          exceeded: activeKds > limits.maxKdsScreens,
        },
      },
    };
  });

  app.post('/api/terminals', async (request, reply): Promise<CreateScreenResponseDTO> => {
    const { tenantId, userId } = await requireTenantRole(ctx, request, ['CLIENT_OWNER', 'CLIENT_MANAGER']);
    const input = createScreenSchema.parse(request.body);
    const pinHash = await hashPassword(input.pin);

    const created = await ctx.db.transaction(async (tx) => {
      const [tRow] = await tx
        .select({ slug: tenant.slug })
        .from(tenant)
        .where(eq(tenant.id, tenantId))
        .limit(1);
      if (!tRow) throw notFound('Estabelecimento não encontrado');

      let stationName: string | null = null;
      if (input.stationId) {
        const [st] = await tx
          .select({ id: station.id, name: station.name })
          .from(station)
          .where(and(eq(station.id, input.stationId), eq(station.tenantId, tenantId)))
          .limit(1);
        if (!st) throw badRequest('Praça inválida para este estabelecimento');
        stationName = st.name;
      }

      if (input.isActive) {
        await PlanLimitsService.assertCanAddTerminal(tx, tenantId, input.type);
      }

      let accessCode = input.accessCode;
      if (!accessCode) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const candidate = generateAccessCode(tRow.slug, input.type);
          const [exists] = await tx
            .select({ id: terminal.id })
            .from(terminal)
            .where(eq(terminal.accessCode, candidate))
            .limit(1);
          if (!exists) {
            accessCode = candidate;
            break;
          }
        }
        if (!accessCode) throw new Error('Falha ao gerar código único de acesso para a tela');
      }

      const [t] = await tx
        .insert(terminal)
        .values({
          tenantId,
          name: input.name,
          type: input.type,
          stationId: input.type === 'KDS' ? (input.stationId ?? null) : null,
          tableOrLabel: input.type === 'CONSUMER' ? (input.tableOrLabel ?? null) : null,
          accessCode,
          pinHash,
          isActive: input.isActive,
        })
        .returning();
      if (!t) throw new Error('Falha ao criar terminal');

      await AuditService.recordAuditLog(tx, {
        actorUserId: userId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'TERMINAL_CREATED',
        metadataJson: { terminalId: t.id, name: t.name, type: t.type, accessCode: t.accessCode },
        ipAddress: request.ip,
      });

      return { row: t, stationName };
    });

    emitTerminalsChanged(ctx.io, tenantId);

    return reply.status(201).send({
      screen: {
        ...toTerminalDTO(created.row),
        stationName: created.stationName,
      },
      pairing: {
        accessCode: created.row.accessCode,
        pin: input.pin,
        loginPath: '/screen-login',
      },
    });
  });

  app.patch('/api/terminals/:id', async (request): Promise<TerminalDTO> => {
    const { tenantId, userId } = await requireTenantRole(ctx, request, ['CLIENT_OWNER', 'CLIENT_MANAGER']);
    const { id } = paramsSchema.parse(request.params);
    const input = updateTerminalSchema.parse(request.body);
    const pinHash = input.pin ? await hashPassword(input.pin) : undefined;

    let shouldRevokeSocket = false;

    const updated = await ctx.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(terminal)
        .where(and(eq(terminal.id, id), eq(terminal.tenantId, tenantId)))
        .limit(1);
      if (!current) throw notFound('Terminal não encontrado');

      if (input.stationId) {
        const [st] = await tx
          .select({ id: station.id })
          .from(station)
          .where(and(eq(station.id, input.stationId), eq(station.tenantId, tenantId)))
          .limit(1);
        if (!st) throw badRequest('Praça inválida para este estabelecimento');
      }

      if (!current.isActive && input.isActive === true) {
        await PlanLimitsService.assertCanAddTerminal(tx, tenantId, current.type);
      }

      const deactivating = current.isActive && input.isActive === false;
      if (deactivating && current.activeDeviceId) shouldRevokeSocket = true;

      const [t] = await tx
        .update(terminal)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.stationId !== undefined ? { stationId: input.stationId } : {}),
          ...(input.tableOrLabel !== undefined ? { tableOrLabel: input.tableOrLabel } : {}),
          ...(input.accessCode !== undefined ? { accessCode: input.accessCode } : {}),
          ...(pinHash !== undefined ? { pinHash } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(deactivating ? { activeDeviceId: null } : {}),
        })
        .where(and(eq(terminal.id, id), eq(terminal.tenantId, tenantId)))
        .returning();
      if (!t) throw notFound('Terminal não encontrado');

      if (deactivating) {
        await AuditService.recordAuditLog(tx, {
          actorUserId: userId,
          actorScope: 'TENANT',
          targetTenantId: tenantId,
          action: 'TERMINAL_REVOKED',
          metadataJson: { terminalId: t.id, accessCode: t.accessCode, reason: 'DEACTIVATED' },
          ipAddress: request.ip,
        });
      }

      return t;
    });

    if (input.isActive === false) {
      await ctx.redis.del(terminalDeviceRedisKey(updated.id));
      if (shouldRevokeSocket) {
        emitTerminalRevoked(ctx.io, tenantId, updated.id, 'Terminal desativado pelo painel');
      }
    }

    emitTerminalsChanged(ctx.io, tenantId);
    return toTerminalDTO(updated);
  });

  /** Desvincula o dispositivo pareado em uma tela sem apagá-la (útil ao trocar um tablet/TV). */
  app.post('/api/terminals/:id/revoke', async (request): Promise<TerminalDTO> => {
    const { tenantId, userId } = await requireTenantRole(ctx, request, ['CLIENT_OWNER', 'CLIENT_MANAGER']);
    const { id } = paramsSchema.parse(request.params);

    const [updated] = await ctx.db
      .update(terminal)
      .set({ activeDeviceId: null })
      .where(and(eq(terminal.id, id), eq(terminal.tenantId, tenantId)))
      .returning();

    if (!updated) throw notFound('Terminal não encontrado');

    await ctx.redis.del(terminalDeviceRedisKey(id));
    emitTerminalRevoked(ctx.io, tenantId, id, 'Dispositivo desvinculado pelo painel do estabelecimento');
    emitTerminalsChanged(ctx.io, tenantId);

    await AuditService.recordAuditLog(ctx.db, {
      actorUserId: userId,
      actorScope: 'TENANT',
      targetTenantId: tenantId,
      action: 'TERMINAL_REVOKED',
      metadataJson: { terminalId: id, accessCode: updated.accessCode, reason: 'MANUAL_REVOKE' },
      ipAddress: request.ip,
    });

    return toTerminalDTO(updated);
  });

  /** Exclui definitivamente um terminal (revogando a sessão antes, se conectado). */
  app.delete('/api/terminals/:id', async (request, reply) => {
    const { tenantId, userId } = await requireTenantRole(ctx, request, ['CLIENT_OWNER', 'CLIENT_MANAGER']);
    const { id } = paramsSchema.parse(request.params);

    const [deleted] = await ctx.db
      .delete(terminal)
      .where(and(eq(terminal.id, id), eq(terminal.tenantId, tenantId)))
      .returning();

    if (!deleted) throw notFound('Terminal não encontrado');

    await ctx.redis.del(terminalDeviceRedisKey(id));
    if (deleted.activeDeviceId) {
      emitTerminalRevoked(ctx.io, tenantId, id, 'Terminal removido pelo painel do estabelecimento');
    }
    emitTerminalsChanged(ctx.io, tenantId);

    await AuditService.recordAuditLog(ctx.db, {
      actorUserId: userId,
      actorScope: 'TENANT',
      targetTenantId: tenantId,
      action: 'TERMINAL_DELETED',
      metadataJson: { terminalId: id, name: deleted.name, accessCode: deleted.accessCode },
      ipAddress: request.ip,
    });

    return reply.status(204).send();
  });
}