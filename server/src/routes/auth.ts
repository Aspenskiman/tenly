import { Router } from 'express';
import {
  register,
  registerCreator,
  login,
  logout,
  refresh,
  me,
  registerSchema,
  loginSchema,
  registerCreatorSchema,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireBillingEnabled } from '../middleware/billingEnabled.js';
import { validate } from '../middleware/validate.js';
import { loginLimiter, registerLimiter, refreshLimiter, checkoutLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.post('/register', registerLimiter, validate(registerSchema), register);
// Paid registration is part of the retired pre-auth checkout flow.
router.post('/register-creator', requireBillingEnabled, checkoutLimiter, validate(registerCreatorSchema), registerCreator);
router.post('/login', loginLimiter, validate(loginSchema), login);
router.post('/logout', requireAuth, logout);
router.post('/refresh', refreshLimiter, refresh);
router.get('/me', requireAuth, me);

export default router;
