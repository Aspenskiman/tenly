import { Router } from 'express';
import { handlePreAuthWebhook } from '../controllers/stripeController.js';

const router = Router();

// Retired: the pre-auth checkout and session lookup are no longer routed, so
// turning BILLING_ENABLED on for extra-member seats can't reopen them.

// Webhook — raw body (registered before express.json() in app.ts)
router.post('/webhook', handlePreAuthWebhook);

export default router;
