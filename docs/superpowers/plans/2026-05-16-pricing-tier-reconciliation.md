# Pricing Tier Reconciliation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reconcile Plan enum values, customer-facing names, prices, and member limits across the full Tenly stack against the canonical tier table.

**Architecture:** One source of truth per runtime — `server/src/lib/plans.ts` and `client/src/lib/plans.ts` — that every controller, service, and UI component imports from. The Prisma migration adds GROWTH and ENTERPRISE_PLUS enum values and migrates any COMPANY rows; it never resets data.

**Tech Stack:** PostgreSQL (Prisma migrations), Express/Node.js, React/Vite/TypeScript

---

## Canonical Tier Table (reference for every task below)

| Prisma Enum    | Customer Name | Price   | Member Limit |
|----------------|---------------|---------|--------------|
| FREE           | Connect       | $0      | 5            |
| SOLO           | Listen        | $15/mo  | 25           |
| GROWTH         | Align         | $49/mo  | 75           |
| TEAM           | Culture       | $99/mo  | 150          |
| ENTERPRISE     | Elevate       | $199/mo | 500          |
| ENTERPRISE_PLUS| Architect     | Custom  | unlimited    |

---

## File Map

### New files
- `server/prisma/migrations/20260516000000_plan_enum_reconcile/migration.sql`
- `server/src/lib/plans.ts`
- `client/src/lib/plans.ts`

### Modified files
- `server/prisma/schema.prisma`
- `server/src/services/stripeService.ts`
- `server/src/controllers/billingController.ts`
- `server/src/controllers/memberController.ts`
- `server/src/controllers/authController.ts`
- `server/src/controllers/stripeController.ts`
- `server/src/routes/billing.ts`
- `client/src/api/billing.ts`
- `client/src/api/stripe.ts`
- `client/src/pages/SetupCompany.tsx`
- `client/src/components/PlanModal.tsx`
- `client/src/components/UpgradeModal.tsx`
- `server/render.yaml`

---

## Task 1: Prisma schema + migration file

**What changes and why:**
- `Plan` enum: add `GROWTH`, add `ENTERPRISE_PLUS`, remove `COMPANY` (renamed)
- `Tier` enum: add `growth`, add `enterprise_plus`
- Migration SQL: uses `ADD VALUE IF NOT EXISTS` (safe on live DB), then migrates any `COMPANY` rows to `GROWTH`. Postgres cannot drop enum values — `COMPANY` stays in the DB but is unused after the UPDATE and removed from the Prisma schema so new code cannot reference it.

**Files:**
- Modify: `server/prisma/schema.prisma`
- Create: `server/prisma/migrations/20260516000000_plan_enum_reconcile/migration.sql`

- [ ] **Step 1: Write the migration SQL file**

Create `server/prisma/migrations/20260516000000_plan_enum_reconcile/migration.sql`:

```sql
-- Pricing tier reconciliation
-- Adds GROWTH and ENTERPRISE_PLUS to Plan; adds growth and enterprise_plus to Tier.
-- Migrates any COMPANY rows to GROWTH.
-- PostgreSQL cannot DROP enum values, so COMPANY remains in the DB enum but is
-- removed from schema.prisma so no new code can reference it.

-- Plan enum additions
ALTER TYPE "Plan" ADD VALUE IF NOT EXISTS 'GROWTH';
ALTER TYPE "Plan" ADD VALUE IF NOT EXISTS 'ENTERPRISE_PLUS';

-- Tier enum additions
ALTER TYPE "Tier" ADD VALUE IF NOT EXISTS 'growth';
ALTER TYPE "Tier" ADD VALUE IF NOT EXISTS 'enterprise_plus';

-- Migrate any COMPANY plan rows (old name) to GROWTH (new canonical name)
UPDATE "Company" SET plan = 'GROWTH', tier = 'growth' WHERE plan = 'COMPANY';
```

- [ ] **Step 2: Update schema.prisma**

Full replacement of the two enums in `server/prisma/schema.prisma` (lines 16–29):

```prisma
enum Plan {
  FREE
  SOLO
  GROWTH
  TEAM
  ENTERPRISE
  ENTERPRISE_PLUS
}

enum Tier {
  free
  solo
  growth
  team
  enterprise
  enterprise_plus
}
```

> **DO NOT run `prisma migrate deploy` yet.** This task is review only.

- [ ] **Step 3: Commit**

```bash
git add server/prisma/schema.prisma server/prisma/migrations/20260516000000_plan_enum_reconcile/migration.sql
git commit -m "chore: add GROWTH and ENTERPRISE_PLUS to Plan/Tier enums, migrate COMPANY rows"
```

---

## Task 2: server/src/lib/plans.ts (new shared constants)

**Why a new file:** `FREE_MEMBER_LIMIT = 4` is duplicated in `billingController.ts` and `memberController.ts`. Both are wrong (should be 5). Extract to one place.

**Files:**
- Create: `server/src/lib/plans.ts`

- [ ] **Step 1: Create the file**

```typescript
// server/src/lib/plans.ts

export const MEMBER_LIMITS: Record<string, number | null> = {
  FREE:             5,
  SOLO:             25,
  GROWTH:           75,
  TEAM:             150,
  ENTERPRISE:       500,
  ENTERPRISE_PLUS:  null,   // custom / unlimited
};

// Maps Plan enum string → Tier enum string (lowercase equivalent)
export const PLAN_TO_TIER: Record<string, string> = {
  FREE:             'free',
  SOLO:             'solo',
  GROWTH:           'growth',
  TEAM:             'team',
  ENTERPRISE:       'enterprise',
  ENTERPRISE_PLUS:  'enterprise_plus',
};

export const PAID_PLAN_KEYS = ['SOLO', 'GROWTH', 'TEAM', 'ENTERPRISE'] as const;
export type PaidPlanKey = typeof PAID_PLAN_KEYS[number];
```

