import { randomBytes, randomUUID } from 'node:crypto';
import {
  account,
  and,
  asc,
  count,
  eq,
  membership,
  ne,
  plan,
  session,
  tenant,
  user,
  type Transaction,
} from '@trono/database';
import {
  addMemberSchema,
  canManageTenantRole,
  createTeamMemberSchema,
  getEffectiveTenantLimits,
  idSchema,
  updateTeamMemberSchema,
  type CreateTeamMemberResponseDTO,
  type MemberDTO,
  type ResetTeamMemberPasswordResponseDTO,
  type TeamMemberDTO,
  type TeamSummaryDTO,
} from '@trono/shared';
import { hashPassword } from 'better-auth/crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest, conflict, forbidden, notFound } from '../errors.js';
import { requireTenant } from '../guards.js';
import { AuditService } from '../services/audit.js';
import { PlanLimitsService } from '../services/plan-limits.js';

const paramsSchema = z.object({ id: idSchema });

function generateTemporaryPassword(): string {
  const token = randomBytes(6).toString('base64url').replace(/[^a-zA-Z0-9]/g, '');
  return `Loja@${token.slice(0, 6)}9`;
}

const toTeamMemberDTO = (r: {
  id: string;
  userId: string;
  role: TeamMemberDTO['role'];
  createdAt: Date;
  name: string;
  email: string;
  isActive: boolean;
  mustChangePassword: boolean;
}): TeamMemberDTO => ({
  id: r.id,
  userId: r.userId,
  role: r.role,
  name: r.name,
  email: r.email,
  isActive: r.isActive,
  mustChangePassword: r.mustChangePassword,
  createdAt: r.createdAt.toISOString(),
});

async function loadTeamMember(
  db: AppContext['db'] | Transaction,
  tenantId: string,
  membershipId: string,
): Promise<TeamMemberDTO | null> {
  const [row] = await db
    .select({
      id: membership.id,
      userId: membership.userId,
      role: membership.role,
      createdAt: membership.createdAt,
      name: user.name,
      email: user.email,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
    })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(and(eq(membership.id, membershipId), eq(membership.tenantId, tenantId)))
    .limit(1);
  return row ? toTeamMemberDTO(row) : null;
}

/** Garante que o tenant continua com ao menos 1 CLIENT_OWNER ativo. */
async function assertKeepsActiveOwner(tx: Transaction, tenantId: string, excludingMembershipId: string) {
  await tx.select({ id: tenant.id }).from(tenant).where(eq(tenant.id, tenantId)).for('update');
  const [owners] = await tx
    .select({ value: count() })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(
      and(
        eq(membership.tenantId, tenantId),
        eq(membership.role, 'CLIENT_OWNER'),
        eq(user.isActive, true),
        ne(membership.id, excludingMembershipId),
      ),
    );
  if ((owners?.value ?? 0) < 1) {
    throw conflict('O estabelecimento precisa manter ao menos um proprietário (CLIENT_OWNER) ativo');
  }
}

