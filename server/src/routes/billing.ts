import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireBillingEnabled } from '../middleware/billingEnabled.js';
import { checkoutLimiter } from '../middleware/rateLimiter.js';
import { getPlanStatus, createCheckout } from '../controllers/billingController.js';
import { handleWebhook, isStripeConfigured } from '../services/stripeService.js';

const router = Router();

router.get('/plan', requireAuth, getPlanStatus);

// Unreachable until BILLING_ENABLED=true (prompt 3 ships the new model).
router.post('/checkout', requireBillingEnabled, checkoutLimiter, requireAuth, requireRole('manager', 'creator'), createCheckout);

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