- [ ] **Step 2: Commit**

```bash
git add server/src/lib/plans.ts
git commit -m "feat: add shared server plan constants (MEMBER_LIMITS, PLAN_TO_TIER)"
```

---

## Task 3: server/src/services/stripeService.ts

**What changes:**
- `PRICE_IDS`: add GROWTH and ENTERPRISE keys; env var names renamed/expanded
- `createCheckoutSession` plan type: expand from `'SOLO' | 'TEAM'` to all paid tiers
- `createPreAuthCheckoutSession`: parameter renamed from `tier` to `plan`; domain changes from `'growth' | 'team'` to `'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE'`; prices corrected ($15/$49/$99/$199); metadata key changes from `tier` to `plan`; product names use customer-facing names
- `getPreAuthSession`: returns `plan` field instead of `tier`

**Files:**
- Modify: `server/src/services/stripeService.ts`

- [ ] **Step 1: Replace the file**

```typescript
// server/src/services/stripeService.ts
import Stripe from 'stripe';
import { PrismaClient, Plan } from '@prisma/client';

const prisma = new PrismaClient();

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

// Price IDs must be created in the Stripe Dashboard (test then live).
// Used only by the post-auth upgrade flow (/api/billing/checkout).
export const PRICE_IDS: Record<string, string> = {
  SOLO:       process.env.STRIPE_SOLO_PRICE_ID!,
  GROWTH:     process.env.STRIPE_GROWTH_PRICE_ID!,
  TEAM:       process.env.STRIPE_TEAM_PRICE_ID!,
  ENTERPRISE: process.env.STRIPE_ENTERPRISE_PRICE_ID!,
};

// Inline amounts used by the pre-auth flow (new company creation).
// Keeping these in code avoids requiring Stripe Dashboard setup before
// the pre-auth checkout can work.
const PRE_AUTH_PRICES: Record<string, { amount: number; name: string }> = {
  SOLO:       { amount: 1500,  name: 'Tenly Listen' },
  GROWTH:     { amount: 4900,  name: 'Tenly Align' },
  TEAM:       { amount: 9900,  name: 'Tenly Culture' },
  ENTERPRISE: { amount: 19900, name: 'Tenly Elevate' },
};

export async function createCheckoutSession({
  companyId,
  plan,
  managerId,
  successUrl,
  cancelUrl,
}: {
  companyId: string;
  plan: 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE';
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
    const customer = await stripe.customers.create({
      metadata: { companyId, managerId },
    });
    customerId = customer.id;
    await prisma.company.update({
      where: { id: companyId },
      data: { stripe_customer_id: customerId },
    });
  }

  const session = await stripe.checkout.sessions.create({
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
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch (err) {
    throw new Error(`Webhook signature verification failed: ${err}`);
  }

  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'customer.subscription.updated'
  ) {
    const obj = event.data.object as Record<string, any>;
    const metadata: Record<string, string> = obj.metadata ?? {};
    const companyId = metadata.companyId;
    const plan = metadata.plan as Plan | undefined;

    if (companyId && plan && Object.values(Plan).includes(plan)) {
      const subscriptionId: string =
        event.type === 'checkout.session.completed'
          ? String(obj.subscription)
          : String(obj.id);

      await prisma.company.update({
        where: { id: companyId },
        data: { plan, stripe_subscription_id: subscriptionId },
      });
      console.log(`[Stripe] Company ${companyId} upgraded to ${plan}`);
    }
  }

  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Record<string, any>;
    const companyId: string | undefined = (sub.metadata as Record<string, string>)?.companyId;
    if (companyId) {
      await prisma.company.update({
        where: { id: companyId },
        data: { plan: Plan.FREE, stripe_subscription_id: null },
      });
      console.log(`[Stripe] Company ${companyId} downgraded to FREE`);
    }
  }

  return { received: true };
}

export async function createPreAuthCheckoutSession({
  plan,
  origin,
}: {
  plan: 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE';
  origin: string;
}) {
  const { amount, name } = PRE_AUTH_PRICES[plan];

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [
      {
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
    metadata: { plan },   // key is 'plan', value is uppercase Plan enum ('GROWTH' etc.)
  });

  return session;
}

export async function getPreAuthSession(sessionId: string) {
  const session = await stripe.checkout.sessions.retrieve(sessionId);

  const meta = session.metadata ?? {};
  const customerEmail =
    session.customer_details?.email ??
    session.customer_email ??
    '';

  return {
    plan: meta.plan ?? '',       // was 'tier' — now 'plan'
    customerEmail,
    paid: session.payment_status === 'paid',
  };
}
```

- [ ] **Step 2: Commit**

```bash
git add server/src/services/stripeService.ts
git commit -m "feat: expand PRICE_IDS to all paid tiers; fix pre-auth plan names and prices"
```

---

## Task 4: server/src/controllers/billingController.ts

**What changes:**
- Remove local `FREE_MEMBER_LIMIT = 4`; import `MEMBER_LIMITS` from `../lib/plans.js`
- `getPlanStatus`: return correct `memberLimit` for every plan (not just FREE)
- `createCheckout`: accept all 4 paid plans (not just SOLO/TEAM)

