import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { isBillingEnabled } from '../lib/config.js';

// Locked pricing (2026-11-11): a leader license is $5.99/month after a 90-day
// free period and covers `included_members` team members (5) across every
// team the leader leads. Each member past that is $1.99/month and needs a
// paid seat first. Both are items on one Stripe subscription per license,
// kept in sync onto License by the webhook (see licenseBilling.ts).
//
// While BILLING_ENABLED=false nothing is ever blocked.

export const DEFAULT_INCLUDED_MEMBERS = 5;
export const LEADER_PRICE_CENTS = 599;
export const EXTRA_MEMBER_PRICE_CENTS = 199;

type Db = Prisma.TransactionClient | typeof prisma;

export interface SeatStatus {
  billingEnabled: boolean;
  billingExempt: boolean;
  /** No License row: an account from before licenses existed. Never blocked until backfilled. */
  legacyAccount: boolean;
  trialEndsAt: string | null;
  inFreePeriod: boolean;
  hasSubscription: boolean;
  subscriptionStatus: string | null;
  /** False once the free period is over with no live subscription. */
  licenseActive: boolean;
  includedMembers: number;
  paidExtraMembers: number;
  activeMembers: number;
  /** null = no limit (billing off, exempt or legacy) */
  allowedMembers: number | null;
  canAddMember: boolean;
  canLogScores: boolean;
  leaderPriceCents: number;
  extraMemberPriceCents: number;
}

export function countActiveMembers(userId: string, db: Db = prisma): Promise<number> {
  return db.teamMember.count({ where: { archived_at: null, team: { manager_id: userId } } });
}

export async function getSeatStatus(userId: string, db: Db = prisma, now = new Date()): Promise<SeatStatus> {
  const [license, activeMembers] = await Promise.all([
    db.license.findUnique({ where: { owner_user_id: userId } }),
    countActiveMembers(userId, db),
  ]);
  const billingEnabled = isBillingEnabled();
  const billingExempt = license?.billing_exempt ?? false;
  const legacyAccount = !license;
  const includedMembers = license?.included_members ?? DEFAULT_INCLUDED_MEMBERS;
  const hasSubscription = !!license?.stripe_subscription_id;
  const paidExtraMembers = hasSubscription ? license!.extra_members_paid : 0;
  const inFreePeriod = !!license && license.trial_ends_at > now;

  const unlimited = !billingEnabled || billingExempt || legacyAccount;
  const licenseActive = unlimited || hasSubscription || inFreePeriod;
  const allowedMembers = unlimited ? null : includedMembers + paidExtraMembers;

  return {
    billingEnabled,
    billingExempt,
    legacyAccount,
    trialEndsAt: license?.trial_ends_at.toISOString() ?? null,
    inFreePeriod,
    hasSubscription,
    subscriptionStatus: hasSubscription ? license!.status : null,
    licenseActive,
    includedMembers,
    paidExtraMembers,
    activeMembers,
    allowedMembers,
    canAddMember: licenseActive && (allowedMembers === null || activeMembers < allowedMembers),
    canLogScores: licenseActive,
    leaderPriceCents: LEADER_PRICE_CENTS,
    extraMemberPriceCents: EXTRA_MEMBER_PRICE_CENTS,
  };
}

/**
 * Serialises member adds per leader so two adds at once cannot both take the
 * last free seat. Call inside a transaction.
 */
export async function lockLeaderSeats(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${userId}))`;
}
