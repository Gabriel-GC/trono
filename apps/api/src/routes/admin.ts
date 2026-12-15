import { randomBytes, randomUUID } from 'node:crypto';
import {
  account,
  and,
  asc,
  auditLog,
  count,
  desc,
  eq,
  inArray,
  lead,
  membership,
  ne,
  or,
  plan,
  session,
  siteContent,
  sql,
  station,
  tenant,
  terminal,
  user,
  type Transaction,
} from '@trono/database';
import {
  PLATFORM_PERMISSIONS,
  PLATFORM_ROLES,
  SITE_SECTION_SCHEMAS,
  adminCreateClientSchema,
  adminCreatePlatformUserSchema,
  adminListAuditQuerySchema,
  adminListClientsQuerySchema,
  adminListLeadsQuerySchema,
  adminResetClientPasswordSchema,
  adminUpdateClientSchema,
  adminUpdatePlatformUserSchema,
  canManagePlatformRole,
  canPlatform,
  createPlanSchema,
  getEffectiveTenantLimits,
  idSchema,
  updateLeadStatusSchema,
  updatePlanSchema,
  updateTenantStatusSchema,
  type AdminAuditLogDTO,
  type AdminAuditLogListDTO,
  type AdminClientDetailDTO,
  type AdminClientSummaryDTO,
  type AdminCreateClientResponseDTO,
  type AdminCreatePlatformUserResponseDTO,
  type AdminLeadDTO,
  type AdminOverviewDTO,
  type AdminPlanDTO,
  type AdminPlatformUserDTO,
  type AdminResetPasswordResponseDTO,
  type AdminSiteContentItemDTO,
  type AdminUpdateClientResponseDTO,
  type PlatformRole,
  type SiteContentMap,
  type SiteSectionKey,
} from '@trono/shared';
import { hashPassword } from 'better-auth/crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest, conflict, forbidden, notFound } from '../errors.js';
import { requirePlatformRole } from '../guards.js';
import { toLeadDTO, toPlanDTO, toTerminalDTO } from '../mappers.js';
import { emitTenantStatusChanged, emitTerminalRevoked } from '../realtime.js';
import { AuditService } from '../services/audit.js';
import { terminalDeviceRedisKey } from '../terminal-token.js';

const SITE_SECTIONS: readonly SiteSectionKey[] = ['hero', 'about', 'features', 'contact', 'footer'];

const tenantIdParamSchema = z.object({ tenantId: idSchema });
const clientTerminalParamSchema = z.object({ tenantId: idSchema, terminalId: idSchema });
const userIdParamSchema = z.object({ userId: z.string().trim().min(1) });
const planIdParamSchema = z.object({ planId: idSchema });
const leadIdParamSchema = z.object({ leadId: idSchema });
const sectionKeyParamSchema = z.object({
  sectionKey: z.enum(['hero', 'about', 'features', 'contact', 'footer']),
});

function generateTemporaryPassword(): string {
  const token = randomBytes(6).toString('base64url').replace(/[^a-zA-Z0-9]/g, '');
  return `Trono@${token.slice(0, 6)}9`;
}

async function createCredentialUser(
  tx: Transaction,
  input: {
    name: string;
    email: string;
    password: string;
    scope: 'PLATFORM' | 'TENANT';
    platformRole: PlatformRole | null;
    mustChangePassword: boolean;
  },
) {
  const [existing] = await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, input.email))
    .limit(1);
  if (existing) {
    throw conflict('Já existe um usuário cadastrado com este e-mail');
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);

  const [createdUser] = await tx
    .insert(user)
    .values({
      id: userId,
      name: input.name,
      email: input.email,
      emailVerified: true,
      scope: input.scope,
      platformRole: input.platformRole,
      mustChangePassword: input.mustChangePassword,
      isActive: true,
    })
    .returning();

  if (!createdUser) throw new Error('Falha ao criar usuário');

  await tx.insert(account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: 'credential',
    userId,
    password: passwordHash,
  });

  return createdUser;
}

async function resetCredentialPassword(tx: Transaction, targetUserId: string, newPassword: string) {
  const passwordHash = await hashPassword(newPassword);

  const updatedAccounts = await tx
    .update(account)
    .set({ password: passwordHash })
    .where(and(eq(account.userId, targetUserId), eq(account.providerId, 'credential')))
    .returning({ id: account.id });

  if (updatedAccounts.length === 0) {
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: targetUserId,
      providerId: 'credential',
      userId: targetUserId,
      password: passwordHash,
    });
  }

  await tx.update(user).set({ mustChangePassword: true }).where(eq(user.id, targetUserId));
  await tx.delete(session).where(eq(session.userId, targetUserId));
}

async function assertKeepsPlatformOwner(tx: Transaction, targetUserId: string) {
  const [owners] = await tx
    .select({ value: count() })
    .from(user)
    .where(
      and(
        eq(user.scope, 'PLATFORM'),
        eq(user.platformRole, 'TRONO_OWNER'),
        eq(user.isActive, true),
        ne(user.id, targetUserId),
      ),
    );
  if ((owners?.value ?? 0) < 1) {
    throw conflict('A plataforma precisa manter ao menos um TRONO_OWNER ativo');
  }
}