**Files:**
- Modify: `server/src/controllers/billingController.ts`

- [ ] **Step 1: Replace the file**

```typescript
// server/src/controllers/billingController.ts
import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../types/index.js';
import { createCheckoutSession } from '../services/stripeService.js';
import { MEMBER_LIMITS, PAID_PLAN_KEYS, PaidPlanKey } from '../lib/plans.js';

const prisma = new PrismaClient();

export async function getPlanStatus(req: AuthRequest, res: Response): Promise<void> {
  try {
    const company = await prisma.company.findUnique({
      where: { id: req.user!.companyId },
      select: { plan: true, tier: true },
    });
    if (!company) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    res.json({
      plan: company.plan,
      tier: company.tier,
      memberLimit: MEMBER_LIMITS[company.plan] ?? null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to get plan status' });
  }
}

export async function createCheckout(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { plan } = req.body as { plan: PaidPlanKey };
    if (!PAID_PLAN_KEYS.includes(plan)) {
      res.status(400).json({ error: `Invalid plan. Must be one of: ${PAID_PLAN_KEYS.join(', ')}` });
      return;
    }

    const origin = req.headers.origin ?? process.env.CLIENT_URL ?? 'https://tenly-five.vercel.app';

    const session = await createCheckoutSession({
      companyId: req.user!.companyId,
      plan,
      managerId: req.user!.userId,
      successUrl: `${origin}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${origin}/roster`,
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add server/src/controllers/billingController.ts
git commit -m "fix: use MEMBER_LIMITS from lib/plans; expand checkout to all paid tiers"
```

---

## Task 5: server/src/controllers/memberController.ts

**What changes:**
- Remove local `FREE_MEMBER_LIMIT = 4`; import `MEMBER_LIMITS` from lib
- Enforce limits for ALL plan tiers (not just FREE)
- Count members company-wide (not just per-team) — matches the brief's per-company limits

**Files:**
- Modify: `server/src/controllers/memberController.ts`

- [ ] **Step 1: Replace the file**

```typescript
// server/src/controllers/memberController.ts
import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../types/index.js';
import { MEMBER_LIMITS } from '../lib/plans.js';

const prisma = new PrismaClient();

export async function addMember(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { teamId } = req.params;
    const { name, email } = req.body;

    const team = await prisma.team.findFirst({
      where: { id: teamId, manager_id: req.user!.userId },
      include: { company: true },
    });
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }

    const limit = MEMBER_LIMITS[team.company.plan];
    if (limit !== null) {
      // Count all active members across the company (limits are per-company)
      const activeCount = await prisma.teamMember.count({
        where: {
          team: { company_id: team.company.id },
          archived_at: null,
        },
      });
      if (activeCount >= limit) {
        res.status(403).json({
          error: 'UPGRADE_REQUIRED',
          message: `Your plan supports up to ${limit} members. Upgrade to add more.`,
          limit,
          current: activeCount,
        });
        return;
      }
    }

    const member = await prisma.teamMember.create({
      data: { team_id: teamId, name, email },
    });
    res.status(201).json({ member });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add member' });
  }
}

export async function archiveMember(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { memberId } = req.params;

    const member = await prisma.teamMember.findFirst({
      where: { id: memberId },
      include: { team: true },
    });
    if (!member || member.team.manager_id !== req.user!.userId) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }

    const updated = await prisma.teamMember.update({
      where: { id: memberId },
      data: { archived_at: new Date() },
    });
    res.json({ member: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to archive member' });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add server/src/controllers/memberController.ts
git commit -m "fix: enforce member limits for all plan tiers, company-wide"
```

---

## Task 6: server/src/controllers/authController.ts

**What changes:**
- `mapStripeTierToDb` was mapping `'growth' → TEAM` and `'team' → ENTERPRISE` — completely wrong
- Rename to `mapPlanToDb`; fix mappings using `PLAN_TO_TIER` from lib
- Change `session.metadata?.tier` to `session.metadata?.plan` (metadata key changed in Task 3)

**Files:**
- Modify: `server/src/controllers/authController.ts` (lines 66–70 and line 82 only)

- [ ] **Step 1: Replace `mapStripeTierToDb` function and its call site**

Replace lines 66–70:
```typescript
// OLD — WRONG:
function mapStripeTierToDb(metaTier: string): { tier: Tier; plan: Plan } {
  if (metaTier === 'growth') return { tier: Tier.team, plan: Plan.TEAM };
  if (metaTier === 'team') return { tier: Tier.enterprise, plan: Plan.ENTERPRISE };
  return { tier: Tier.free, plan: Plan.FREE };
}
```

Replace with:
```typescript
import { PLAN_TO_TIER } from '../lib/plans.js';

function mapPlanToDb(metaPlan: string): { tier: Tier; plan: Plan } {
  const validPlans: Plan[] = [Plan.SOLO, Plan.GROWTH, Plan.TEAM, Plan.ENTERPRISE];
  const p = validPlans.find(v => v === metaPlan);
  if (!p) return { tier: Tier.free, plan: Plan.FREE };
  return { tier: PLAN_TO_TIER[p] as Tier, plan: p };
}
```

