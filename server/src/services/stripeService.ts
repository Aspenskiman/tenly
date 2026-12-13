import Stripe from 'stripe';
import { Plan } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import type { PaidPlanKey } from '../lib/plans.js';
import { stripeSecretKey } from '../lib/config.js';
import { handleLicenseEvent } from './licenseBilling.js';


// Lazy client: STRIPE_SECRET_KEY is optional while BILLING_ENABLED=false, so
// nothing may construct a client at import time. Explicit timeout and
// retries: the SDK default is an 80 s timeout, longer than Render's proxy allows.
type StripeClient = InstanceType<typeof Stripe>;
let client: StripeClient | null = null;
export function getStripe(): StripeClient {
  const key = stripeSecretKey();
  if (!key) throw new StripeNotConfiguredError();
  if (!client) client = new Stripe(key, { timeout: 20_000, maxNetworkRetries: 2 });
  return client;
}

export class StripeNotConfiguredError extends Error {
  constructor() {
    super('Stripe is not configured: STRIPE_SECRET_KEY is not set');
    this.name = 'StripeNotConfiguredError';
  }
}

export function isStripeConfigured(): boolean {
  return !!stripeSecretKey();
}

// One Stripe price per plan sold at launch. Both checkout flows use these.
export const PRICE_IDS: Record<PaidPlanKey, string | undefined> = {
  SOLO:   process.env.STRIPE_SOLO_PRICE_ID,
  GROWTH: process.env.STRIPE_GROWTH_PRICE_ID,
};

// Fallback for the sign-up flow when a price ID is not configured (local dev).
const PRE_AUTH_PRICES: Record<PaidPlanKey, { amount: number; name: string }> = {
  SOLO:   { amount: 1500, name: 'Tenly Listen' },
  GROWTH: { amount: 4900, name: 'Tenly Align' },
};

export async function createCheckoutSession({
  companyId,
  plan,
  managerId,
  successUrl,
  cancelUrl,
}: {
  companyId: string;
  plan: PaidPlanKey;
  managerId: string;
  successUrl: string;
  cancelUrl: string;
}) {
  const priceId = PRICE_IDS[plan];
  if (!priceId) throw new Error(`No price ID for plan: ${plan}`);

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new Error('Company not found');

  let customerId = company.stripe_customer_id ?? undefined;
  if (!customerId) {
    const customer = await getStripe().customers.create({
      metadata: { companyId, managerId },
    });
    customerId = customer.id;
    await prisma.company.update({
      where: { id: companyId },
      data: { stripe_customer_id: customerId },
    });
  }

  const session = await getStripe().checkout.sessions.create({
    customer: customerId,
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: { companyId, plan },
    subscription_data: {
      metadata: { companyId, plan },
    },
  });

  return session;
}

export async function handleWebhook(payload: Buffer, signature: string) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let event: any;

  try {
    event = getStripe().webhooks.constructEvent(payload, signature, webhookSecret);
  } catch (err) {
    throw new Error(`Webhook signature verification failed: ${err}`);
  }

  // Leader license + extra team-member seats (locked pricing). Everything
  // else below is the retired company-plan flow.
  if (await handleLicenseEvent(event)) return { received: true };

  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'customer.subscription.updated'
  ) {
    const obj = event.data.object as Record<string, any>;
    const metadata: Record<string, string> = obj.metadata ?? {};
    const companyId = metadata.companyId;
    const plan = metadata.plan as Plan | undefined;

    if (companyId && plan && Object.values(Plan).includes(plan)) {
      const isCheckout = event.type === 'checkout.session.completed';
      const subscriptionId: string = isCheckout ? String(obj.subscription) : String(obj.id);

      const company = await prisma.company.findUnique({ where: { id: companyId } });
      const previousSubId = company?.stripe_subscription_id ?? null;

      // An update event for a subscription the company has already moved off
      // must not overwrite the current one.
      const isStale = !isCheckout && previousSubId !== null && previousSubId !== subscriptionId;

      if (company && !isStale) {
        await prisma.company.update({
          where: { id: companyId },
          data: { plan, stripe_subscription_id: subscriptionId },
        });
        console.log(`[Stripe] Company ${companyId} set to ${plan}`);

        // A plan change goes through a new checkout, which creates a second
        // subscription. Cancel the old one so the customer is not billed twice.
        if (isCheckout && previousSubId && previousSubId !== subscriptionId) {
          try {
            await getStripe().subscriptions.cancel(previousSubId, { prorate: true });
            console.log(`[Stripe] Cancelled previous subscription ${previousSubId}`);
          } catch (err) {
            console.error(`[Stripe] Could not cancel previous subscription ${previousSubId}:`, err);
          }
        }
      }
    }
  }

  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Record<string, any>;
    const metaCompanyId: string | undefined = (sub.metadata as Record<string, string>)?.companyId;
    const company = metaCompanyId
      ? await prisma.company.findUnique({ where: { id: metaCompanyId } })
      : await prisma.company.findFirst({ where: { stripe_subscription_id: String(sub.id) } });

    // Only downgrade when the cancelled subscription is the company's current one.
    if (company && (!company.stripe_subscription_id || company.stripe_subscription_id === String(sub.id))) {
      await prisma.company.update({
        where: { id: company.id },
        data: { plan: Plan.FREE, tier: 'free', stripe_subscription_id: null },
      });
      console.log(`[Stripe] Company ${company.id} downgraded to FREE`);
    }
  }

  return { received: true };
}

export async function createPreAuthCheckoutSession({
  plan,
  origin,
}: {
  plan: PaidPlanKey;
  origin: string;
}) {
  const priceId = PRICE_IDS[plan];
  const { amount, name } = PRE_AUTH_PRICES[plan];

  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    line_items: [
      priceId
        ? { price: priceId, quantity: 1 }
        : {
            price_data: {
              currency: 'usd',
              product_data: { name },
              unit_amount: amount,
              recurring: { interval: 'month' },
            },
            quantity: 1,
          },
    ],
    success_url: `${origin}/register?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/setup-company`,
    metadata: { plan },
    subscription_data: { metadata: { plan } },
  });

  return session;
}

export async function getPreAuthSession(sessionId: string) {
  const session = await getStripe().checkout.sessions.retrieve(sessionId);

  const meta = session.metadata ?? {};
  const customerEmail =
    session.customer_details?.email ??
    session.customer_email ??
    '';

  return {
    plan: meta.plan ?? '',
    customerEmail,
    paid: session.payment_status === 'paid',
  };
}
