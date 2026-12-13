import api from './client';

export type Plan = 'FREE' | 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE' | 'ENTERPRISE_PLUS';
export type Tier = 'free' | 'solo' | 'growth' | 'team' | 'enterprise' | 'enterprise_plus';
export type PaidPlan = 'SOLO' | 'GROWTH';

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

// ── Leader license + extra-member seats (Stripe) ──────────────────────────────

export interface SeatStatus {
  billingEnabled: boolean;
  billingExempt: boolean;
  legacyAccount: boolean;
  trialEndsAt: string | null;
  inFreePeriod: boolean;
  hasSubscription: boolean;
  subscriptionStatus: string | null;
  licenseActive: boolean;
  includedMembers: number;
  paidExtraMembers: number;
  activeMembers: number;
  allowedMembers: number | null;
  canAddMember: boolean;
  canLogScores: boolean;
  leaderPriceCents: number;
  extraMemberPriceCents: number;
}

export type CheckoutResult =
  | { kind: 'checkout'; url: string }
  | { kind: 'added'; paidExtraMembers: number };

export async function getSeats(): Promise<SeatStatus> {
  const res = await api.get('/billing/seats');
  return res.data;
}

/** Pay for more team members. Opens Stripe Checkout the first time; adds to the live subscription after that. */
export async function buySeats(seats = 1, returnPath = '/roster'): Promise<CheckoutResult> {
  const res = await api.post('/billing/seats/checkout', { seats, returnPath });
  return res.data;
}

/** Start the $5.99/mo leader license (no extra seats). */
export async function startLicense(returnPath = '/roster'): Promise<CheckoutResult> {
  const res = await api.post('/billing/license/checkout', { returnPath });
  return res.data;
}

export async function openBillingPortal(returnPath = '/roster'): Promise<{ url: string }> {
  const res = await api.post('/billing/portal', { returnPath });
  return res.data;
}