Replace line 82:
```typescript
// OLD:
const metaTier = session.metadata?.tier ?? '';
const { tier, plan } = mapStripeTierToDb(metaTier);

// NEW:
const metaPlan = session.metadata?.plan ?? '';
const { tier, plan } = mapPlanToDb(metaPlan);
```

Also add the import for `PLAN_TO_TIER` at the top of the file (alongside existing imports).

- [ ] **Step 2: Commit**

```bash
git add server/src/controllers/authController.ts
git commit -m "fix: correct mapPlanToDb — was silently assigning wrong plans on creator registration"
```

---

## Task 7: server/src/controllers/stripeController.ts

**What changes:**
- `createPreAuthCheckout` accepted `{ tier: 'growth' | 'team' }` — now accepts `{ plan: 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE' }`
- `getSession` returns `plan` field (was `tier`) — mirrors the `getPreAuthSession` change in Task 3

**Files:**
- Modify: `server/src/controllers/stripeController.ts`

- [ ] **Step 1: Replace the file**

```typescript
// server/src/controllers/stripeController.ts
import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  stripe,
  createPreAuthCheckoutSession,
  getPreAuthSession,
} from '../services/stripeService.js';
import { PAID_PLAN_KEYS, PaidPlanKey } from '../lib/plans.js';

const prisma = new PrismaClient();

export async function createPreAuthCheckout(req: Request, res: Response): Promise<void> {
  try {
    const { plan } = req.body as { plan: string };

    if (!PAID_PLAN_KEYS.includes(plan as PaidPlanKey)) {
      res.status(400).json({
        error: `plan must be one of: ${PAID_PLAN_KEYS.join(', ')}`,
      });
      return;
    }

    const origin =
      req.headers.origin ??
      process.env.CLIENT_URL ??
      'https://tenly-five.vercel.app';

    const session = await createPreAuthCheckoutSession({
      plan: plan as PaidPlanKey,
      origin,
    });

    if (!session.url) {
      res.status(500).json({ error: 'Stripe did not return a redirect URL' });
      return;
    }
    res.json({ url: session.url });
  } catch (err) {
    console.error('[createPreAuthCheckout]', err);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
}

export async function getSession(req: Request, res: Response): Promise<void> {
  try {
    const { sessionId } = req.params;
    if (!/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID format' });
      return;
    }
    const data = await getPreAuthSession(sessionId);
    res.json(data);
  } catch (err) {
    console.error('[getSession]', err);
    res.status(500).json({ error: 'Failed to retrieve session' });
  }
}

export async function handlePreAuthWebhook(req: Request, res: Response): Promise<void> {
  const sig = req.headers['stripe-signature'] as string;
  if (!sig) {
    res.status(400).json({ error: 'Missing stripe-signature header' });
    return;
  }

  let event: any;
  try {
    event = stripe.webhooks.constructEvent(
      req.body as Buffer,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (err: any) {
    console.error('[Stripe pre-auth webhook] Signature verification failed:', err.message);
    res.status(400).json({ error: 'Webhook signature verification failed' });
    return;
  }

  if (event.type === 'checkout.session.completed') {
    const sess = event.data.object as any;
    const email: string | undefined =
      sess.customer_details?.email ?? sess.customer_email;

    if (email) {
      try {
        const user = await prisma.user.findUnique({ where: { email } });
        if (user) {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              stripe_customer_id: String(sess.customer),
              stripe_subscription_id: String(sess.subscription),
            },
          });
          console.log(`[Stripe pre-auth webhook] Updated stripe fields for ${email}`);
        } else {
          console.log(
            `[Stripe pre-auth webhook] No user found for ${email} — will hydrate at registration`
          );
        }
      } catch (dbErr) {
        console.error('[Stripe pre-auth webhook] DB error during user hydration:', dbErr);
      }
    }
  }

  res.json({ received: true });
}
```

- [ ] **Step 2: Commit**

```bash
git add server/src/controllers/stripeController.ts
git commit -m "fix: pre-auth checkout accepts plan enum values; aligns with stripeService changes"
```

---

## Task 8: server/src/routes/billing.ts

**What changes:**
- `createCheckout` currently requires `requireRole('manager')` — creators are founding managers and should also be able to upgrade their company subscription

**Files:**
- Modify: `server/src/routes/billing.ts`

- [ ] **Step 1: Replace the file**

```typescript
// server/src/routes/billing.ts
import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getPlanStatus, createCheckout } from '../controllers/billingController.js';
import { handleWebhook } from '../services/stripeService.js';

const router = Router();

router.get('/plan', requireAuth, getPlanStatus);

// Creators are company founders; they also need to upgrade subscriptions
router.post('/checkout', requireAuth, requireRole('manager', 'creator'), createCheckout);

router.post(
  '/webhook',
  async (req: Request, res: Response) => {
    const sig = req.headers['stripe-signature'] as string;
    if (!sig) {
      res.status(400).json({ error: 'Missing stripe-signature header' });
      return;
    }
    try {
      const result = await handleWebhook(req.body as Buffer, sig);
      res.json(result);
    } catch (err: any) {
      console.error('[Stripe webhook error]', err.message);
      res.status(400).json({ error: err.message });
    }
  }
);

export default router;
```

- [ ] **Step 2: Commit**

```bash
git add server/src/routes/billing.ts
git commit -m "fix: allow creator role to access billing checkout endpoint"
```

---

## Task 9: client/src/api/billing.ts

**What changes:**
- `Plan` union: add `GROWTH`, `ENTERPRISE_PLUS`; remove `COMPANY`
- `Tier` union: add `growth`, `enterprise_plus`
- `createCheckoutSession` param type: all 4 paid plans

