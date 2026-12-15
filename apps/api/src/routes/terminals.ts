import { and, asc, eq, station, tenant, terminal } from '@trono/database';
import {
  authenticateTerminalSchema,
  createTerminalSchema,
  idSchema,
  updateTerminalSchema,
  verifyExitPinSchema,
  type TerminalAuthResponseDTO,
  type TerminalDTO,
} from '@trono/shared';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { HttpError, badRequest, forbidden, notFound, tenantSuspended, unauthorized } from '../errors.js';
import { requireTenantRole, requireTerminalAuth } from '../guards.js';
import { toTerminalDTO } from '../mappers.js';
import { emitTerminalRevoked } from '../realtime.js';
import { AuditService } from '../services/audit.js';
import { PlanLimitsService } from '../services/plan-limits.js';
import { signTerminalToken, terminalDeviceRedisKey } from '../terminal-token.js';

const paramsSchema = z.object({ id: idSchema });

export function registerTerminalRoutes(app: FastifyInstance, ctx: AppContext) {
  /**
   * Pareamento/login de terminal (`CONSUMER` ou `KDS`).
   * Grava `activeDeviceId` no PostgreSQL e no Redis e revoga via Socket.io
   * qualquer dispositivo que estivesse conectado anteriormente na mesma tela.
   */
  app.post('/api/terminals/authenticate', async (request): Promise<TerminalAuthResponseDTO> => {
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
  app.post('/api/terminals/verify-exit-pin', async (request) => {
    const termCtx = await requireTerminalAuth(ctx, request, ['CONSUMER', 'KDS']);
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

  // --- Gestão de Terminais pelo Estabelecimento (protegida por PlanLimitsService) ---
  app.get('/api/terminals', async (request): Promise<TerminalDTO[]> => {
    const { tenantId } = await requireTenantRole(ctx, request, ['CLIENT_OWNER', 'CLIENT_MANAGER']);
    const rows = await ctx.db
      .select()
      .from(terminal)
      .where(eq(terminal.tenantId, tenantId))
      .orderBy(asc(terminal.type), asc(terminal.name));
    return rows.map(toTerminalDTO);
  });

  app.post('/api/terminals', async (request, reply) => {
    const { tenantId, userId } = await requireTenantRole(ctx, request, ['CLIENT_OWNER', 'CLIENT_MANAGER']);
    const input = createTerminalSchema.parse(request.body);
    const pinHash = await hashPassword(input.pin);

    const created = await ctx.db.transaction(async (tx) => {
      if (input.stationId) {
        const [st] = await tx
          .select({ id: station.id })
          .from(station)
          .where(and(eq(station.id, input.stationId), eq(station.tenantId, tenantId)))
          .limit(1);
        if (!st) throw badRequest('Praça inválida para este estabelecimento');
      }

      if (input.isActive) {
        await PlanLimitsService.assertCanAddTerminal(tx, tenantId, input.type);
      }

      const [t] = await tx
        .insert(terminal)
        .values({
          tenantId,
          name: input.name,
          type: input.type,
          stationId: input.stationId ?? null,
          tableOrLabel: input.tableOrLabel ?? null,
          accessCode: input.accessCode,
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

      return t;
    });

    return reply.status(201).send(toTerminalDTO(created));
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

    return toTerminalDTO(updated);
  });
}
