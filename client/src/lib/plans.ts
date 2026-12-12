export type PlanKey = 'FREE' | 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE' | 'ENTERPRISE_PLUS';
// Launch offering: Connect (free), Listen and Align. Culture, Elevate and
// Architect stay defined below but are not shown or sold. To switch one on,
// add it here and to PAID_PLAN_KEYS in server/src/lib/plans.ts.
export type PaidPlanKey = 'SOLO' | 'GROWTH';
export const LAUNCH_PLAN_KEYS: readonly PlanKey[] = ['FREE', 'SOLO', 'GROWTH'];
export const LARGEST_SELF_SERVE_LIMIT = 75;
export const CONTACT_EMAIL = 'hello@tenly.app';

export interface TierConfig {
  plan: PlanKey;
  customerName: string;
  priceDisplay: string;
  priceNote: string;
  memberLimit: number | null;
  features: readonly string[];
}

export const TIERS: readonly TierConfig[] = [
  {
    plan: 'FREE',
    customerName: 'Connect',
    priceDisplay: '$0',
    priceNote: 'forever',
    memberLimit: 5,
    features: ['Basic picture', '90-day story'],
  },
  {
    plan: 'SOLO',
    customerName: 'Listen',
    priceDisplay: '$15',
    priceNote: '/mo',
    memberLimit: 25,
    features: ['Full story', 'All pictures', 'Weekly digest'],
  },
  {
    plan: 'GROWTH',
    customerName: 'Align',
    priceDisplay: '$49',
    priceNote: '/mo',
    memberLimit: 75,
    features: ['Unlimited teams', 'Unlimited leaders', 'Weekly digest', 'Score trends'],
  },
  {
    plan: 'TEAM',
    customerName: 'Culture',
    priceDisplay: '$99',
    priceNote: '/mo',
    memberLimit: 150,
    features: ['Unlimited teams', 'Unlimited leaders', 'Executive picture', 'Company signals'],
  },
  {
    plan: 'ENTERPRISE',
    customerName: 'Elevate',
    priceDisplay: '$199',
    priceNote: '/mo',
    memberLimit: 500,
    features: ['Unlimited teams', 'Unlimited leaders', 'Executive picture', 'Priority support'],
  },
  {
    plan: 'ENTERPRISE_PLUS',
    customerName: 'Architect',
    priceDisplay: 'Custom',
    priceNote: '',
    memberLimit: null,
    features: ['500+ members', 'Custom contract', 'Dedicated support', 'SLA'],
  },
] as const;

export const PAID_TIERS = TIERS.filter(
  (t): t is TierConfig & { plan: PaidPlanKey } =>
    t.plan === 'SOLO' || t.plan === 'GROWTH'
);

export const PLAN_COLORS: Record<PlanKey, { color: string; bg: string; border: string }> = {
  FREE:            { color: '#CDC2EE',                bg: '#2D244B',                border: '#76679F'                },
  SOLO:            { color: '#C9B6FF',                bg: '#3A2D63',                border: '#76679F'                },
  GROWTH:          { color: '#F59E0B',                bg: 'rgba(245,158,11,0.1)',   border: 'rgba(245,158,11,0.3)'   },
  TEAM:            { color: '#22C55E',                bg: 'rgba(34,197,94,0.1)',    border: 'rgba(34,197,94,0.3)'    },
  ENTERPRISE:      { color: '#E879F9',                bg: 'rgba(232,121,249,0.1)', border: 'rgba(232,121,249,0.3)'  },
  ENTERPRISE_PLUS: { color: '#F97316',                bg: 'rgba(249,115,22,0.1)',  border: 'rgba(249,115,22,0.3)'   },
};

export const MEMBER_LIMITS: Record<PlanKey, number | null> = {
  FREE: 5,
  SOLO: 25,
  GROWTH: 75,
  TEAM: 150,
  ENTERPRISE: 500,
  ENTERPRISE_PLUS: null,
};
