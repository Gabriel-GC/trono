/**
 * Cálculo dos limites operacionais efetivos de um estabelecimento (tenant).
 *
 * Prioriza os overrides customizados do tenant (`customMaxConsumerScreens`,
 * `customMaxKdsScreens`) quando preenchidos (`!= null`), recorrendo aos limites
 * do plano vinculado como padrão.
 */

export interface PlanLimitsSource {
  maxDashboardUsers: number;
  maxConsumerScreens: number;
  maxKdsScreens: number;
}

export interface TenantLimitsOverrideSource {
  customMaxConsumerScreens?: number | null;
  customMaxKdsScreens?: number | null;
}

export interface EffectiveTenantLimits {
  maxDashboardUsers: number;
  maxConsumerScreens: number;
  maxKdsScreens: number;
}

/** Fallback conservador (equivalente ao Plano Básico) caso o tenant ainda não tenha plano associado. */
export const DEFAULT_FALLBACK_PLAN_LIMITS: PlanLimitsSource = {
  maxDashboardUsers: 2,
  maxConsumerScreens: 5,
  maxKdsScreens: 1,
};

export function getEffectiveTenantLimits(
  tenant: TenantLimitsOverrideSource,
  plan: PlanLimitsSource | null | undefined,
): EffectiveTenantLimits {
  const base = plan ?? DEFAULT_FALLBACK_PLAN_LIMITS;
  return {
    maxDashboardUsers: base.maxDashboardUsers,
    maxConsumerScreens: tenant.customMaxConsumerScreens ?? base.maxConsumerScreens,
    maxKdsScreens: tenant.customMaxKdsScreens ?? base.maxKdsScreens,
  };
}