async function buildClientSummaries(
  db: AppContext['db'] | Transaction,
  tenantRows: (typeof tenant.$inferSelect)[],
): Promise<AdminClientSummaryDTO[]> {
  if (tenantRows.length === 0) return [];

  const tenantIds = tenantRows.map((t) => t.id);
  const planIds = [...new Set(tenantRows.map((t) => t.planId).filter((id): id is string => Boolean(id)))];

  const [planRows, memberRows, terminalRows] = await Promise.all([
    planIds.length > 0 ? db.select().from(plan).where(inArray(plan.id, planIds)) : Promise.resolve([]),
    db
      .select({
        tenantId: membership.tenantId,
        role: membership.role,
        userName: user.name,
        userEmail: user.email,
        userIsActive: user.isActive,
      })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .where(inArray(membership.tenantId, tenantIds)),
    db
      .select({
        tenantId: terminal.tenantId,
        type: terminal.type,
        isActive: terminal.isActive,
      })
      .from(terminal)
      .where(inArray(terminal.tenantId, tenantIds)),
  ]);

  const planById = new Map(planRows.map((p) => [p.id, p]));

  return tenantRows.map((t) => {
    const p = t.planId ? planById.get(t.planId) : undefined;
    const limits = getEffectiveTenantLimits(t, p);

    const tMembers = memberRows.filter((m) => m.tenantId === t.id);
    const owner = tMembers.find((m) => m.role === 'CLIENT_OWNER') ?? tMembers[0];
    const activeDashboardUsers = tMembers.filter((m) => m.userIsActive).length;

    const tTerminals = terminalRows.filter((term) => term.tenantId === t.id && term.isActive);
    const activeConsumerScreens = tTerminals.filter((term) => term.type === 'CONSUMER').length;
    const activeKdsScreens = tTerminals.filter((term) => term.type === 'KDS').length;

    return {
      id: t.id,
      name: t.name,
      slug: t.slug,
      status: t.status,
      statusReason: t.statusReason,
      document: t.document,
      contactPhone: t.contactPhone,
      planId: t.planId,
      planName: p?.name ?? null,
      planPriceCents: p?.priceCents ?? null,
      ownerName: owner?.userName ?? null,
      ownerEmail: owner?.userEmail ?? null,
      customMaxConsumerScreens: t.customMaxConsumerScreens,
      customMaxKdsScreens: t.customMaxKdsScreens,
      usage: {
        dashboardUsers: activeDashboardUsers,
        maxDashboardUsers: limits.maxDashboardUsers,
        consumerScreens: activeConsumerScreens,
        maxConsumerScreens: limits.maxConsumerScreens,
        kdsScreens: activeKdsScreens,
        maxKdsScreens: limits.maxKdsScreens,
      },
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  });
}

async function enrichAuditLogs(
  db: AppContext['db'],
  rows: (typeof auditLog.$inferSelect)[],
): Promise<AdminAuditLogDTO[]> {
  if (rows.length === 0) return [];

  const actorIds = [...new Set(rows.map((r) => r.actorUserId).filter((id): id is string => Boolean(id)))];
  const tenantIds = [...new Set(rows.map((r) => r.targetTenantId).filter((id): id is string => Boolean(id)))];

  const [actors, targetTenants] = await Promise.all([
    actorIds.length > 0
      ? db
          .select({ id: user.id, name: user.name, email: user.email, platformRole: user.platformRole })
          .from(user)
          .where(inArray(user.id, actorIds))
      : Promise.resolve([]),
    tenantIds.length > 0
      ? db.select({ id: tenant.id, name: tenant.name }).from(tenant).where(inArray(tenant.id, tenantIds))
      : Promise.resolve([]),
  ]);

  const actorById = new Map(actors.map((a) => [a.id, a]));
  const tenantById = new Map(targetTenants.map((t) => [t.id, t]));

  return rows.map((r) => {
    const actor = r.actorUserId ? actorById.get(r.actorUserId) : undefined;
    const target = r.targetTenantId ? tenantById.get(r.targetTenantId) : undefined;
    return {
      id: r.id,
      actorUserId: r.actorUserId,
      actorScope: r.actorScope,
      targetTenantId: r.targetTenantId,
      action: r.action,
      metadataJson: r.metadataJson,
      ipAddress: r.ipAddress,
      createdAt: r.createdAt.toISOString(),
      actorName: actor?.name ?? null,
      actorEmail: actor?.email ?? null,
      actorPlatformRole: actor?.platformRole ?? null,
      targetTenantName: target?.name ?? null,
    };
  });
}

async function enrichLeads(db: AppContext['db'], rows: (typeof lead.$inferSelect)[]): Promise<AdminLeadDTO[]> {
  if (rows.length === 0) return [];

  const planIds = [...new Set(rows.map((l) => l.interestedPlanId).filter((id): id is string => Boolean(id)))];
  const planRows =
    planIds.length > 0
      ? await db.select({ id: plan.id, name: plan.name }).from(plan).where(inArray(plan.id, planIds))
      : [];
  const planById = new Map(planRows.map((p) => [p.id, p.name]));

  return rows.map((l) => ({
    ...toLeadDTO(l),
    interestedPlanName: l.interestedPlanId ? (planById.get(l.interestedPlanId) ?? null) : null,
  }));
}

export function registerAdminRoutes(app: FastifyInstance, ctx: AppContext) {
  // ===========================================================================
  // 1. VISÃO GERAL MASTER
  // ===========================================================================
  app.get('/api/admin/overview', async (request): Promise<AdminOverviewDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_ROLES);
    const canSeeTenants = canPlatform(actor.platformRole, 'platform:tenants:read');
    const canSeeLeads = canPlatform(actor.platformRole, 'platform:leads:read');
    const canSeeAudit = canPlatform(actor.platformRole, 'platform:audit:read');

    const [tenantPlanRows, activeTerminals, newLeadsCountRow, recentLeadRows, recentAuditRows] = await Promise.all([
      canSeeTenants
        ? ctx.db
            .select({
              status: tenant.status,
              priceCents: plan.priceCents,
              billingCycle: plan.billingCycle,
            })
            .from(tenant)
            .leftJoin(plan, eq(plan.id, tenant.planId))
        : Promise.resolve([]),
      canSeeTenants
        ? ctx.db
            .select({ type: terminal.type })
            .from(terminal)
            .innerJoin(tenant, eq(tenant.id, terminal.tenantId))
            .where(and(eq(terminal.isActive, true), eq(tenant.status, 'ACTIVE')))
        : Promise.resolve([]),
      canSeeLeads
        ? ctx.db.select({ value: count() }).from(lead).where(eq(lead.status, 'NEW'))
        : Promise.resolve([{ value: 0 }]),
      canSeeLeads
        ? ctx.db.select().from(lead).orderBy(desc(lead.createdAt)).limit(5)
        : Promise.resolve([]),
      canSeeAudit
        ? ctx.db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(8)
        : Promise.resolve([]),
    ]);

    let activeTenants = 0;
    let blockedOrSuspendedTenants = 0;
    let estimatedMrrCents = 0;

    for (const row of tenantPlanRows) {
      if (row.status === 'ACTIVE') {
        activeTenants += 1;
        if (row.priceCents != null) {
          estimatedMrrCents += row.billingCycle === 'YEARLY' ? Math.round(row.priceCents / 12) : row.priceCents;
        }
      } else {
        blockedOrSuspendedTenants += 1;
      }
    }

    const activeConsumerScreens = activeTerminals.filter((t) => t.type === 'CONSUMER').length;
    const activeKdsScreens = activeTerminals.filter((t) => t.type === 'KDS').length;

    const [recentLeads, recentAuditLogs] = await Promise.all([
      enrichLeads(ctx.db, recentLeadRows),
      enrichAuditLogs(ctx.db, recentAuditRows),
    ]);

    return {
      counts: {
        activeTenants,
        blockedOrSuspendedTenants,
        activeConsumerScreens,
        activeKdsScreens,
        estimatedMrrCents,
        newLeadsCount: newLeadsCountRow[0]?.value ?? 0,
      },
      recentLeads,
      recentAuditLogs,
    };
  });

  // ===========================================================================
  // 2. GESTÃO DE CLIENTES-TRONO (`/api/admin/clients`)
  // ===========================================================================
  app.get('/api/admin/clients', async (request): Promise<AdminClientSummaryDTO[]> => {
    await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:tenants:read']);
    const query = adminListClientsQuerySchema.parse(request.query);

    const conditions = [];
    if (query.status) conditions.push(eq(tenant.status, query.status));
    if (query.planId) conditions.push(eq(tenant.planId, query.planId));
    if (query.q) {
      const pattern = `%${query.q}%`;
      conditions.push(
        or(
          sql`${tenant.name} ILIKE ${pattern}`,
          sql`${tenant.slug} ILIKE ${pattern}`,
          sql`COALESCE(${tenant.document}, '') ILIKE ${pattern}`,
        ),
      );
    }

    const rows = await ctx.db
      .select()
      .from(tenant)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(tenant.createdAt));

    return buildClientSummaries(ctx.db, rows);
  });

  app.get('/api/admin/clients/:tenantId', async (request): Promise<AdminClientDetailDTO> => {
    await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:tenants:read']);
    const { tenantId } = tenantIdParamSchema.parse(request.params);

    const [t] = await ctx.db.select().from(tenant).where(eq(tenant.id, tenantId)).limit(1);
    if (!t) throw notFound('Cliente-TRONO não encontrado');

    const [summaries, memberRows, terminalRows] = await Promise.all([
      buildClientSummaries(ctx.db, [t]),
      ctx.db
        .select({
          membershipId: membership.id,
          userId: user.id,
          name: user.name,
          email: user.email,
          role: membership.role,
          isActive: user.isActive,
          mustChangePassword: user.mustChangePassword,
          createdAt: membership.createdAt,
        })
        .from(membership)
        .innerJoin(user, eq(user.id, membership.userId))
        .where(eq(membership.tenantId, tenantId))
        .orderBy(asc(user.name)),
      ctx.db
        .select({
          terminal,
          stationName: station.name,
        })
        .from(terminal)
        .leftJoin(station, eq(station.id, terminal.stationId))
        .where(eq(terminal.tenantId, tenantId))
        .orderBy(asc(terminal.type), asc(terminal.name)),
    ]);

    const summary = summaries[0];
    if (!summary) throw notFound('Cliente-TRONO não encontrado');

    return {
      ...summary,
      users: memberRows.map((m) => ({
        ...m,
        createdAt: m.createdAt.toISOString(),
      })),
      terminals: terminalRows.map((row) => ({
        ...toTerminalDTO(row.terminal),
        stationName: row.stationName ?? null,
      })),
    };
  });

  app.post('/api/admin/clients', async (request, reply): Promise<AdminCreateClientResponseDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:tenants:manage']);
    const input = adminCreateClientSchema.parse(request.body);
    const temporaryPassword = input.ownerPassword ?? generateTemporaryPassword();
    const exitPinHash = await hashPassword(input.kioskExitPin ?? '1234');

    const result = await ctx.db.transaction(async (tx) => {
      const [selectedPlan] = await tx.select().from(plan).where(eq(plan.id, input.planId)).limit(1);
      if (!selectedPlan) throw badRequest('Plano informado não existe');

      const [existingSlug] = await tx
        .select({ id: tenant.id })
        .from(tenant)
        .where(eq(tenant.slug, input.slug))
        .limit(1);
      if (existingSlug) throw conflict('Já existe um estabelecimento com este slug');

      const [createdTenant] = await tx
        .insert(tenant)
        .values({
          name: input.name,
          slug: input.slug,
          planId: selectedPlan.id,
          status: 'ACTIVE',
          document: input.document ?? null,
          contactPhone: input.contactPhone ?? null,
          kioskExitPinHash: exitPinHash,
          customMaxConsumerScreens: input.customMaxConsumerScreens ?? null,
          customMaxKdsScreens: input.customMaxKdsScreens ?? null,
        })
        .returning();

      if (!createdTenant) throw new Error('Falha ao criar estabelecimento');

      const createdOwner = await createCredentialUser(tx, {
        name: input.ownerName,
        email: input.ownerEmail,
        password: temporaryPassword,
        scope: 'TENANT',
        platformRole: null,
        mustChangePassword: true,
      });

      await tx.insert(membership).values({
        tenantId: createdTenant.id,
        userId: createdOwner.id,
        role: 'CLIENT_OWNER',
      });

      if (input.createDefaultStation) {
        await tx.insert(station).values({
          tenantId: createdTenant.id,
          name: 'Cozinha Principal',
        });
      }

      if (input.leadId) {
        await tx.update(lead).set({ status: 'CONVERTED' }).where(eq(lead.id, input.leadId));
      }

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        targetTenantId: createdTenant.id,
        action: 'TENANT_CREATED',
        metadataJson: {
          tenantName: createdTenant.name,
          slug: createdTenant.slug,
          planId: selectedPlan.id,
          planName: selectedPlan.name,
          ownerEmail: createdOwner.email,
          convertedLeadId: input.leadId ?? null,
        },
        ipAddress: request.ip,
      });

      const [summary] = await buildClientSummaries(tx, [createdTenant]);
      if (!summary) throw new Error('Falha ao carregar resumo do cliente');

      return {
        client: summary,
        ownerCredentials: {
          userId: createdOwner.id,
          name: createdOwner.name,
          email: createdOwner.email,
          temporaryPassword,
          loginPath: '/login',
        },
      };
    });

    return reply.status(201).send(result);
  });

  app.patch('/api/admin/clients/:tenantId', async (request): Promise<AdminUpdateClientResponseDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:tenants:manage']);
    const { tenantId } = tenantIdParamSchema.parse(request.params);
    const input = adminUpdateClientSchema.parse(request.body);

    const exitPinHash = input.kioskExitPin ? await hashPassword(input.kioskExitPin) : undefined;

    return ctx.db.transaction(async (tx) => {
      const [current] = await tx.select().from(tenant).where(eq(tenant.id, tenantId)).limit(1);
      if (!current) throw notFound('Cliente-TRONO não encontrado');

      if (input.planId) {
        const [p] = await tx.select({ id: plan.id }).from(plan).where(eq(plan.id, input.planId)).limit(1);
        if (!p) throw badRequest('Plano informado não existe');
      }

      const patch: Partial<typeof tenant.$inferInsert> = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.slug !== undefined) patch.slug = input.slug;
      if (input.planId !== undefined) patch.planId = input.planId;
      if (input.document !== undefined) patch.document = input.document ?? null;
      if (input.contactPhone !== undefined) patch.contactPhone = input.contactPhone ?? null;
      if (input.customMaxConsumerScreens !== undefined) {
        patch.customMaxConsumerScreens = input.customMaxConsumerScreens ?? null;
      }
      if (input.customMaxKdsScreens !== undefined) {
        patch.customMaxKdsScreens = input.customMaxKdsScreens ?? null;
      }
      if (exitPinHash !== undefined) patch.kioskExitPinHash = exitPinHash;

      const [updated] =
        Object.keys(patch).length > 0
          ? await tx.update(tenant).set(patch).where(eq(tenant.id, tenantId)).returning()
          : [current];

      if (!updated) throw notFound('Cliente-TRONO não encontrado');

      const [summary] = await buildClientSummaries(tx, [updated]);
      if (!summary) throw new Error('Falha ao carregar resumo do cliente');

      const warnings: string[] = [];
      if (summary.usage.consumerScreens > summary.usage.maxConsumerScreens) {
        warnings.push(
          `Atenção: este cliente possui ${summary.usage.consumerScreens} telas Cliente-Final ativas, acima do novo limite de ${summary.usage.maxConsumerScreens}. Nenhuma tela foi apagada automaticamente, mas novas criações ficam bloqueadas.`,
        );
      }
      if (summary.usage.kdsScreens > summary.usage.maxKdsScreens) {
        warnings.push(
          `Atenção: este cliente possui ${summary.usage.kdsScreens} telas KDS ativas, acima do novo limite de ${summary.usage.maxKdsScreens}.`,
        );
      }
      if (summary.usage.dashboardUsers > summary.usage.maxDashboardUsers) {
        warnings.push(
          `Atenção: este cliente possui ${summary.usage.dashboardUsers} usuários ativos no painel, acima do novo limite de ${summary.usage.maxDashboardUsers}.`,
        );
      }

      const planChanged = input.planId !== undefined && input.planId !== current.planId;
      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        targetTenantId: tenantId,
        action: planChanged ? 'TENANT_PLAN_CHANGED' : 'TENANT_UPDATED',
        metadataJson: {
          previousPlanId: current.planId,
          newPlanId: updated.planId,
          updatedFields: Object.keys(patch),
          warnings,
        },
        ipAddress: request.ip,
      });

      return { client: summary, warnings };
    });
  });

  app.patch('/api/admin/clients/:tenantId/status', async (request): Promise<AdminClientSummaryDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:tenants:manage']);
    const { tenantId } = tenantIdParamSchema.parse(request.params);
    const input = updateTenantStatusSchema.parse(request.body);

    const reason = input.status === 'ACTIVE' ? null : (input.statusReason?.trim() || null);
    if (input.status !== 'ACTIVE' && !reason) {
      throw badRequest('Informe o motivo ao suspender ou bloquear um estabelecimento');
    }

    const { summary, terminalIdsToDrop } = await ctx.db.transaction(async (tx) => {
      const [current] = await tx.select().from(tenant).where(eq(tenant.id, tenantId)).limit(1);
      if (!current) throw notFound('Cliente-TRONO não encontrado');

      const [updated] = await tx
        .update(tenant)
        .set({ status: input.status, statusReason: reason })
        .where(eq(tenant.id, tenantId))
        .returning();
      if (!updated) throw notFound('Cliente-TRONO não encontrado');

      let terminalIds: string[] = [];

      if (input.status !== 'ACTIVE') {
        const tenantMembers = await tx
          .select({ userId: membership.userId })
          .from(membership)
          .where(eq(membership.tenantId, tenantId));

        if (tenantMembers.length > 0) {
          await tx
            .delete(session)
            .where(inArray(session.userId, tenantMembers.map((m) => m.userId)));
        }

        const tenantTerminals = await tx
          .select({ id: terminal.id })
          .from(terminal)
          .where(eq(terminal.tenantId, tenantId));
        terminalIds = tenantTerminals.map((term) => term.id);
      }

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        targetTenantId: tenantId,
        action: 'TENANT_STATUS_CHANGED',
        metadataJson: {
          previousStatus: current.status,
          newStatus: input.status,
          reason,
        },
        ipAddress: request.ip,
      });

      const [built] = await buildClientSummaries(tx, [updated]);
      if (!built) throw new Error('Falha ao carregar cliente atualizado');

      return { summary: built, terminalIdsToDrop: terminalIds };
    });

    if (input.status !== 'ACTIVE' && terminalIdsToDrop.length > 0) {
      await ctx.redis.del(...terminalIdsToDrop.map(terminalDeviceRedisKey));
    }

    emitTenantStatusChanged(ctx.io, tenantId, input.status, reason);

    return summary;
  });

  app.post('/api/admin/clients/:tenantId/reset-password', async (request): Promise<AdminResetPasswordResponseDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:tenants:support']);
    const { tenantId } = tenantIdParamSchema.parse(request.params);
    const input = adminResetClientPasswordSchema.parse(request.body ?? {});

    const temporaryPassword = generateTemporaryPassword();

    return ctx.db.transaction(async (tx) => {
      const [t] = await tx.select({ id: tenant.id }).from(tenant).where(eq(tenant.id, tenantId)).limit(1);
      if (!t) throw notFound('Cliente-TRONO não encontrado');

      const memberRows = await tx
        .select({
          userId: user.id,
          email: user.email,
          role: membership.role,
          scope: user.scope,
        })
        .from(membership)
        .innerJoin(user, eq(user.id, membership.userId))
        .where(eq(membership.tenantId, tenantId));

      const target = input.userId
        ? memberRows.find((m) => m.userId === input.userId)
        : (memberRows.find((m) => m.role === 'CLIENT_OWNER') ?? memberRows[0]);

      if (!target || target.scope !== 'TENANT') {
        throw notFound('Usuário do estabelecimento não encontrado para reset de senha');
      }

      await resetCredentialPassword(tx, target.userId, temporaryPassword);

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        targetTenantId: tenantId,
        action: 'CLIENT_PASSWORD_RESET',
        metadataJson: {
          targetUserId: target.userId,
          targetEmail: target.email,
        },
        ipAddress: request.ip,
      });

      return {
        userId: target.userId,
        email: target.email,
        temporaryPassword,
      };
    });
  });

  app.post('/api/admin/clients/:tenantId/terminals/:terminalId/revoke', async (request, reply) => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:tenants:support']);
    const { tenantId, terminalId } = clientTerminalParamSchema.parse(request.params);

    const [updated] = await ctx.db
      .update(terminal)
      .set({ activeDeviceId: null })
      .where(and(eq(terminal.id, terminalId), eq(terminal.tenantId, tenantId)))
      .returning();

    if (!updated) throw notFound('Terminal não encontrado para este cliente');

    await ctx.redis.del(terminalDeviceRedisKey(terminalId));
    emitTerminalRevoked(ctx.io, tenantId, terminalId, 'Dispositivo desvinculado pelo suporte TRONO');

    await AuditService.recordAuditLog(ctx.db, {
      actorUserId: actor.userId,
      actorScope: 'PLATFORM',
      targetTenantId: tenantId,
      action: 'TERMINAL_REVOKED_BY_SUPPORT',
      metadataJson: {
        terminalId,
        accessCode: updated.accessCode,
        terminalName: updated.name,
      },
      ipAddress: request.ip,
    });

    return reply.send(toTerminalDTO(updated));
  });

  // ===========================================================================
  // 3. EQUIPE INTERNA TRONO (`/api/admin/team`)
  // ===========================================================================
  app.get('/api/admin/team', async (request): Promise<AdminPlatformUserDTO[]> => {
    await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:users:read']);
    const rows = await ctx.db
      .select()
      .from(user)
      .where(eq(user.scope, 'PLATFORM'))
      .orderBy(asc(user.name));

    return rows
      .filter((u): u is typeof u & { platformRole: PlatformRole } => u.platformRole !== null)
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        platformRole: u.platformRole,
        isActive: u.isActive,
        mustChangePassword: u.mustChangePassword,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      }));
  });

  app.post('/api/admin/team', async (request, reply): Promise<AdminCreatePlatformUserResponseDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:users:manage']);
    const input = adminCreatePlatformUserSchema.parse(request.body);

    if (!canManagePlatformRole(actor.platformRole, input.platformRole)) {
      throw forbidden('Seu papel não permite criar usuários com este nível hierárquico');
    }

    const temporaryPassword = input.password ?? generateTemporaryPassword();

    const created = await ctx.db.transaction(async (tx) => {
      const u = await createCredentialUser(tx, {
        name: input.name,
        email: input.email,
        password: temporaryPassword,
        scope: 'PLATFORM',
        platformRole: input.platformRole,
        mustChangePassword: true,
      });

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        action: 'PLATFORM_USER_CREATED',
        metadataJson: {
          createdUserId: u.id,
          email: u.email,
          platformRole: input.platformRole,
        },
        ipAddress: request.ip,
      });

      return u;
    });

    return reply.status(201).send({
      user: {
        id: created.id,
        name: created.name,
        email: created.email,
        platformRole: input.platformRole,
        isActive: created.isActive,
        mustChangePassword: created.mustChangePassword,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
      temporaryPassword,
    });
  });

  app.patch('/api/admin/team/:userId', async (request): Promise<AdminPlatformUserDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:users:manage']);
    const { userId } = userIdParamSchema.parse(request.params);
    const input = adminUpdatePlatformUserSchema.parse(request.body);

    return ctx.db.transaction(async (tx) => {
      const [target] = await tx
        .select()
        .from(user)
        .where(and(eq(user.id, userId), eq(user.scope, 'PLATFORM')))
        .limit(1);

      if (!target || !target.platformRole) throw notFound('Usuário da equipe TRONO não encontrado');

      if (!canManagePlatformRole(actor.platformRole, target.platformRole)) {
        throw forbidden('Seu papel não permite alterar este usuário');
      }
      if (input.platformRole && !canManagePlatformRole(actor.platformRole, input.platformRole)) {
        throw forbidden('Seu papel não permite promover para este nível hierárquico');
      }
      if (target.id === actor.userId && input.isActive === false) {
        throw conflict('Você não pode desativar a própria conta');
      }

      const willLoseOwner =
        target.platformRole === 'TRONO_OWNER' &&
        (input.isActive === false || (input.platformRole !== undefined && input.platformRole !== 'TRONO_OWNER'));

      if (willLoseOwner) {
        await assertKeepsPlatformOwner(tx, target.id);
      }

      const patch: Partial<typeof user.$inferInsert> = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.platformRole !== undefined) patch.platformRole = input.platformRole;
      if (input.isActive !== undefined) patch.isActive = input.isActive;

      const [updated] =
        Object.keys(patch).length > 0
          ? await tx.update(user).set(patch).where(eq(user.id, userId)).returning()
          : [target];

      if (!updated || !updated.platformRole) throw notFound('Usuário não encontrado');

      if (input.isActive === false) {
        await tx.delete(session).where(eq(session.userId, userId));
      }

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        action: 'PLATFORM_USER_UPDATED',
        metadataJson: {
          targetUserId: userId,
          email: updated.email,
          changes: patch,
        },
        ipAddress: request.ip,
      });

      return {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        platformRole: updated.platformRole,
        isActive: updated.isActive,
        mustChangePassword: updated.mustChangePassword,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    });
  });

  app.post('/api/admin/team/:userId/reset-password', async (request): Promise<AdminResetPasswordResponseDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:users:manage']);
    const { userId } = userIdParamSchema.parse(request.params);
    const temporaryPassword = generateTemporaryPassword();

    return ctx.db.transaction(async (tx) => {
      const [target] = await tx
        .select()
        .from(user)
        .where(and(eq(user.id, userId), eq(user.scope, 'PLATFORM')))
        .limit(1);

      if (!target || !target.platformRole) throw notFound('Usuário da equipe TRONO não encontrado');

      if (!canManagePlatformRole(actor.platformRole, target.platformRole)) {
        throw forbidden('Seu papel não permite resetar a senha deste usuário');
      }

      await resetCredentialPassword(tx, target.id, temporaryPassword);

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        action: 'PLATFORM_USER_PASSWORD_RESET',
        metadataJson: {
          targetUserId: target.id,
          targetEmail: target.email,
        },
        ipAddress: request.ip,
      });

      return {
        userId: target.id,
        email: target.email,
        temporaryPassword,
      };
    });
  });

  // ===========================================================================
  // 4. PLANOS E PREÇOS (`/api/admin/plans`)
  // ===========================================================================
  app.get('/api/admin/plans', async (request): Promise<AdminPlanDTO[]> => {
    await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:plans:read']);
    const [planRows, tenantCounts] = await Promise.all([
      ctx.db.select().from(plan).orderBy(asc(plan.sortOrder), asc(plan.priceCents)),
      ctx.db
        .select({ planId: tenant.planId, total: count() })
        .from(tenant)
        .groupBy(tenant.planId),
    ]);

    const countByPlanId = new Map(
      tenantCounts
        .filter((row): row is { planId: string; total: number } => row.planId !== null)
        .map((row) => [row.planId, row.total]),
    );

    return planRows.map((p) => ({
      ...toPlanDTO(p),
      tenantsCount: countByPlanId.get(p.id) ?? 0,
    }));
  });

  app.post('/api/admin/plans', async (request, reply): Promise<AdminPlanDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:plans:manage']);
    const input = createPlanSchema.parse(request.body);

    const created = await ctx.db.transaction(async (tx) => {
      if (input.isFeatured) {
        await tx.update(plan).set({ isFeatured: false }).where(eq(plan.isFeatured, true));
      }

      const [p] = await tx
        .insert(plan)
        .values({
          name: input.name,
          slug: input.slug,
          description: input.description,
          priceCents: input.priceCents,
          billingCycle: input.billingCycle,
          maxDashboardUsers: input.maxDashboardUsers,
          maxConsumerScreens: input.maxConsumerScreens,
          maxKdsScreens: input.maxKdsScreens,
          featuresJson: input.featuresJson,
          isFeatured: input.isFeatured,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        })
        .returning();

      if (!p) throw new Error('Falha ao criar plano');

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        action: 'PLAN_CREATED',
        metadataJson: { planId: p.id, name: p.name, slug: p.slug, priceCents: p.priceCents },
        ipAddress: request.ip,
      });

      return p;
    });

    return reply.status(201).send({ ...toPlanDTO(created), tenantsCount: 0 });
  });

  app.patch('/api/admin/plans/:planId', async (request): Promise<AdminPlanDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:plans:manage']);
    const { planId } = planIdParamSchema.parse(request.params);
    const input = updatePlanSchema.parse(request.body);

    return ctx.db.transaction(async (tx) => {
      const [current] = await tx.select().from(plan).where(eq(plan.id, planId)).limit(1);
      if (!current) throw notFound('Plano não encontrado');

      if (input.isFeatured === true) {
        await tx.update(plan).set({ isFeatured: false }).where(and(eq(plan.isFeatured, true), ne(plan.id, planId)));
      }

      const patch: Partial<typeof plan.$inferInsert> = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.slug !== undefined) patch.slug = input.slug;
      if (input.description !== undefined) patch.description = input.description;
      if (input.priceCents !== undefined) patch.priceCents = input.priceCents;
      if (input.billingCycle !== undefined) patch.billingCycle = input.billingCycle;
      if (input.maxDashboardUsers !== undefined) patch.maxDashboardUsers = input.maxDashboardUsers;
      if (input.maxConsumerScreens !== undefined) patch.maxConsumerScreens = input.maxConsumerScreens;
      if (input.maxKdsScreens !== undefined) patch.maxKdsScreens = input.maxKdsScreens;
      if (input.featuresJson !== undefined) patch.featuresJson = input.featuresJson;
      if (input.isFeatured !== undefined) patch.isFeatured = input.isFeatured;
      if (input.isActive !== undefined) patch.isActive = input.isActive;
      if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

      const [updated] =
        Object.keys(patch).length > 0
          ? await tx.update(plan).set(patch).where(eq(plan.id, planId)).returning()
          : [current];

      if (!updated) throw notFound('Plano não encontrado');

      const [tenantsCountRow] = await tx
        .select({ value: count() })
        .from(tenant)
        .where(eq(tenant.planId, planId));

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        action: 'PLAN_UPDATED',
        metadataJson: {
          planId: updated.id,
          name: updated.name,
          updatedFields: Object.keys(patch),
          priceCents: updated.priceCents,
        },
        ipAddress: request.ip,
      });

      return { ...toPlanDTO(updated), tenantsCount: tenantsCountRow?.value ?? 0 };
    });
  });

  app.delete('/api/admin/plans/:planId', async (request, reply) => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:plans:manage']);
    const { planId } = planIdParamSchema.parse(request.params);

    await ctx.db.transaction(async (tx) => {
      const [current] = await tx.select().from(plan).where(eq(plan.id, planId)).limit(1);
      if (!current) throw notFound('Plano não encontrado');

      const [linked] = await tx.select({ value: count() }).from(tenant).where(eq(tenant.planId, planId));
      if ((linked?.value ?? 0) > 0) {
        throw conflict(
          'Existem estabelecimentos vinculados a este plano. Desative o plano em vez de excluí-lo.',
        );
      }

      await tx.delete(plan).where(eq(plan.id, planId));

      await AuditService.recordAuditLog(tx, {
        actorUserId: actor.userId,
        actorScope: 'PLATFORM',
        action: 'PLAN_DELETED',
        metadataJson: { planId: current.id, name: current.name, slug: current.slug },
        ipAddress: request.ip,
      });
    });

    return reply.status(204).send();
  });

  // ===========================================================================
  // 5. CMS DO SITE INSTITUCIONAL (`/api/admin/cms`)
  // ===========================================================================
  app.get('/api/admin/cms', async (request): Promise<AdminSiteContentItemDTO[]> => {
    await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:site:read']);

    const rows = await ctx.db
      .select({
        sectionKey: siteContent.sectionKey,
        contentJson: siteContent.contentJson,
        updatedByUserId: siteContent.updatedByUserId,
        updatedByName: user.name,
        updatedAt: siteContent.updatedAt,
      })
      .from(siteContent)
      .leftJoin(user, eq(user.id, siteContent.updatedByUserId));

    const byKey = new Map(rows.map((r) => [r.sectionKey, r]));

    const items: AdminSiteContentItemDTO[] = [];
    for (const key of SITE_SECTIONS) {
      const row = byKey.get(key);
      if (!row) continue;
      const parsed = SITE_SECTION_SCHEMAS[key].safeParse(row.contentJson);
      if (!parsed.success) continue;
      items.push({
        sectionKey: key,
        contentJson: parsed.data as SiteContentMap[typeof key],
        updatedByUserId: row.updatedByUserId,
        updatedByName: row.updatedByName ?? null,
        updatedAt: row.updatedAt.toISOString(),
      });
    }

    return items;
  });

  app.put('/api/admin/cms/:sectionKey', async (request): Promise<AdminSiteContentItemDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:site:manage']);
    const { sectionKey } = sectionKeyParamSchema.parse(request.params);

    const rawBody = request.body as Record<string, unknown> | null | undefined;
    const candidate = rawBody && 'contentJson' in rawBody ? rawBody.contentJson : rawBody;
    const validatedContent = SITE_SECTION_SCHEMAS[sectionKey].parse(candidate);

    const [saved] = await ctx.db
      .insert(siteContent)
      .values({
        sectionKey,
        contentJson: validatedContent as Record<string, unknown>,
        updatedByUserId: actor.userId,
      })
      .onConflictDoUpdate({
        target: siteContent.sectionKey,
        set: {
          contentJson: validatedContent as Record<string, unknown>,
          updatedByUserId: actor.userId,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!saved) throw new Error('Falha ao salvar conteúdo do site');

    const [actorRow] = await ctx.db
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, actor.userId))
      .limit(1);

    await AuditService.recordAuditLog(ctx.db, {
      actorUserId: actor.userId,
      actorScope: 'PLATFORM',
      action: 'SITE_CONTENT_UPDATED',
      metadataJson: { sectionKey },
      ipAddress: request.ip,
    });

    return {
      sectionKey,
      contentJson: validatedContent,
      updatedByUserId: saved.updatedByUserId,
      updatedByName: actorRow?.name ?? null,
      updatedAt: saved.updatedAt.toISOString(),
    };
  });

  // ===========================================================================
  // 6. LEADS DO SITE (`/api/admin/leads`)
  // ===========================================================================
  app.get('/api/admin/leads', async (request): Promise<AdminLeadDTO[]> => {
    await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:leads:read']);
    const query = adminListLeadsQuerySchema.parse(request.query);

    const conditions = [];
    if (query.status) conditions.push(eq(lead.status, query.status));
    if (query.q) {
      const pattern = `%${query.q}%`;
      conditions.push(
        or(
          sql`${lead.name} ILIKE ${pattern}`,
          sql`${lead.businessName} ILIKE ${pattern}`,
          sql`${lead.email} ILIKE ${pattern}`,
          sql`${lead.phone} ILIKE ${pattern}`,
        ),
      );
    }

    const rows = await ctx.db
      .select()
      .from(lead)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(lead.createdAt));

    return enrichLeads(ctx.db, rows);
  });

  app.patch('/api/admin/leads/:leadId/status', async (request): Promise<AdminLeadDTO> => {
    const actor = await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:leads:manage']);
    const { leadId } = leadIdParamSchema.parse(request.params);
    const input = updateLeadStatusSchema.parse(request.body);

    const [current] = await ctx.db.select().from(lead).where(eq(lead.id, leadId)).limit(1);
    if (!current) throw notFound('Lead não encontrado');

    const [updated] = await ctx.db
      .update(lead)
      .set({ status: input.status })
      .where(eq(lead.id, leadId))
      .returning();

    if (!updated) throw notFound('Lead não encontrado');

    await AuditService.recordAuditLog(ctx.db, {
      actorUserId: actor.userId,
      actorScope: 'PLATFORM',
      action: 'LEAD_STATUS_UPDATED',
      metadataJson: {
        leadId: updated.id,
        businessName: updated.businessName,
        previousStatus: current.status,
        newStatus: updated.status,
      },
      ipAddress: request.ip,
    });

    const [enriched] = await enrichLeads(ctx.db, [updated]);
    if (!enriched) throw new Error('Falha ao carregar lead');
    return enriched;
  });

  // ===========================================================================
  // 7. AUDITORIA (`/api/admin/audit`)
  // ===========================================================================
  app.get('/api/admin/audit', async (request): Promise<AdminAuditLogListDTO> => {
    await requirePlatformRole(ctx, request, PLATFORM_PERMISSIONS['platform:audit:read']);
    const query = adminListAuditQuerySchema.parse(request.query);

    const conditions = [];
    if (query.action) {
      conditions.push(sql`${auditLog.action} ILIKE ${`%${query.action}%`}`);
    }
    if (query.actorUserId) {
      conditions.push(eq(auditLog.actorUserId, query.actorUserId));
    }
    if (query.targetTenantId) {
      conditions.push(eq(auditLog.targetTenantId, query.targetTenantId));
    }
    if (query.from) {
      const fromDate = new Date(query.from);
      if (Number.isNaN(fromDate.getTime())) throw badRequest('Data inicial inválida');
      conditions.push(sql`${auditLog.createdAt} >= ${fromDate}`);
    }
    if (query.to) {
      const toDate = new Date(query.to);
      if (Number.isNaN(toDate.getTime())) throw badRequest('Data final inválida');
      if (/^\d{4}-\d{2}-\d{2}$/.test(query.to)) {
        toDate.setUTCHours(23, 59, 59, 999);
      }
      conditions.push(sql`${auditLog.createdAt} <= ${toDate}`);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.pageSize;

    const [totalRow, rows] = await Promise.all([
      ctx.db.select({ value: count() }).from(auditLog).where(whereClause),
      ctx.db
        .select()
        .from(auditLog)
        .where(whereClause)
        .orderBy(desc(auditLog.createdAt))
        .limit(query.pageSize)
        .offset(offset),
    ]);

    const items = await enrichAuditLogs(ctx.db, rows);

    return {
      items,
      total: totalRow[0]?.value ?? 0,
      page: query.page,
      pageSize: query.pageSize,
    };
  });
}