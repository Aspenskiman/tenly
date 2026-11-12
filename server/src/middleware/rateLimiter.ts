import rateLimit from 'express-rate-limit';

const FIFTEEN_MIN = 15 * 60 * 1000;
const message = { error: 'Too many requests. Please try again later.' };

function limiter(max: number, windowMs = FIFTEEN_MIN) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message,
    // Tests send X-Forwarded-For; app.set('trust proxy', 1) makes req.ip honour it.
  });
}

// Credential guessing: 10 login attempts per IP per 15 min.
export const loginLimiter = limiter(10);
// Account creation: 5 per IP per 15 min.
export const registerLimiter = limiter(5);
// Refresh is called on every page load; generous but bounded.
export const refreshLimiter = limiter(60);
// Invite token lookup/acceptance: tokens are 256-bit, this only blunts scanning.
export const inviteLookupLimiter = limiter(30);
export const inviteAcceptLimiter = limiter(10);
// Sending invites (authenticated creators).
export const inviteCreateLimiter = limiter(20, 60 * 60 * 1000);
// Checkout session creation (unreachable while BILLING_ENABLED=false).
export const checkoutLimiter = limiter(10, 60 * 60 * 1000);
