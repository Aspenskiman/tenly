import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { inviteCreateLimiter, inviteLookupLimiter, inviteAcceptLimiter } from '../middleware/rateLimiter.js';
import {
  createInvite,
  getInvite,
  acceptInvite,
  createInviteSchema,
  acceptInviteSchema,
} from '../controllers/inviteController.js';

const router = Router();

router.post('/', requireAuth, requireRole('creator'), inviteCreateLimiter, validate(createInviteSchema), createInvite);
router.get('/:token', inviteLookupLimiter, getInvite);
router.post('/:token/accept', inviteAcceptLimiter, validate(acceptInviteSchema), acceptInvite);

export default router;
