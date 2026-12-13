import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireBillingEnabled } from '../middleware/billingEnabled.js';
import { checkoutLimiter } from '../middleware/rateLimiter.js';
import { getPlanStatus, getSeats, buySeats, startLicense, openPortal } from '../controllers/billingController.js';
import { handleWebhook, isStripeConfigured } from '../services/stripeService.js';

const router = Router();

router.get('/plan', requireAuth, getPlanStatus);

// The retired company-plan checkout (POST /checkout) is no longer routed.

// Leader license + extra team-member seats. GET works with billing off
// (reports no limit); paying and the billing portal exist only once
// BILLING_ENABLED=true.
const leader = [requireAuth, requireRole('manager', 'creator')] as const;
router.get('/seats', ...leader, getSeats);
router.post('/seats/checkout', requireBillingEnabled, checkoutLimiter, ...leader, buySeats);
router.post('/license/checkout', requireBillingEnabled, checkoutLimiter, ...leader, startLicense);
router.post('/portal', requireBillingEnabled, checkoutLimiter, ...leader, openPortal);

router.post(
  '/webhook',
  async (req: Request, res: Response) => {
    if (!isStripeConfigured()) {
      res.status(503).json({ error: 'Stripe is not configured' });
      return;
    }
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
