/**
 * READ-ONLY. Lists completed Stripe Checkout sessions that never produced a
 * company in the database, so the owner can refund them by hand.
 *
 * Usage (from server/):  npx tsx scripts/stripe-orphan-sessions.ts
 * Reads STRIPE_SECRET_KEY and DATABASE_URL from the environment (.env).
 * Never writes to Stripe or the database.
 */
import 'dotenv/config';
import Stripe from 'stripe';
import { prisma } from '../src/lib/prisma.js';

async function main() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  const mode = key.startsWith('sk_live_') ? 'LIVE' : 'TEST';
  const stripe = new Stripe(key, { timeout: 20_000, maxNetworkRetries: 2 });

  console.log(`Stripe mode: ${mode}`);

  const known = new Set(
    (await prisma.company.findMany({ where: { stripe_subscription_id: { not: null } }, select: { stripe_subscription_id: true } }))
      .map((c) => c.stripe_subscription_id as string)
  );
  const knownCustomers = new Set(
    (await prisma.company.findMany({ where: { stripe_customer_id: { not: null } }, select: { stripe_customer_id: true } }))
      .map((c) => c.stripe_customer_id as string)
  );

  const orphans: Array<Record<string, string | number | null>> = [];
  let scanned = 0;
  for await (const s of stripe.checkout.sessions.list({ limit: 100, status: 'complete' })) {
    scanned++;
    if (s.payment_status !== 'paid') continue;
    const sub = typeof s.subscription === 'string' ? s.subscription : s.subscription?.id ?? null;
    const cust = typeof s.customer === 'string' ? s.customer : s.customer?.id ?? null;
    const matched = (sub && known.has(sub)) || (cust && knownCustomers.has(cust));
    if (matched) continue;
    orphans.push({
      session: s.id,
      created: new Date(s.created * 1000).toISOString(),
      email: s.customer_details?.email ?? s.customer_email ?? null,
      amount_total: s.amount_total ?? null,
      currency: s.currency ?? null,
      subscription: sub,
      customer: cust,
      plan: s.metadata?.plan ?? null,
    });
  }

  console.log(`Scanned ${scanned} completed sessions.`);
  if (orphans.length === 0) {
    console.log('No paid sessions without a matching company.');
  } else {
    console.log(`${orphans.length} paid session(s) with NO matching company (candidates for refund):`);
    console.table(orphans);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
