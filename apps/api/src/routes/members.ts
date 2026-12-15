import { and, asc, count, eq, membership, tenant, user, type Transaction } from '@trono/database';
import { addMemberSchema, idSchema, updateMemberSchema, type MemberDTO } from '@trono/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { requireTenant } from '../guards.js';
import { AuditService } from '../services/audit.js';
import { PlanLimitsService } from '../services/plan-limits.js';

const paramsSchema = z.object({ id: idSchema });

async function loadMember(db: AppContext['db'] | Transaction, tenantId: string, membershipId: string) {
  const [row] = await db
    .select({
      id: membership.id,
      userId: membership.userId,
      role: membership.role,
      createdAt: membership.createdAt,
      name: user.name,
      email: user.email,
    })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(and(eq(membership.id, membershipId), eq(membership.tenantId, tenantId)));
  return row ? toMemberDTO(row) : null;
}

const toMemberDTO = (r: {
  id: string;
  userId: string;
  role: MemberDTO['role'];
  createdAt: Date;
  name: string;
  email: string;
}): MemberDTO => ({ ...r, createdAt: r.createdAt.toISOString() });

/**
 * Garante que o tenant continua com ao menos 1 CLIENT_OWNER.
 * O `SELECT ... FOR UPDATE` no tenant serializa alterações concorrentes de membros.
 */
async function assertKeepsAnOwner(tx: Transaction, tenantId: string, membershipId: string) {
  await tx.select({ id: tenant.id }).from(tenant).where(eq(tenant.id, tenantId)).for('update');
  const [target] = await tx
    .select({ role: membership.role })
    .from(membership)
    .where(and(eq(membership.id, membershipId), eq(membership.tenantId, tenantId)));
  if (!target) throw notFound('Membro não encontrado');
  if (target.role !== 'CLIENT_OWNER') return;
  const [owners] = await tx
    .select({ value: count() })
    .from(membership)
    .where(and(eq(membership.tenantId, tenantId), eq(membership.role, 'CLIENT_OWNER')));
  if ((owners?.value ?? 0) <= 1) {
    throw conflict('O estabelecimento precisa de ao menos um proprietário (CLIENT_OWNER)');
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
      })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .where(eq(membership.tenantId, tenantId))
      .orderBy(asc(user.name));
    return rows.map(toMemberDTO);
  });

  /** Adiciona um usuário TENANT já cadastrado ao estabelecimento, respeitando `maxDashboardUsers`. */
  app.post('/members', async (request, reply) => {
    const { tenantId, userId: actorUserId } = await requireTenant(ctx, request, 'members:manage');
    const input = addMemberSchema.parse(request.body);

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

      return loadMember(tx, tenantId, m.id);
    });

    return reply.status(201).send(dto);
  });

  app.patch('/members/:id', async (request): Promise<MemberDTO> => {
    const { tenantId, userId: actorUserId } = await requireTenant(ctx, request, 'members:manage');
    const { id } = paramsSchema.parse(request.params);
    const input = updateMemberSchema.parse(request.body);

    return ctx.db.transaction(async (tx) => {
      if (input.role !== 'CLIENT_OWNER') await assertKeepsAnOwner(tx, tenantId, id);
      const [updated] = await tx
        .update(membership)
        .set({ role: input.role })
        .where(and(eq(membership.id, id), eq(membership.tenantId, tenantId)))
        .returning({ id: membership.id });
      if (!updated) throw notFound('Membro não encontrado');

      await AuditService.recordAuditLog(tx, {
        actorUserId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'MEMBER_ROLE_UPDATED',
        metadataJson: { membershipId: id, role: input.role },
        ipAddress: request.ip,
      });

      const dto = await loadMember(tx, tenantId, id);
      if (!dto) throw notFound('Membro não encontrado');
      return dto;
    });
  });

  app.delete('/members/:id', async (request, reply) => {
    const { tenantId, userId: actorUserId } = await requireTenant(ctx, request, 'members:manage');
    const { id } = paramsSchema.parse(request.params);

    await ctx.db.transaction(async (tx) => {
      await assertKeepsAnOwner(tx, tenantId, id);
      await tx.delete(membership).where(and(eq(membership.id, id), eq(membership.tenantId, tenantId)));
      await AuditService.recordAuditLog(tx, {
        actorUserId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'MEMBER_REMOVED',
        metadataJson: { membershipId: id },
        ipAddress: request.ip,
      });
    });
    return reply.status(204).send();
  });
}
