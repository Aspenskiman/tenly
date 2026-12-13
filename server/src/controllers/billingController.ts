import { Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { AuthRequest } from '../types/index.js';
import { createCheckoutSession } from '../services/stripeService.js';
import { MEMBER_LIMITS, PAID_PLAN_KEYS, PaidPlanKey } from '../lib/plans.js';
import { isBillingEnabled } from '../lib/config.js';
import { getSeatStatus } from '../services/seatService.js';
import { startOrExtend, createPortalSession, BillingError } from '../services/licenseBilling.js';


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
      billingEnabled: isBillingEnabled(),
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

// ── Extra team-member seats (locked pricing) ────────────────────────────────

export async function getSeats(req: AuthRequest, res: Response): Promise<void> {
  try {
    res.json(await getSeatStatus(req.user!.userId));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to get seat status' });
  }
}

// POST /seats/checkout  { seats >= 1 }  add paid extra team-member seats
// POST /license/checkout {}            start the $5.99 license (no extra seats)
async function checkout(req: AuthRequest, res: Response, seats: number): Promise<void> {
  try {
    const result = await startOrExtend(req.user!.userId, seats, String(req.body?.returnPath ?? '/roster'));
    res.json(result);
  } catch (err) {
    if (err instanceof BillingError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Could not start payment. Please try again.' });
  }
}

export async function buySeats(req: AuthRequest, res: Response): Promise<void> {
  const raw = req.body?.seats ?? 1;
  const seats = typeof raw === 'number' ? raw : NaN;
  if (!Number.isInteger(seats) || seats < 1) {
    res.status(400).json({ error: 'seats must be a whole number from 1 to 50' });
    return;
  }
  return checkout(req, res, seats);
}

export async function startLicense(req: AuthRequest, res: Response): Promise<void> {
  return checkout(req, res, 0);
}

export async function openPortal(req: AuthRequest, res: Response): Promise<void> {
  try {
    const url = await createPortalSession(req.user!.userId, String(req.body?.returnPath ?? '/roster'));
    res.json({ url });
  } catch (err) {
    if (err instanceof BillingError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Could not open billing. Please try again.' });
  }
}