export function registerMemberRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/members', async (request): Promise<MemberDTO[]> => {
    const { tenantId } = await requireTenant(ctx, request, 'members:read');
    const rows = await ctx.db
      .select({
        id: membership.id,
        userId: membership.userId,
        role: membership.role,
        createdAt: membership.createdAt,
        name: user.name,
        email: user.email,
        isActive: user.isActive,
        mustChangePassword: user.mustChangePassword,
      })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .where(eq(membership.tenantId, tenantId))
      .orderBy(asc(user.name));
    return rows.map(toTeamMemberDTO);
  });

  /** Lista completa da equipe + medidor de uso vs limite do plano (`maxDashboardUsers`). */
  app.get('/members/summary', async (request): Promise<TeamSummaryDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'members:read');

    const [[tenantRow], rows] = await Promise.all([
      ctx.db
        .select({
          planId: tenant.planId,
          customMaxConsumerScreens: tenant.customMaxConsumerScreens,
          customMaxKdsScreens: tenant.customMaxKdsScreens,
        })
        .from(tenant)
        .where(eq(tenant.id, tenantId))
        .limit(1),
      ctx.db
        .select({
          id: membership.id,
          userId: membership.userId,
          role: membership.role,
          createdAt: membership.createdAt,
          name: user.name,
          email: user.email,
          isActive: user.isActive,
          mustChangePassword: user.mustChangePassword,
        })
        .from(membership)
        .innerJoin(user, eq(user.id, membership.userId))
        .where(eq(membership.tenantId, tenantId))
        .orderBy(asc(user.name)),
    ]);

    if (!tenantRow) throw notFound('Estabelecimento não encontrado');

    const [planRow] = tenantRow.planId
      ? await ctx.db.select().from(plan).where(eq(plan.id, tenantRow.planId)).limit(1)
      : [undefined];

    const limits = getEffectiveTenantLimits(tenantRow, planRow);
    const members = rows.map(toTeamMemberDTO);
    const usedDashboardUsers = members.filter((m) => m.isActive).length;

    return {
      members,
      limits: {
        planName: planRow?.name ?? null,
        usedDashboardUsers,
        maxDashboardUsers: limits.maxDashboardUsers,
        exceeded: usedDashboardUsers > limits.maxDashboardUsers,
      },
    };
  });

  /** Cria novo funcionário diretamente na loja respeitando `maxDashboardUsers` e hierarquia. */
  app.post('/members/create', async (request, reply): Promise<CreateTeamMemberResponseDTO> => {
    const { tenantId, userId: actorUserId, role: actorRole } = await requireTenant(ctx, request, 'members:manage');
    const input = createTeamMemberSchema.parse(request.body);

    if (!canManageTenantRole(actorRole, input.role)) {
      throw forbidden('Seu papel permite criar apenas funcionários de Operação (CLIENT_STAFF)');
    }

    const temporaryPassword = input.password ?? generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);

    const createdMember = await ctx.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, input.email))
        .limit(1);
      if (existing) {
        throw conflict('Já existe um usuário cadastrado com este e-mail');
      }

      await PlanLimitsService.assertCanAddDashboardUser(tx, tenantId);

      const newUserId = randomUUID();
      await tx.insert(user).values({
        id: newUserId,
        name: input.name,
        email: input.email,
        emailVerified: true,
        scope: 'TENANT',
        platformRole: null,
        mustChangePassword: true,
        isActive: true,
      });

      await tx.insert(account).values({
        id: randomUUID(),
        accountId: newUserId,
        providerId: 'credential',
        userId: newUserId,
        password: passwordHash,
      });

      const [m] = await tx
        .insert(membership)
        .values({ tenantId, userId: newUserId, role: input.role })
        .returning({ id: membership.id });
      if (!m) throw new Error('Falha ao vincular funcionário');

      await AuditService.recordAuditLog(tx, {
        actorUserId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'MEMBER_CREATED',
        metadataJson: { memberUserId: newUserId, email: input.email, role: input.role },
        ipAddress: request.ip,
      });

      const loaded = await loadTeamMember(tx, tenantId, m.id);
      if (!loaded) throw new Error('Falha ao carregar funcionário criado');
      return loaded;
    });

    return reply.status(201).send({
      member: createdMember,
      temporaryPassword,
    });
  });

  /** Vincula um usuário TENANT já cadastrado ao estabelecimento, respeitando `maxDashboardUsers`. */
  app.post('/members', async (request, reply) => {
    const { tenantId, userId: actorUserId, role: actorRole } = await requireTenant(ctx, request, 'members:manage');
    const input = addMemberSchema.parse(request.body);

    if (!canManageTenantRole(actorRole, input.role)) {
      throw forbidden('Seu papel não permite atribuir este nível de acesso');
    }

    const dto = await ctx.db.transaction(async (tx) => {
      const [u] = await tx
        .select({ id: user.id, scope: user.scope, isActive: user.isActive })
        .from(user)
        .where(eq(user.email, input.email));
      if (!u) throw notFound('Nenhum usuário cadastrado com este e-mail.');
      if (u.scope !== 'TENANT') throw badRequest('Contas internas da plataforma TRONO não podem ser membros de lojas.');

      const [existing] = await tx
        .select({ id: membership.id })
        .from(membership)
        .where(and(eq(membership.tenantId, tenantId), eq(membership.userId, u.id)))
        .limit(1);
      if (existing) throw conflict('Este usuário já é membro do estabelecimento');

      if (u.isActive) {
        await PlanLimitsService.assertCanAddDashboardUser(tx, tenantId);
      }

      const [m] = await tx
        .insert(membership)
        .values({ tenantId, userId: u.id, role: input.role })
        .returning({ id: membership.id });
      if (!m) throw new Error('Falha ao adicionar membro');

      await AuditService.recordAuditLog(tx, {
        actorUserId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'MEMBER_ADDED',
        metadataJson: { memberUserId: u.id, email: input.email, role: input.role },
        ipAddress: request.ip,
      });

      return loadTeamMember(tx, tenantId, m.id);
    });

    return reply.status(201).send(dto);
  });

  app.patch('/members/:id', async (request): Promise<TeamMemberDTO> => {
    const { tenantId, userId: actorUserId, role: actorRole } = await requireTenant(ctx, request, 'members:manage');
    const { id } = paramsSchema.parse(request.params);
    const input = updateTeamMemberSchema.parse(request.body);

    return ctx.db.transaction(async (tx) => {
      const current = await loadTeamMember(tx, tenantId, id);
      if (!current) throw notFound('Membro não encontrado');

      if (!canManageTenantRole(actorRole, current.role)) {
        throw forbidden('Seu papel não permite editar este membro');
      }
      if (input.role && !canManageTenantRole(actorRole, input.role)) {
        throw forbidden('Seu papel não permite atribuir este nível de acesso');
      }
      if (current.userId === actorUserId && input.isActive === false) {
        throw conflict('Você não pode desativar a própria conta');
      }

      const willLoseOwner =
        current.role === 'CLIENT_OWNER' &&
        (input.isActive === false || (input.role !== undefined && input.role !== 'CLIENT_OWNER'));
      if (willLoseOwner) {
        await assertKeepsActiveOwner(tx, tenantId, id);
      }

      if (!current.isActive && input.isActive === true) {
        await PlanLimitsService.assertCanAddDashboardUser(tx, tenantId);
      }

      if (input.role !== undefined && input.role !== current.role) {
        await tx
          .update(membership)
          .set({ role: input.role })
          .where(and(eq(membership.id, id), eq(membership.tenantId, tenantId)));
      }

      const userPatch: Partial<typeof user.$inferInsert> = {};
      if (input.name !== undefined) userPatch.name = input.name;
      if (input.isActive !== undefined) userPatch.isActive = input.isActive;

      if (Object.keys(userPatch).length > 0) {
        await tx.update(user).set(userPatch).where(eq(user.id, current.userId));
      }

      if (input.isActive === false) {
        await tx.delete(session).where(eq(session.userId, current.userId));
      }

      await AuditService.recordAuditLog(tx, {
        actorUserId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'MEMBER_UPDATED',
        metadataJson: { membershipId: id, targetUserId: current.userId, changes: input },
        ipAddress: request.ip,
      });

      const dto = await loadTeamMember(tx, tenantId, id);
      if (!dto) throw notFound('Membro não encontrado');
      return dto;
    });
  });

  app.post('/members/:id/reset-password', async (request): Promise<ResetTeamMemberPasswordResponseDTO> => {
    const { tenantId, userId: actorUserId, role: actorRole } = await requireTenant(ctx, request, 'members:manage');
    const { id } = paramsSchema.parse(request.params);
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);

    return ctx.db.transaction(async (tx) => {
      const current = await loadTeamMember(tx, tenantId, id);
      if (!current) throw notFound('Membro não encontrado');

      if (!canManageTenantRole(actorRole, current.role)) {
        throw forbidden('Seu papel não permite resetar a senha deste membro');
      }

      const updated = await tx
        .update(account)
        .set({ password: passwordHash })
        .where(and(eq(account.userId, current.userId), eq(account.providerId, 'credential')))
        .returning({ id: account.id });

      if (updated.length === 0) {
        await tx.insert(account).values({
          id: randomUUID(),
          accountId: current.userId,
          providerId: 'credential',
          userId: current.userId,
          password: passwordHash,
        });
      }

      await tx.update(user).set({ mustChangePassword: true }).where(eq(user.id, current.userId));
      await tx.delete(session).where(eq(session.userId, current.userId));

      await AuditService.recordAuditLog(tx, {
        actorUserId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'MEMBER_PASSWORD_RESET',
        metadataJson: { membershipId: id, targetUserId: current.userId, email: current.email },
        ipAddress: request.ip,
      });

      return {
        userId: current.userId,
        email: current.email,
        temporaryPassword,
      };
    });
  });

  app.delete('/members/:id', async (request, reply) => {
    const { tenantId, userId: actorUserId, role: actorRole } = await requireTenant(ctx, request, 'members:manage');
    const { id } = paramsSchema.parse(request.params);

    await ctx.db.transaction(async (tx) => {
      const current = await loadTeamMember(tx, tenantId, id);
      if (!current) throw notFound('Membro não encontrado');
      if (!canManageTenantRole(actorRole, current.role)) {
        throw forbidden('Seu papel não permite remover este membro');
      }
      if (current.userId === actorUserId) {
        throw conflict('Você não pode remover a própria conta do estabelecimento');
      }
      if (current.role === 'CLIENT_OWNER') {
        await assertKeepsActiveOwner(tx, tenantId, id);
      }

      await tx.delete(membership).where(and(eq(membership.id, id), eq(membership.tenantId, tenantId)));
      await AuditService.recordAuditLog(tx, {
        actorUserId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'MEMBER_REMOVED',
        metadataJson: { membershipId: id, targetUserId: current.userId },
        ipAddress: request.ip,
      });
    });
    return reply.status(204).send();
  });
}