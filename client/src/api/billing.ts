import api from './client';

export type Plan = 'FREE' | 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE' | 'ENTERPRISE_PLUS';
export type Tier = 'free' | 'solo' | 'growth' | 'team' | 'enterprise' | 'enterprise_plus';
export type PaidPlan = 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE';

export interface PlanStatus {
  plan: Plan;
  tier: Tier;
  memberLimit: number | null;
}

export async function getPlanStatus(): Promise<PlanStatus> {
  const res = await api.get('/billing/plan');
  return res.data;
}

export async function createCheckoutSession(plan: PaidPlan): Promise<{ url: string }> {
  const res = await api.post('/billing/checkout', { plan });
  return res.data;
}
