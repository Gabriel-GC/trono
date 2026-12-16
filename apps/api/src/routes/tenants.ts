import { randomUUID } from 'node:crypto';
import { account, and, asc, eq, membership, tenant, user } from '@trono/database';
import {
  createTenantSchema,
  forceChangePasswordSchema,
  hasPlatformRole,
  idSchema,
  updateKioskExitPinSchema,
  updateTenantSchema,
  updateTenantStatusSchema,
  type MeDTO,
  type MyTenantDTO,
  type TenantDTO,
} from '@trono/shared';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest, forbidden, notFound } from '../errors.js';
import { requireActiveUser, requirePlatformRole, requireTenant } from '../guards.js';
import { toTenantDTO } from '../mappers.js';
import { emitTenantStatusChanged } from '../realtime.js';
import { AuditService } from '../services/audit.js';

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

  /** Troca de senha do usuário autenticado (obrigatória quando `mustChangePassword === true`). */
  app.post('/me/change-password', async (request) => {
    const dbUser = await requireActiveUser(ctx, request, 'client');
    const input = forceChangePasswordSchema.parse(request.body);

    if (input.currentPassword === input.newPassword) {
      throw badRequest('A nova senha deve ser diferente da senha atual');
    }

    const [cred] = await ctx.db
      .select({ id: account.id, password: account.password })
      .from(account)
      .where(and(eq(account.userId, dbUser.id), eq(account.providerId, 'credential')))
      .limit(1);

    if (!cred?.password) {
      throw badRequest('Conta sem senha local cadastrada');
    }

    const valid = await verifyPassword({ hash: cred.password, password: input.currentPassword });
    if (!valid) {
      throw badRequest('Senha atual incorreta');
    }

    const nextHash = await hashPassword(input.newPassword);

    await ctx.db.transaction(async (tx) => {
      const updated = await tx
        .update(account)
        .set({ password: nextHash })
        .where(eq(account.id, cred.id))
        .returning({ id: account.id });

      if (updated.length === 0) {
        await tx.insert(account).values({
          id: randomUUID(),
          accountId: dbUser.id,
          providerId: 'credential',
          userId: dbUser.id,
          password: nextHash,
        });
      }

      await tx.update(user).set({ mustChangePassword: false }).where(eq(user.id, dbUser.id));

      await AuditService.recordAuditLog(tx, {
        actorUserId: dbUser.id,
        actorScope: dbUser.scope === 'PLATFORM' ? 'PLATFORM' : 'TENANT',
        action: 'USER_PASSWORD_CHANGED',
        metadataJson: { email: dbUser.email, wasForced: dbUser.mustChangePassword },
        ipAddress: request.ip,
      });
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
    const platform = await requirePlatformRole(ctx, request, [
      'TRONO_OWNER',
      'TRONO_ADMIN',
      'TRONO_SUPPORT',
      'TRONO_CONTENT',
    ]);
    return platform;
  });

  app.patch('/api/platform/tenants/:id/status', async (request): Promise<TenantDTO> => {
    const platform = await requirePlatformRole(ctx, request, ['TRONO_OWNER', 'TRONO_ADMIN']);
    const { id } = paramsSchema.parse(request.params);
    const input = updateTenantStatusSchema.parse(request.body);
    const reason = input.status === 'ACTIVE' ? null : (input.statusReason ?? null);

    const updated = await ctx.db.transaction(async (tx) => {
      const [t] = await tx
        .update(tenant)
        .set({ status: input.status, statusReason: reason })
        .where(eq(tenant.id, id))
        .returning();
      if (!t) throw notFound('Estabelecimento não encontrado');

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
      return t;
    });

    emitTenantStatusChanged(ctx.io, updated.id, updated.status, updated.statusReason);
    return toTenantDTO(updated);
  });
}