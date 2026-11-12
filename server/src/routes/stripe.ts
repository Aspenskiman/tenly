import { Router } from 'express';
import {
  createPreAuthCheckout,
  getSession,
  handlePreAuthWebhook,
} from '../controllers/stripeController.js';
import { requireBillingEnabled } from '../middleware/billingEnabled.js';
import { checkoutLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// Pre-account checkout flow. Unreachable until BILLING_ENABLED=true; the
// locked pricing model has no pre-auth checkout, so this is expected to be
// removed rather than re-enabled.
router.post('/create-checkout-session', requireBillingEnabled, checkoutLimiter, createPreAuthCheckout);
router.get('/session/:sessionId', requireBillingEnabled, checkoutLimiter, getSession);

// Webhook — raw body (registered before express.json() in app.ts)
router.post('/webhook', handlePreAuthWebhook);

export default router;
