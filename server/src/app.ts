import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import authRoutes from './routes/auth.js';
import teamRoutes from './routes/teams.js';
import executiveRoutes from './routes/executive.js';
import billingRoutes from './routes/billing.js';
import stripeRoutes from './routes/stripe.js';
import inviteRoutes from './routes/invites.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { corsOrigins } from './lib/config.js';
import { prisma } from './lib/prisma.js';

export function createApp() {
  const app = express();

  // Render terminates TLS and proxies to us; rate limiting and secure
  // cookies need the real client IP and protocol.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      // API only: no HTML is served, so a strict default CSP is fine.
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );
  app.use(compression());

  const allowed = new Set(corsOrigins());
  app.use(
    cors({
      origin: (origin, cb) => {
        // No Origin header = same-origin or non-browser client; nothing to reflect.
        if (!origin) return cb(null, false);
        cb(null, allowed.has(origin));
      },
      credentials: true,
    })
  );

  // Raw body required for Stripe webhook signature verification.
  // IMPORTANT: both entries must precede express.json() below.
  app.use('/api/billing/webhook', express.raw({ type: 'application/json' }));
  app.use('/api/stripe/webhook', express.raw({ type: 'application/json' }));

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Health check: proves the process is up AND can reach the database.
  app.get('/health', async (_req, res) => {
    const timestamp = new Date().toISOString();
    try {
      await Promise.race([
        prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => setTimeout(() => reject(new Error('db timeout')), 2000)),
      ]);
      res.json({ status: 'ok', db: 'ok', timestamp });
    } catch {
      res.status(503).json({ status: 'degraded', db: 'unreachable', timestamp });
    }
  });

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/teams', teamRoutes);
  app.use('/api/company', executiveRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/stripe', stripeRoutes);
  app.use('/api/invites', inviteRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
