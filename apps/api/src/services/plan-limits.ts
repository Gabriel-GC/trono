import { and, count, eq, membership, plan, tenant, terminal, user, type Transaction } from '@trono/database';
import { getEffectiveTenantLimits, type EffectiveTenantLimits, type TerminalType } from '@trono/shared';
import { notFound, planLimitReached } from '../errors.js';

/**
 * Controle transacional dos limites operacionais do plano de cada tenant.
 *
 * Todas as verificações fazem `SELECT ... FOR UPDATE` na linha do `tenant` dentro
 * da transação para impedir condições de corrida em criações/reativações concorrentes.
 */
async function lockAndGetEffectiveLimits(tx: Transaction, tenantId: string): Promise<EffectiveTenantLimits> {
  const [t] = await tx
    .select({
      id: tenant.id,
      planId: tenant.planId,
      customMaxConsumerScreens: tenant.customMaxConsumerScreens,
      customMaxKdsScreens: tenant.customMaxKdsScreens,
    })
    .from(tenant)
    .where(eq(tenant.id, tenantId))
    .for('update');

  if (!t) throw notFound('Estabelecimento não encontrado');

  const [p] = t.planId
    ? await tx
        .select({
          maxDashboardUsers: plan.maxDashboardUsers,
          maxConsumerScreens: plan.maxConsumerScreens,
          maxKdsScreens: plan.maxKdsScreens,
        })
        .from(plan)
        .where(eq(plan.id, t.planId))
        .limit(1)
    : [undefined];

  return getEffectiveTenantLimits(t, p);
}

/** Valida se o tenant ainda pode adicionar/reativar um usuário de dashboard (`maxDashboardUsers`). */
export async function assertCanAddDashboardUser(tx: Transaction, tenantId: string): Promise<EffectiveTenantLimits> {
  const limits = await lockAndGetEffectiveLimits(tx, tenantId);
  const [activeCount] = await tx
    .select({ value: count() })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(and(eq(membership.tenantId, tenantId), eq(user.isActive, true)));

  const inUse = activeCount?.value ?? 0;
  if (inUse >= limits.maxDashboardUsers) {
    throw planLimitReached('DASHBOARD_USERS', limits.maxDashboardUsers, inUse, 'usuários do painel');
  }
  return limits;
}

/** Valida se o tenant ainda pode criar/reativar um terminal `CONSUMER` ou `KDS`. */
export async function assertCanAddTerminal(
  tx: Transaction,
  tenantId: string,
  type: TerminalType,
): Promise<EffectiveTenantLimits> {
  const limits = await lockAndGetEffectiveLimits(tx, tenantId);
  const [activeCount] = await tx
    .select({ value: count() })
    .from(terminal)
    .where(and(eq(terminal.tenantId, tenantId), eq(terminal.type, type), eq(terminal.isActive, true)));

  const inUse = activeCount?.value ?? 0;
  if (type === 'CONSUMER') {
    if (inUse >= limits.maxConsumerScreens) {
      throw planLimitReached('CONSUMER_SCREENS', limits.maxConsumerScreens, inUse, 'telas de Totem / Cliente');
    }
  } else {
    if (inUse >= limits.maxKdsScreens) {
      throw planLimitReached('KDS_SCREENS', limits.maxKdsScreens, inUse, 'telas de Cozinha (KDS)');
    }
  }
  return limits;
}

export const PlanLimitsService = {
  lockAndGetEffectiveLimits,
  assertCanAddDashboardUser,
  assertCanAddTerminal,
};
