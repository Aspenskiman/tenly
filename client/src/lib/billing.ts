// Billing is off during the free period. Every checkout/upgrade surface is
// gated on this flag; the code behind it stays in place for prompt 3.
export const BILLING_ENABLED = import.meta.env.VITE_BILLING_ENABLED === 'true';

export const FREE_PERIOD_DAYS = 90;

// Leader license includes this many team members. With billing on, member 6+
// needs a paid seat at EXTRA_MEMBER_PRICE per month (server enforces it).
export const INCLUDED_MEMBERS = 5;
export const EXTRA_MEMBER_PRICE = 1.99;

export function extraMemberCost(extra: number): string {
  return `$${(extra * EXTRA_MEMBER_PRICE).toFixed(2)}`;
}

// Locked pricing (2026-11-11). Shown, never sold, while BILLING_ENABLED is false.
export const LOCKED_PRICING = [
  { item: 'Leader license', detail: '1 leader + 5 team members', price: '$5.99', per: '/mo', note: 'First 90 days free' },
  { item: 'Extra team member', detail: 'beyond the first 5', price: '$1.99', per: '/mo each', note: 'Add as many as you need' },
  { item: 'Company Dashboard', detail: 'per team member on linked teams', price: '$1.99', per: '/mo each', note: 'Billed to the company' },
  { item: 'Company logins', detail: '3 included (admin counts)', price: '$2.99', per: '/mo each extra', note: 'Billed to the company' },
] as const;

export function formatTrialEnd(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