**Files:**
- Modify: `client/src/api/billing.ts`

- [ ] **Step 1: Replace the file**

```typescript
// client/src/api/billing.ts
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
```

- [ ] **Step 2: Commit**

```bash
git add client/src/api/billing.ts
git commit -m "fix: update Plan/Tier types; expand createCheckoutSession to all paid tiers"
```

---

## Task 10: client/src/api/stripe.ts

**What changes:**
- Rename `PreAuthTier` → `PreAuthPlan`; update domain from `'growth' | 'team'` to all 4 paid plans
- `PreAuthSession`: rename `tier` field to `plan` (mirrors server change)
- `createPreAuthCheckoutSession` param renamed

**Files:**
- Modify: `client/src/api/stripe.ts`

- [ ] **Step 1: Replace the file**

```typescript
// client/src/api/stripe.ts
import api from './client';

export type PreAuthPlan = 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE';

export interface PreAuthSession {
  plan: string;           // uppercase Plan enum value ('GROWTH', 'TEAM', etc.)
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
```

- [ ] **Step 2: Commit**

```bash
git add client/src/api/stripe.ts
git commit -m "fix: rename PreAuthTier→PreAuthPlan; rename tier→plan in PreAuthSession"
```

---

## Task 11: client/src/lib/plans.ts (new shared UI constants)

**Why:** SetupCompany and PlanModal both need the canonical tier data. One source of truth.

**Files:**
- Create: `client/src/lib/plans.ts`

- [ ] **Step 1: Create the file**

```typescript
// client/src/lib/plans.ts

export type PlanKey = 'FREE' | 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE' | 'ENTERPRISE_PLUS';
export type PaidPlanKey = 'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE';

export interface TierConfig {
  plan: PlanKey;
  customerName: string;
  priceDisplay: string;
  priceNote: string;
  memberLimit: number | null;
  features: readonly string[];
}

// Brand vocabulary: "picture" not "dashboard"; "story" not "history"; "signals" not "data"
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
    t.plan !== 'FREE' && t.plan !== 'ENTERPRISE_PLUS'
);

export const PLAN_COLORS: Record<PlanKey, { color: string; bg: string; border: string }> = {
  FREE:            { color: 'rgba(180,180,255,0.5)',  bg: 'rgba(180,180,255,0.08)', border: 'rgba(180,180,255,0.15)' },
  SOLO:            { color: '#A78BFA',                bg: 'rgba(124,111,247,0.12)', border: 'rgba(124,111,247,0.3)'  },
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
```

- [ ] **Step 2: Commit**

```bash
git add client/src/lib/plans.ts
git commit -m "feat: add shared client plan constants (TIERS, PLAN_COLORS, MEMBER_LIMITS)"
```

---

## Task 12: client/src/pages/SetupCompany.tsx

**What changes:**
- TIERS array: replace hardcoded 2-item array with all 4 paid tiers imported from `lib/plans`
- ENTERPRISE_PLUS: non-selectable "Contact us" card at the bottom
- Layout: switch from 2-col grid to a stacked list (more room for tier details)
- `PreAuthTier` import → `PreAuthPlan`; call site updated

**Files:**
- Modify: `client/src/pages/SetupCompany.tsx`

- [ ] **Step 1: Replace the file**

```tsx
// client/src/pages/SetupCompany.tsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { theme } from '../lib/theme';
import { createPreAuthCheckoutSession, PreAuthPlan } from '../api/stripe';
import { PAID_TIERS, TIERS } from '../lib/plans';

const architectTier = TIERS.find(t => t.plan === 'ENTERPRISE_PLUS')!;

export default function SetupCompany() {
  const navigate = useNavigate();
  const [selectedPlan, setSelectedPlan] = useState<PreAuthPlan>('GROWTH');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleContinue() {
    setError('');
    setLoading(true);
    try {
      const { url } = await createPreAuthCheckoutSession(selectedPlan);
      window.location.href = url;
    } catch {
      setError('Failed to start checkout. Please try again.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12" style={{ background: theme.bg }}>
      <div className="w-full max-w-lg">

        <div className="text-center mb-8">
          <button
            onClick={() => navigate('/login')}
            className="text-xs mb-4 inline-block"
            style={{ color: theme.textMute }}
          >
            ← Back to sign in
          </button>
          <h1 className="text-4xl font-black tracking-tight mb-1" style={{ color: theme.accentLt }}>tenly</h1>
          <p className="text-sm" style={{ color: theme.textMid }}>Choose a plan to get started.</p>
        </div>

        <div className="space-y-2 mb-6">
          {PAID_TIERS.map(tier => {
            const selected = selectedPlan === tier.plan;
            return (
              <button
                key={tier.plan}
                onClick={() => setSelectedPlan(tier.plan as PreAuthPlan)}
                className="w-full text-left rounded-2xl p-4 transition-all"
                style={{
                  backgroundColor: theme.surface,
                  border: `2px solid ${selected ? theme.accent : theme.border}`,
                  boxShadow: selected ? `0 0 20px ${theme.accent}30` : 'none',
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-bold uppercase tracking-widest"
                     style={{ color: selected ? theme.accentLt : theme.textMute }}>
                    {tier.customerName}
                  </p>
                  <div className="flex items-baseline gap-0.5">
                    <span className="text-xl font-black text-white">{tier.priceDisplay}</span>
                    <span className="text-xs" style={{ color: theme.textMid }}>{tier.priceNote}</span>
                  </div>
                </div>
                <p className="text-xs mb-2" style={{ color: theme.textMute }}>
                  Up to {tier.memberLimit} members
                </p>
                <div className="flex flex-wrap gap-x-3">
                  {tier.features.map(f => (
                    <span key={f} className="text-xs" style={{ color: theme.textMid }}>
                      ✓ {f}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}

          {/* Architect — contact only, not selectable */}
          <a
            href="mailto:hello@tenly.app?subject=Architect%20plan%20inquiry"
            className="w-full text-left rounded-2xl p-4 flex items-center justify-between transition-all block"
            style={{ backgroundColor: theme.surface, border: `2px solid ${theme.border}` }}
          >
            <div>
              <p className="text-xs font-bold uppercase tracking-widest mb-0.5"
                 style={{ color: theme.textMute }}>
                {architectTier.customerName}
              </p>
              <p className="text-xs" style={{ color: theme.textMute }}>500+ members · Custom contract</p>
            </div>
            <span className="text-xs font-semibold" style={{ color: theme.accentLt }}>
              Contact us →
            </span>
          </a>
        </div>

        {error && (
          <p className="text-sm px-3 py-2 rounded-xl mb-3"
             style={{ color: '#EF4444', backgroundColor: theme.card, border: `1px solid rgba(239,68,68,0.2)` }}>
            {error}
          </p>
        )}

        <button
          onClick={handleContinue}
          disabled={loading}
          className="w-full py-2.5 rounded-xl font-semibold text-sm transition disabled:opacity-50"
          style={{ backgroundColor: theme.accent, color: '#FFFFFF' }}
        >
          {loading ? 'Redirecting to payment…' : 'Continue to Payment →'}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add client/src/pages/SetupCompany.tsx
git commit -m "fix: SetupCompany shows all 4 paid tiers with correct names and prices"
```

