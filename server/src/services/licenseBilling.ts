import { SubscriptionStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { clientUrl } from '../lib/config.js';
import { newTrial } from '../controllers/authController.js';
import { getStripe } from './stripeService.js';
import { EXTRA_MEMBER_PRICE_CENTS, LEADER_PRICE_CENTS } from './seatService.js';

// One Stripe subscription per leader license:
//   - base item:  leader license, $5.99/month, quantity 1
//   - extra item: extra team members, $1.99/month each, quantity = paid seats
// The subscription's trial ends when the license's 90-day free period ends,
// so a leader who adds a card early (e.g. for a 6th member) is first charged
// on day 90, for everything at once.
//
// Everything this module creates carries metadata.kind = 'tenly_license' and
// metadata.licenseId; the webhook uses that to tell it from the retired
// company-plan flows.

export const LICENSE_KIND = 'tenly_license';
const LIVE_STATUSES = new Set(['active', 'trialing', 'past_due']);
export const MAX_SEATS_PER_PURCHASE = 50;
// Stripe Checkout refuses a trial_end less than 48 hours away.
const MIN_TRIAL_MS = 49 * 60 * 60 * 1000;

export class BillingError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = 'BillingError';
  }
}

function leaderPriceId() { return process.env.STRIPE_LEADER_PRICE_ID?.trim() || undefined; }
function extraPriceId() { return process.env.STRIPE_EXTRA_MEMBER_PRICE_ID?.trim() || undefined; }

// With no price IDs set, inline monthly prices. Fine for test mode; set both
// env vars for live so every leader shares one Stripe price per item.
function leaderLineItem() {
  const id = leaderPriceId();
  if (id) return { price: id, quantity: 1 };
  return {
    price_data: {
      currency: 'usd',
      product_data: { name: 'Tenly leader license (includes 5 team members)' },
      unit_amount: LEADER_PRICE_CENTS,
      recurring: { interval: 'month' as const },
    },
    quantity: 1,
  };
}

function extraLineItem(quantity: number) {
  const id = extraPriceId();
  if (id) return { price: id, quantity };
  return {
    price_data: {
      currency: 'usd',
      product_data: { name: 'Tenly extra team member' },
      unit_amount: EXTRA_MEMBER_PRICE_CENTS,
      recurring: { interval: 'month' as const },
    },
    quantity,
  };
}

// Subscription updates can't take product_data inline, so with no
// STRIPE_EXTRA_MEMBER_PRICE_ID make a one-off price for this add.
async function inlineExtraPrice(): Promise<string> {
  const price = await getStripe().prices.create({
    currency: 'usd',
    unit_amount: EXTRA_MEMBER_PRICE_CENTS,
    recurring: { interval: 'month' },
    product_data: { name: 'Tenly extra team member' },
  });
  return price.id;
}

/** Which subscription item is which: by configured price ID, else by amount. */
function isExtraItem(item: any): boolean {
  const id = extraPriceId();
  if (id && item?.price?.id === id) return true;
  if (leaderPriceId() && item?.price?.id === leaderPriceId()) return false;
  return item?.price?.unit_amount === EXTRA_MEMBER_PRICE_CENTS;
}

/** Only same-site paths, so a crafted returnPath can't send a leader off-site. */
export function safeReturnPath(p: unknown): string {
  if (typeof p !== 'string' || !p.startsWith('/') || p.startsWith('//') || p.includes('\\') || p.length > 200) {
    return '/roster';
  }
  return p.split('?')[0].split('#')[0];
}

async function ensureLicense(userId: string) {
  const existing = await prisma.license.findUnique({ where: { owner_user_id: userId } });
  if (existing) return existing;
  return prisma.license.create({ data: { owner_user_id: userId, ...newTrial() } });
}

async function ensureCustomer(license: { id: string; stripe_customer_id: string | null }, user: { id: string; email: string; name: string }) {
  if (license.stripe_customer_id) return license.stripe_customer_id;
  const customer = await getStripe().customers.create(
    { email: user.email, name: user.name, metadata: { licenseId: license.id, userId: user.id } },
    { idempotencyKey: `tenly-license-customer-${license.id}` }
  );
  await prisma.license.update({ where: { id: license.id }, data: { stripe_customer_id: customer.id } });
  return customer.id;
}

export type CheckoutResult =
  | { kind: 'checkout'; url: string }
  | { kind: 'added'; paidExtraMembers: number };

/**
 * Starts the leader's subscription, or adds `extraSeats` paid seats to it.
 * - No live subscription: returns a Stripe Checkout URL for the license plus
 *   any extra seats (trial runs to the end of the free period).
 * - Live subscription: raises the extra-seat quantity in place. After the free
 *   period the prorated amount is charged now; a declined card leaves the
 *   seats as they were.
 */
