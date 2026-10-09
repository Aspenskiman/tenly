import api from './client';

export type PreAuthPlan = 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE';

export interface PreAuthSession {
  plan: string;
  customerEmail: string;
  paid: boolean;
}

export async function createPreAuthCheckoutSession(
  plan: PreAuthPlan
): Promise<{ url: string }> {
  const res = await api.post('/stripe/create-checkout-session', { plan });
  return res.data;
}

export async function fetchPreAuthSession(sessionId: string): Promise<PreAuthSession> {
  const res = await api.get(`/stripe/session/${sessionId}`);
  return res.data;
}