---

## Task 13: client/src/components/PlanModal.tsx

**What changes:**
- `PLAN_CONFIG`: replace hardcoded map with `PLAN_COLORS` from `lib/plans`
- Manager tiers: replace hardcoded 2-item array with all TIERS from lib
- `CreatorPlanView`: remove broken `isGrowth = tier === 'team'` logic; use unified tier lookup
- `handleUpgrade`: type broadened to `PaidPlan`; `loading` state type updated
- `COMPANY` removed from all references

**Files:**
- Modify: `client/src/components/PlanModal.tsx`

- [ ] **Step 1: Replace the file**

```tsx
// client/src/components/PlanModal.tsx
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getPlanStatus, createCheckoutSession, PaidPlan } from '../api/billing';
import { TIERS, PLAN_COLORS, type PlanKey } from '../lib/plans';

const APP_VERSION = '1.0.3';

interface Props {
  onClose: () => void;
}

export default function PlanModal({ onClose }: Props) {
  const [loading, setLoading] = useState<PaidPlan | null>(null);

  const { data: planStatus } = useQuery({
    queryKey: ['plan-status'],
    queryFn: getPlanStatus,
  });

  const currentPlan = (planStatus?.plan ?? 'FREE') as PlanKey;

  // Index of the current plan in the TIERS array — used to determine upgrade vs current vs lower
  const currentIdx = TIERS.findIndex(t => t.plan === currentPlan);

  async function handleUpgrade(plan: PaidPlan) {
    setLoading(plan);
    try {
      const { url } = await createCheckoutSession(plan);
      window.location.href = url;
    } catch {
      setLoading(null);
      alert('Something went wrong. Please try again.');
    }
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/70 z-50" onClick={onClose} />

      <div className="fixed z-50 inset-x-0 bottom-0 sm:inset-0 sm:flex sm:items-center sm:justify-center sm:p-4">
        <div className="bg-[#13132A] border border-[rgba(124,111,247,0.2)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto">

          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-white">Your plan</h3>
              <p className="text-xs text-[rgba(180,180,255,0.35)] mt-0.5">v{APP_VERSION}</p>
            </div>
            <button
              onClick={onClose}
              className="text-[rgba(180,180,255,0.35)] hover:text-white transition text-xl leading-none"
            >
              ×
            </button>
          </div>

          <div className="space-y-2">
            {TIERS.map((tier, idx) => {
              const colors = PLAN_COLORS[tier.plan];
              const isCurrent = tier.plan === currentPlan;
              const isUpgrade = idx > currentIdx && tier.plan !== 'ENTERPRISE_PLUS';
              const isArchitect = tier.plan === 'ENTERPRISE_PLUS';

              return (
                <div
                  key={tier.plan}
                  className="rounded-xl p-4 space-y-2 transition"
                  style={{
                    border: `1px solid ${isCurrent ? colors.border : 'rgba(124,111,247,0.1)'}`,
                    background: isCurrent ? colors.bg : 'transparent',
                    opacity: idx < currentIdx ? 0.4 : 1,
                  }}
                >
                  <div className="flex items-start justify-between">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold" style={{ color: colors.color }}>
                          {tier.customerName}
                        </span>
                        {isCurrent && (
                          <span
                            className="text-xs px-1.5 py-0.5 rounded-md font-semibold"
                            style={{ background: colors.bg, color: colors.color, border: `1px solid ${colors.border}` }}
                          >
                            Current
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[rgba(180,180,255,0.4)]">
                        {tier.memberLimit ? `Up to ${tier.memberLimit} members` : '500+ members'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-black text-white">{tier.priceDisplay}</span>
                      {tier.priceNote && (
                        <span className="text-xs text-[rgba(180,180,255,0.35)]">{tier.priceNote}</span>
                      )}
                    </div>
                  </div>

                  {isUpgrade && (
                    <button
                      onClick={() => handleUpgrade(tier.plan as PaidPlan)}
                      disabled={loading !== null}
                      className="w-full py-2 text-sm font-bold rounded-xl disabled:opacity-40 transition"
                      style={{ background: '#fff', color: '#000' }}
                    >
                      {loading === tier.plan ? 'Redirecting…' : `Upgrade to ${tier.customerName}`}
                    </button>
                  )}

                  {isArchitect && (
                    <a
                      href="mailto:hello@tenly.app?subject=Architect%20plan%20inquiry"
                      className="block w-full py-2 text-sm font-bold rounded-xl text-center transition"
                      style={{ border: `1px solid ${colors.border}`, color: colors.color }}
                    >
                      Contact us →
                    </a>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-center text-[rgba(180,180,255,0.2)]">
            Powered by Stripe · Cancel anytime
          </p>
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add client/src/components/PlanModal.tsx
git commit -m "fix: PlanModal uses canonical TIERS; removes COMPANY; fixes creator tier mapping"
```