export async function startOrExtend(userId: string, extraSeats: number, returnPath: string, now = new Date()): Promise<CheckoutResult> {
  if (!Number.isInteger(extraSeats) || extraSeats < 0 || extraSeats > MAX_SEATS_PER_PURCHASE) {
    throw new BillingError(`seats must be a whole number from 0 to ${MAX_SEATS_PER_PURCHASE}`);
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true } });
  if (!user) throw new BillingError('User not found', 404);
  const license = await ensureLicense(userId);
  if (license.billing_exempt) throw new BillingError('This license is not billed.', 409);

  const stripe = getStripe();

  if (license.stripe_subscription_id) {
    const sub: any = await stripe.subscriptions.retrieve(license.stripe_subscription_id);
    if (LIVE_STATUSES.has(sub.status)) {
      if (extraSeats === 0) throw new BillingError('Your license is already active.', 409);
      const extra = sub.items.data.find(isExtraItem);
      const items = extra
        ? [{ id: extra.id, quantity: (extra.quantity ?? 0) + extraSeats }]
        : [{ price: extraPriceId() ?? (await inlineExtraPrice()), quantity: extraSeats }];
      let updated: any;
      try {
        updated = await stripe.subscriptions.update(sub.id, {
          items: items as any,
          proration_behavior: 'always_invoice',
          // Charge now (nothing during the trial); a failed card rejects the change.
          payment_behavior: 'error_if_incomplete',
        });
      } catch (err: any) {
        if (err?.type === 'StripeCardError' || err?.code === 'card_declined') {
          throw new BillingError('Your card was declined. Update it under Manage billing and try again.', 402);
        }
        throw err;
      }
      const synced = await syncLicenseFromSubscription(updated, license.id);
      return { kind: 'added', paidExtraMembers: synced ?? 0 };
    }
  }

  const customer = await ensureCustomer(license, user);
  const base = clientUrl();
  const path = safeReturnPath(returnPath);
  const metadata = { kind: LICENSE_KIND, licenseId: license.id, userId };
  const lineItems: any[] = [leaderLineItem()];
  if (extraSeats > 0) lineItems.push(extraLineItem(extraSeats));
  const trialEnd = license.trial_ends_at.getTime() - now.getTime() > MIN_TRIAL_MS
    ? Math.floor(license.trial_ends_at.getTime() / 1000)
    : undefined;

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    client_reference_id: license.id,
    line_items: lineItems,
    // Card is collected now even during the free period.
    payment_method_collection: 'always',
    success_url: `${base}${path}?billing=done`,
    cancel_url: `${base}${path}?billing=canceled`,
    metadata,
    subscription_data: { metadata, ...(trialEnd ? { trial_end: trialEnd } : {}) },
  });
  if (!session.url) throw new Error('Stripe did not return a checkout URL');
  return { kind: 'checkout', url: session.url };
}

export async function createPortalSession(userId: string, returnPath: string): Promise<string> {
  const license = await prisma.license.findUnique({ where: { owner_user_id: userId } });
  if (!license?.stripe_customer_id) throw new BillingError('No billing account yet.', 404);
  const session = await getStripe().billingPortal.sessions.create({
    customer: license.stripe_customer_id,
    return_url: `${clientUrl()}${safeReturnPath(returnPath)}`,
  });
  return session.url;
}

function mapStatus(s: string): SubscriptionStatus {
  switch (s) {
    case 'trialing': return 'trialing';
    case 'active': return 'active';
    case 'past_due': return 'past_due';
    case 'incomplete': return 'incomplete';
    default: return 'canceled'; // canceled, unpaid, incomplete_expired, paused
  }
}

/**
 * Writes a subscription's state onto its license. Safe to replay: it always
 * mirrors Stripe's object. Returns the paid extra seats it stored, or null
 * when the event was ignored.
 */
export async function syncLicenseFromSubscription(sub: any, licenseIdHint?: string): Promise<number | null> {
  const licenseId: string | undefined = sub?.metadata?.licenseId ?? licenseIdHint;
  const license = licenseId
    ? await prisma.license.findUnique({ where: { id: licenseId } })
    : await prisma.license.findFirst({ where: { stripe_subscription_id: String(sub.id) } });
  if (!license) {
    console.warn(`[Billing] No license for subscription ${sub?.id}`);
    return null;
  }
  const live = LIVE_STATUSES.has(sub.status);
  // A late event from an old subscription must not overwrite the current one.
  if (license.stripe_subscription_id && license.stripe_subscription_id !== sub.id && !live) {
    console.log(`[Billing] Ignoring ${sub.status} event for old subscription ${sub.id} on license ${license.id}`);
    return null;
  }
  const items: any[] = sub.items?.data ?? [];
  const extra = items.find(isExtraItem);
  const baseItem = items.find((i) => !isExtraItem(i));
  const paid = live ? Number(extra?.quantity ?? 0) : 0;
  const periodEnd = baseItem?.current_period_end ?? extra?.current_period_end ?? sub.current_period_end;
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;

  await prisma.license.update({
    where: { id: license.id },
    data: {
      stripe_customer_id: customerId ?? license.stripe_customer_id,
      stripe_subscription_id: live ? sub.id : null,
      stripe_item_base: live ? baseItem?.id ?? null : null,
      stripe_item_extra_member: live ? extra?.id ?? null : null,
      extra_members_paid: paid,
      status: live ? mapStatus(sub.status) : (license.trial_ends_at > new Date() ? 'trialing' : 'canceled'),
      current_period_end: periodEnd ? new Date(periodEnd * 1000) : null,
    },
  });
  console.log(`[Billing] License ${license.id}: subscription ${sub.id} ${sub.status}, ${paid} paid extra seats`);
  return paid;
}

/** Returns true when the event belongs to license billing (handled or deliberately ignored). */
export async function handleLicenseEvent(event: any): Promise<boolean> {
  const obj = event?.data?.object ?? {};
  if (obj?.metadata?.kind !== LICENSE_KIND) return false;

  if (event.type === 'checkout.session.completed') {
    if (obj.subscription) {
      const sub = await getStripe().subscriptions.retrieve(String(obj.subscription));
      await syncLicenseFromSubscription(sub, obj.metadata.licenseId);
    }
    return true;
  }
  if (
    event.type === 'customer.subscription.created' ||
    event.type === 'customer.subscription.updated' ||
    event.type === 'customer.subscription.deleted'
  ) {
    await syncLicenseFromSubscription(obj);
  }
  return true;
}
