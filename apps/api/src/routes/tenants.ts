import { asc, eq, membership, plan, tenant, terminal } from '@trono/database';
import {
  createTenantSchema,
  forceChangePasswordSchema,
  getEffectiveTenantLimits,
  hasPlatformRole,
  idSchema,
  updateKioskExitPinSchema,
  updateTenantSchema,
  updateTenantStatusSchema,
  type MeDTO,
  type MyTenantDTO,
  type TenantDTO,
  type TenantSettingsDTO,
} from '@trono/shared';
import { hashPassword } from 'better-auth/crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { forbidden, notFound } from '../errors.js';
import { requireActiveUser, requirePlatformRole, requireTenant } from '../guards.js';
import { toTenantDTO } from '../mappers.js';
import { emitTenantStatusChanged } from '../realtime.js';
import { AuditService } from '../services/audit.js';
import { CredentialService } from '../services/credentials.js';
import { terminalDeviceRedisKey } from '../terminal-token.js';

const paramsSchema = z.object({ id: idSchema });

export function registerTenantRoutes(app: FastifyInstance, ctx: AppContext) {
  /** Usuário logado (com escopo/papel) + tenants dos quais é membro. */
  app.get('/me', async (request): Promise<MeDTO> => {
    const dbUser = await requireActiveUser(ctx, request, 'client');
    const rows = await ctx.db
      .select({ tenant, role: membership.role })
      .from(membership)
      .innerJoin(tenant, eq(tenant.id, membership.tenantId))
      .where(eq(membership.userId, dbUser.id))
      .orderBy(asc(tenant.name));

    const tenants: MyTenantDTO[] = rows.map((r) => ({ ...toTenantDTO(r.tenant), role: r.role }));
    return {
      user: {
        id: dbUser.id,
        name: dbUser.name,
        email: dbUser.email,
        scope: dbUser.scope,
        platformRole: dbUser.platformRole,
        mustChangePassword: dbUser.mustChangePassword,
      },
      tenants,
    };
  });

  /** Usuário logado na sessão corporativa do Backoffice Master (`trono_admin`). */
  app.get('/api/admin/me', async (request): Promise<MeDTO> => {
    const dbUser = await requireActiveUser(ctx, request, 'admin');
    return {
      user: {
        id: dbUser.id,
        name: dbUser.name,
        email: dbUser.email,
        scope: dbUser.scope,
        platformRole: dbUser.platformRole,
        mustChangePassword: dbUser.mustChangePassword,
      },
      tenants: [],
    };
  });

  /** Troca de senha do usuário autenticado na Área do Cliente (`trono_client`). */
  app.post('/me/change-password', async (request) => {
    const dbUser = await requireActiveUser(ctx, request, 'client');
    const input = forceChangePasswordSchema.parse(request.body);

    await CredentialService.changeUserPassword(ctx.db, {
      userId: dbUser.id,
      email: dbUser.email,
      scope: dbUser.scope,
      wasForced: dbUser.mustChangePassword,
      currentPassword: input.currentPassword,
      newPassword: input.newPassword,
      ipAddress: request.ip,
    });

    return { ok: true };
  });

  /** Troca de senha do usuário autenticado no Backoffice Master (`trono_admin`). */
  app.post('/api/admin/me/change-password', async (request) => {
    const dbUser = await requireActiveUser(ctx, request, 'admin');
    const input = forceChangePasswordSchema.parse(request.body);

    await CredentialService.changeUserPassword(ctx.db, {
      userId: dbUser.id,
      email: dbUser.email,
      scope: dbUser.scope,
      wasForced: dbUser.mustChangePassword,
      currentPassword: input.currentPassword,
      newPassword: input.newPassword,
      ipAddress: request.ip,
    });

    return { ok: true };
  });

  /**
   * Criação pública de estabelecimentos desativada: apenas administradores
   * internos da plataforma TRONO (`TRONO_OWNER` / `TRONO_ADMIN`) podem provisionar tenants.
   */
  app.post('/tenants', async (request, reply) => {
    const dbUser = await requireActiveUser(ctx, request, 'admin');
    if (dbUser.scope !== 'PLATFORM' || !hasPlatformRole(dbUser.platformRole, ['TRONO_OWNER', 'TRONO_ADMIN'])) {
      throw forbidden(
        'O auto-cadastro de estabelecimentos está desativado. Novas contas são provisionadas pela equipe TRONO.',
        'SELF_SIGNUP_DISABLED',
      );
    }

    const input = createTenantSchema.parse(request.body);
    const created = await ctx.db.transaction(async (tx) => {
      const [t] = await tx
        .insert(tenant)
        .values({
          name: input.name,
          slug: input.slug,
          planId: input.planId ?? null,
          document: input.document ?? null,
          contactPhone: input.contactPhone ?? null,
          customMaxConsumerScreens: input.customMaxConsumerScreens ?? null,
          customMaxKdsScreens: input.customMaxKdsScreens ?? null,
        })
        .returning();
      if (!t) throw new Error('Falha ao criar tenant');

      await AuditService.recordAuditLog(tx, {
        actorUserId: dbUser.id,
        actorScope: 'PLATFORM',
        targetTenantId: t.id,
        action: 'TENANT_CREATED',
        metadataJson: { name: t.name, slug: t.slug, planId: t.planId },
        ipAddress: request.ip,
      });
      return t;
    });

    return reply.status(201).send(toTenantDTO(created));
  });

  /** Dados do tenant atual (header x-tenant-id). */
  app.get('/tenant', async (request): Promise<TenantDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'tenant:read');
    const [t] = await ctx.db.select().from(tenant).where(eq(tenant.id, tenantId));
    if (!t) throw notFound();
    return toTenantDTO(t);
  });

  /** Configurações completas do estabelecimento + plano e limites efetivos. */
  app.get('/tenant/settings', async (request): Promise<TenantSettingsDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'tenant:read');
    const [t] = await ctx.db.select().from(tenant).where(eq(tenant.id, tenantId)).limit(1);
    if (!t) throw notFound('Estabelecimento não encontrado');

    const [p] = t.planId
      ? await ctx.db.select().from(plan).where(eq(plan.id, t.planId)).limit(1)
      : [undefined];

    const limits = getEffectiveTenantLimits(t, p);

    return {
      tenant: toTenantDTO(t),
      planName: p?.name ?? null,
      planPriceCents: p?.priceCents ?? null,
      hasKioskExitPin: Boolean(t.kioskExitPinHash),
      limits,
    };
  });

  app.patch('/tenant', async (request): Promise<TenantDTO> => {
    const { tenantId, userId } = await requireTenant(ctx, request, 'tenant:update');
    const input = updateTenantSchema.parse(request.body);
    const [t] = await ctx.db
      .update(tenant)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.document !== undefined ? { document: input.document } : {}),
        ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
      })
      .where(eq(tenant.id, tenantId))
      .returning();
    if (!t) throw notFound();

    await AuditService.recordAuditLog(ctx.db, {
      actorUserId: userId,
      actorScope: 'TENANT',
      targetTenantId: tenantId,
      action: 'TENANT_UPDATED',
      metadataJson: { name: t.name, slug: t.slug },
      ipAddress: request.ip,
    });
    return toTenantDTO(t);
  });

  /** Configura/atualiza o PIN do Gerente exigido para sair das telas Totem/KDS (Modo Kiosk). */
  app.patch('/tenant/kiosk-pin', async (request) => {
    const { tenantId, userId } = await requireTenant(ctx, request, 'kiosk-pin:manage');
    const input = updateKioskExitPinSchema.parse(request.body);
    const pinHash = await hashPassword(input.pin);

    const [updated] = await ctx.db
      .update(tenant)
      .set({ kioskExitPinHash: pinHash })
      .where(eq(tenant.id, tenantId))
      .returning({ id: tenant.id });
    if (!updated) throw notFound('Estabelecimento não encontrado');

    await AuditService.recordAuditLog(ctx.db, {
      actorUserId: userId,
      actorScope: 'TENANT',
      targetTenantId: tenantId,
      action: 'KIOSK_EXIT_PIN_UPDATED',
      metadataJson: {},
      ipAddress: request.ip,
    });

    return { ok: true };
  });

  // --- Base Plataforma TRONO -------------------------------------------------
  app.get('/api/platform/me', async (request) => {
    return requirePlatformRole(ctx, request, [
      'TRONO_OWNER',
      'TRONO_ADMIN',
      'TRONO_SUPPORT',
      'TRONO_CONTENT',
    ]);
  });

  app.patch('/api/platform/tenants/:id/status', async (request): Promise<TenantDTO> => {
    const platform = await requirePlatformRole(ctx, request, ['TRONO_OWNER', 'TRONO_ADMIN']);
    const { id } = paramsSchema.parse(request.params);
    const input = updateTenantStatusSchema.parse(request.body);
    const reason = input.status === 'ACTIVE' ? null : (input.statusReason ?? null);

    const { updated, terminalIdsToDrop } = await ctx.db.transaction(async (tx) => {
      const [t] = await tx
        .update(tenant)
        .set({ status: input.status, statusReason: reason })
        .where(eq(tenant.id, id))
        .returning();
      if (!t) throw notFound('Estabelecimento não encontrado');

      const tenantTerminals =
        input.status !== 'ACTIVE'
          ? await tx.select({ id: terminal.id }).from(terminal).where(eq(terminal.tenantId, id))
          : [];

      const action =
        input.status === 'BLOCKED'
          ? 'TENANT_BLOCKED'
          : input.status === 'SUSPENDED'
            ? 'TENANT_SUSPENDED'
            : 'TENANT_REACTIVATED';

      await AuditService.recordAuditLog(tx, {
        actorUserId: platform.userId,
        actorScope: 'PLATFORM',
        targetTenantId: t.id,
        action,
        metadataJson: { status: input.status, statusReason: reason },
        ipAddress: request.ip,
      });
      return { updated: t, terminalIdsToDrop: tenantTerminals.map((term) => term.id) };
    });

    if (input.status !== 'ACTIVE' && terminalIdsToDrop.length > 0) {
      await ctx.redis.del(...terminalIdsToDrop.map(terminalDeviceRedisKey));
    }

    emitTenantStatusChanged(ctx.io, updated.id, updated.status, updated.statusReason);
    return toTenantDTO(updated);
  });
}