---

## Task 14: client/src/components/UpgradeModal.tsx

**What changes:**
- Header copy: "Free plan supports up to 4 team members" → 5
- Solo plan: price $12 → $15; "Unlimited team members" → "Up to 25 members"
- Team plan removed; replace with GROWTH at $49/75 members
- `loading` state type updated to `PaidPlan | null`
- Both options call `createCheckoutSession` with correct plan keys

**Files:**
- Modify: `client/src/components/UpgradeModal.tsx`

- [ ] **Step 1: Replace the file**

```tsx
// client/src/components/UpgradeModal.tsx
import { useState } from 'react';
import { createCheckoutSession, PaidPlan } from '../api/billing';

interface Props {
  onClose: () => void;
}

export default function UpgradeModal({ onClose }: Props) {
  const [loading, setLoading] = useState<PaidPlan | null>(null);

  async function handleUpgrade(plan: PaidPlan) {
    setLoading(plan);
    try {
      const { url } = await createCheckoutSession(plan);
      window.location.href = url;
    } catch {
      setLoading(null);
      alert('Something went wrong. Please try again.');
    }
  }

  return (
    <div className="fixed inset-0 bg-black/80 flex items-end sm:items-center justify-center z-50 p-4">
      <div className="bg-[#13132A] border border-[rgba(124,111,247,0.2)] rounded-2xl w-full max-w-sm p-6 space-y-5">

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-white">Your team is growing.</h3>
            <button
              onClick={onClose}
              className="text-[rgba(180,180,255,0.35)] hover:text-white transition text-lg leading-none"
            >
              ×
            </button>
          </div>
          <p className="text-sm text-[rgba(180,180,255,0.5)]">
            Connect plan supports up to 5 members. Upgrade to add more.
          </p>
        </div>

        <div className="space-y-3">

          {/* Listen — $15/mo, 25 members */}
          <div className="border border-[rgba(124,111,247,0.25)] rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-white">Listen</p>
                <p className="text-xs text-[rgba(180,180,255,0.4)]">Up to 25 members · Full story</p>
              </div>
              <p className="text-lg font-black text-white">
                $15<span className="text-xs font-normal text-[rgba(180,180,255,0.4)]">/mo</span>
              </p>
            </div>
            <button
              onClick={() => handleUpgrade('SOLO')}
              disabled={loading !== null}
              className="w-full py-2.5 text-sm bg-white text-black font-bold rounded-xl hover:bg-zinc-200 disabled:opacity-40 transition"
            >
              {loading === 'SOLO' ? 'Redirecting…' : 'Upgrade to Listen'}
            </button>
          </div>

          {/* Align — $49/mo, 75 members */}
          <div className="border border-[rgba(124,111,247,0.12)] rounded-xl p-4 space-y-2 opacity-80">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-white">Align</p>
                <p className="text-xs text-[rgba(180,180,255,0.4)]">Up to 75 members · All pictures</p>
              </div>
              <p className="text-lg font-black text-white">
                $49<span className="text-xs font-normal text-[rgba(180,180,255,0.4)]">/mo</span>
              </p>
            </div>
            <button
              onClick={() => handleUpgrade('GROWTH')}
              disabled={loading !== null}
              className="w-full py-2.5 text-sm border border-[rgba(124,111,247,0.2)] text-[rgba(180,180,255,0.6)] font-semibold rounded-xl hover:border-zinc-500 hover:text-white disabled:opacity-40 transition"
            >
              {loading === 'GROWTH' ? 'Redirecting…' : 'Upgrade to Align'}
            </button>
          </div>
        </div>

        <p className="text-xs text-center text-[rgba(180,180,255,0.25)]">
          Powered by Stripe · Cancel anytime
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add client/src/components/UpgradeModal.tsx
git commit -m "fix: UpgradeModal shows correct prices ($15 Listen, $49 Align); fixes member count (5)"
```

---

## Task 15: server/render.yaml — add Stripe env var entries

**What changes:**
- Add all 6 Stripe env var entries (keys only; values are set in the Render Dashboard, never committed)

**Files:**
- Modify: `server/render.yaml`

- [ ] **Step 1: Replace the file**

