import { Router } from 'express';
import {
  register,
  login,
  logout,
  refresh,
  me,
  registerSchema,
  loginSchema,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginLimiter, registerLimiter, refreshLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.post('/register', registerLimiter, validate(registerSchema), register);
// Paid registration (register-creator) was part of the retired pre-auth
// checkout flow and is no longer routed.
router.post('/login', loginLimiter, validate(loginSchema), login);
router.post('/logout', requireAuth, logout);
router.post('/refresh', refreshLimiter, refresh);
router.get('/me', requireAuth, me);

export default router;
