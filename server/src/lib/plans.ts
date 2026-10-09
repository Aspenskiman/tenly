export const MEMBER_LIMITS: Record<string, number | null> = {
  FREE:             5,
  SOLO:             25,
  GROWTH:           75,
  TEAM:             150,
  ENTERPRISE:       500,
  ENTERPRISE_PLUS:  null,
};

export const PLAN_TO_TIER: Record<string, string> = {
  FREE:             'free',
  SOLO:             'solo',
  GROWTH:           'growth',
  TEAM:             'team',
  ENTERPRISE:       'enterprise',
  ENTERPRISE_PLUS:  'enterprise_plus',
};

// Launch offering: only Listen (SOLO) and Align (GROWTH) are sold.
// TEAM and ENTERPRISE stay in the enum and the limits table so they can be
// switched on later by adding them here and in client/src/lib/plans.ts.
export const PAID_PLAN_KEYS = ['SOLO', 'GROWTH'] as const;
export type PaidPlanKey = typeof PAID_PLAN_KEYS[number];