```yaml
services:
  - type: web
    name: tenly-api
    runtime: node
    rootDir: server
    buildCommand: npm install --include=dev && npx prisma generate && npm run build && npx tsc --esModuleInterop --skipLibCheck --resolveJsonModule --module commonjs --target ES2020 --outDir dist prisma/seed.ts
    startCommand: npx prisma db push --force-reset && node dist/seed.js && node dist/index.js
    envVars:
      - key: NODE_ENV
        value: production
      - key: DATABASE_URL
        sync: false
      - key: JWT_SECRET
        sync: false
      - key: JWT_REFRESH_SECRET
        sync: false
      - key: EMAIL_TRANSPORT
        value: console
      - key: CLIENT_URL
        sync: false
      - key: STRIPE_SECRET_KEY
        sync: false
      - key: STRIPE_WEBHOOK_SECRET
        sync: false
      - key: STRIPE_SOLO_PRICE_ID
        sync: false
      - key: STRIPE_GROWTH_PRICE_ID
        sync: false
      - key: STRIPE_TEAM_PRICE_ID
        sync: false
      - key: STRIPE_ENTERPRISE_PRICE_ID
        sync: false
```

- [ ] **Step 2: Commit**

```bash
git add server/render.yaml
git commit -m "chore: add Stripe env var entries to render.yaml"
```

---

## Task 16: Env var reference — what to fill in

This is not a code change. Fill these into `server/.env` (local testing) and the Render Dashboard (production). **Never commit real key values.**

### Immediate (needed before any checkout works)

| Variable | Value | Where to get it |
|---|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_51...` | Stripe Dashboard → Developers → API keys |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` | Either: `stripe listen --forward-to localhost:3001/api/stripe/webhook` (local), or Stripe Dashboard → Webhooks → your endpoint (Render URL) |

### Needed before post-auth upgrade works (`/api/billing/checkout`)

Create these Prices in Stripe Dashboard → Products. For each: create a Product, add a recurring monthly Price.

| Variable | Stripe Product | Monthly Price |
|---|---|---|
| `STRIPE_SOLO_PRICE_ID` | Tenly Listen | $15.00/month |
| `STRIPE_GROWTH_PRICE_ID` | Tenly Align | $49.00/month |
| `STRIPE_TEAM_PRICE_ID` | Tenly Culture | $99.00/month |
| `STRIPE_ENTERPRISE_PRICE_ID` | Tenly Elevate | $199.00/month |

Values look like `price_1ABC...`. Set them in `server/.env`:

```bash
STRIPE_SECRET_KEY=sk_test_51...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_SOLO_PRICE_ID=price_...
STRIPE_GROWTH_PRICE_ID=price_...
STRIPE_TEAM_PRICE_ID=price_...
STRIPE_ENTERPRISE_PRICE_ID=price_...
```

### For production (Render Dashboard → tenly-api → Environment)

Same variable names; values are `sk_live_...` and the live `price_...` IDs from your live-mode Stripe account.

---

## Self-Review

**Spec coverage check:**

1. ✅ Prisma Plan enum: COMPANY removed, GROWTH added, ENTERPRISE_PLUS added (Task 1)
2. ✅ Migration is safe on live DB: only `ADD VALUE IF NOT EXISTS` + `UPDATE WHERE plan='COMPANY'` (Task 1)
3. ✅ Every plan name/price reference updated (Tasks 2–14)
4. ✅ `mapStripeTierToDb` bug fixed — was mapping 'growth'→TEAM, 'team'→ENTERPRISE (Task 6)
5. ✅ `FREE_MEMBER_LIMIT = 4` fixed to 5, deduplicated (Tasks 2, 4, 5)
6. ✅ Member limit now enforced for all tiers, not just FREE (Task 5)
7. ✅ Member limit is now company-wide, not per-team (Task 5)
8. ✅ Post-auth billing checkout expanded from 2 plans to 4 (Tasks 3, 4, 8, 9)
9. ✅ Pre-auth checkout expanded from 2 tiers to 4, with correct prices (Tasks 3, 7, 10, 12)
10. ✅ `STRIPE_SOLO_PRICE_ID` and `STRIPE_TEAM_PRICE_ID` renamed and expanded to 4 vars (Task 3)
11. ✅ Creator role can now access billing checkout (Task 8)
12. ✅ UpgradeModal prices corrected ($15, $49); member count corrected (5) (Task 14)
13. ✅ PlanModal unified view; COMPANY removed; CreatorPlanView broken logic removed (Task 13)
14. ✅ SetupCompany shows all 4 paid tiers with correct names and Tenly brand language (Task 12)
15. ✅ render.yaml updated with all 6 Stripe env entries (Task 15)
16. ✅ Env var reference table covers everything needed for test and production (Task 16)

**Placeholder scan:** None found.

**Type consistency check:**
- `PaidPlan` / `PaidPlanKey` = `'SOLO' | 'GROWTH' | 'TEAM' | 'ENTERPRISE'` — consistent across server lib, billing controller, stripe service, client API, and UI components.
- `PreAuthPlan` = same 4 values — consistent between `client/src/api/stripe.ts` and `SetupCompany.tsx`.
- Metadata key `plan` (uppercase value) — consistent between `stripeService.ts` (write) and `authController.ts` (read).
- `MEMBER_LIMITS` keyed by the same strings as Prisma `Plan` enum — consistent between server lib (enforced in memberController) and client lib (displayed in PlanModal).
