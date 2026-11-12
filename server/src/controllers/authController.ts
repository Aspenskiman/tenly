import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { Tier, Plan } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { getStripe } from '../services/stripeService.js';
import { AuthPayload, AuthRequest } from '../types/index.js';
import { PLAN_TO_TIER } from '../lib/plans.js';


const ACCESS_EXPIRES = '15m';
const REFRESH_EXPIRES_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Every new leader starts a 90-day free period (locked pricing, 2026-11-11).
export const FREE_PERIOD_DAYS = 90;
export function newTrial(): { trial_started_at: Date; trial_ends_at: Date } {
  const start = new Date();
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + FREE_PERIOD_DAYS);
  return { trial_started_at: start, trial_ends_at: end };
}

// Self-serve registration always creates a new company. Joining an existing
// company happens only through an invite (companyId is deliberately not
// accepted here: a known UUID must never be a way in).
export const registerSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  companyName: z.string().min(1).max(200).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const registerCreatorSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  password: z.string().min(8),
  companyName: z.string().min(1).max(200),
  teamName: z.string().min(1).max(200),
  sessionId: z.string().regex(/^cs_[a-zA-Z0-9_]+$/),
});

function makeAccessToken(payload: AuthPayload): string {
  return jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: ACCESS_EXPIRES });
}

function makeRefreshToken(payload: AuthPayload): string {
  return jwt.sign(payload, process.env.JWT_REFRESH_SECRET!, { expiresIn: '7d' });
}

function setTokenCookies(res: Response, accessToken: string, refreshToken: string) {
  res.cookie('access_token', accessToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: 15 * 60 * 1000, // 15 min
  });
  res.cookie('refresh_token', refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: REFRESH_EXPIRES_MS,
    path: '/api/auth/refresh',
  });
}

function clearTokenCookies(res: Response) {
  res.clearCookie('access_token');
  res.clearCookie('refresh_token', { path: '/api/auth/refresh' });
}

function mapPlanToDb(metaPlan: string): { tier: Tier; plan: Plan } {
  const validPlans: Plan[] = [Plan.SOLO, Plan.GROWTH, Plan.TEAM, Plan.ENTERPRISE];
  const p = validPlans.find(v => v === metaPlan);
  if (!p) return { tier: Tier.free, plan: Plan.FREE };
  return { tier: PLAN_TO_TIER[p] as Tier, plan: p };
}

export async function registerCreator(req: Request, res: Response): Promise<void> {
  try {
    const { name, email, password, companyName, teamName, sessionId } = req.body as z.infer<typeof registerCreatorSchema>;

    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      res.status(402).json({ error: 'Payment not completed' });
      return;
    }

    const metaPlan = session.metadata?.plan ?? '';
    const { tier, plan } = mapPlanToDb(metaPlan);

    const stripeCustomerId =
      typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null;
    const stripeSubscriptionId =
      typeof session.subscription === 'string' ? session.subscription : session.subscription?.id ?? null;

    // One payment creates one company. Without this check the same
    // session_id could be replayed to register more paid companies.
    if (stripeSubscriptionId) {
      const alreadyUsed = await prisma.company.findFirst({
        where: { stripe_subscription_id: stripeSubscriptionId },
      });
      if (alreadyUsed) {
        res.status(409).json({ error: 'This payment has already been used to create an account' });
        return;
      }
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    const password_hash = await bcrypt.hash(password, 10);

    const { company, user, team } = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          name: companyName,
          tier,
          plan,
          stripe_customer_id: stripeCustomerId,
          stripe_subscription_id: stripeSubscriptionId,
        },
      });

      const user = await tx.user.create({
        data: { company_id: company.id, name, email, password_hash, role: 'creator' },
      });

      await tx.company.update({
        where: { id: company.id },
        data: { created_by_user_id: user.id },
      });

      const team = await tx.team.create({
        data: {
          company_id: company.id,
          manager_id: user.id,
          created_by_user_id: user.id,
          name: teamName,
        },
      });

      return { company, user, team };
    });

    // Tag the subscription with the company so later webhook events
    // (plan change, cancellation) can find it.
    if (stripeSubscriptionId) {
      try {
        await getStripe().subscriptions.update(stripeSubscriptionId, {
          metadata: { companyId: company.id, plan },
        });
      } catch (err) {
        console.error('[registerCreator] Could not tag subscription with companyId:', err);
      }
    }

    const payload: AuthPayload = {
      userId: user.id,
      email: user.email,
      role: 'creator',
      companyId: company.id,
    };

    const accessToken = makeAccessToken(payload);
    const refreshToken = makeRefreshToken(payload);

    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await prisma.refreshToken.create({
      data: {
        user_id: user.id,
        token_hash: tokenHash,
        expires_at: new Date(Date.now() + REFRESH_EXPIRES_MS),
      },
    });

    setTokenCookies(res, accessToken, refreshToken);

    res.status(201).json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role, companyId: company.id, companyName: company.name },
      company: { id: company.id, name: company.name, tier, plan },
      team: { id: team.id, name: team.name },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Registration failed' });
  }
}

export async function register(req: Request, res: Response): Promise<void> {
  try {
    const { name, email, password, companyName } = req.body as z.infer<typeof registerSchema>;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    const password_hash = await bcrypt.hash(password, 10);

    // Create company + user + team + license atomically so no partial writes on failure
    const defaultName = companyName?.trim() || `${name}'s Team`;
    const result = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({ data: { name: defaultName } });
      const user = await tx.user.create({
        data: { company_id: company.id, name, email, password_hash, role: 'manager' },
      });
      await tx.team.create({
        data: { company_id: company.id, manager_id: user.id, created_by_user_id: user.id, name: defaultName },
      });
      await tx.license.create({ data: { owner_user_id: user.id, ...newTrial() } });
      return { companyId: company.id, userId: user.id };
    });
    const resolvedCompanyId = result.companyId;
    const userId = result.userId;

    const payload: AuthPayload = { userId, email, role: 'manager', companyId: resolvedCompanyId };
    const accessToken = makeAccessToken(payload);
    const refreshToken = makeRefreshToken(payload);
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await prisma.refreshToken.create({
      data: { user_id: userId, token_hash: tokenHash, expires_at: new Date(Date.now() + REFRESH_EXPIRES_MS) },
    });
    setTokenCookies(res, accessToken, refreshToken);

    res.status(201).json({
      user: { id: userId, name, email, role: 'manager', companyId: resolvedCompanyId },
    });
  } catch (err) {
    console.error('[register]', err);
    res.status(500).json({ error: 'Registration failed' });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  try {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const payload: AuthPayload = {
      userId: user.id,
      email: user.email,
      role: user.role as 'manager' | 'executive' | 'creator',
      companyId: user.company_id,
    };

    const accessToken = makeAccessToken(payload);
    const refreshToken = makeRefreshToken(payload);

    // Store refresh token hash
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await prisma.refreshToken.create({
      data: {
        user_id: user.id,
        token_hash: tokenHash,
        expires_at: new Date(Date.now() + REFRESH_EXPIRES_MS),
      },
    });

    setTokenCookies(res, accessToken, refreshToken);

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        companyId: user.company_id,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Login failed' });
  }
}

export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    const token = req.cookies?.refresh_token;
    if (!token) {
      res.status(401).json({ error: 'No refresh token' });
      return;
    }

    let payload: AuthPayload;
    try {
      payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET!) as AuthPayload;
    } catch {
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const stored = await prisma.refreshToken.findUnique({ where: { token_hash: tokenHash } });

    if (!stored || stored.expires_at < new Date()) {
      res.status(401).json({ error: 'Refresh token expired or revoked' });
      return;
    }

    // Rotate refresh token
    await prisma.refreshToken.delete({ where: { token_hash: tokenHash } });

    const newPayload: AuthPayload = {
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
      companyId: payload.companyId,
    };

    const newAccessToken = makeAccessToken(newPayload);
    const newRefreshToken = makeRefreshToken(newPayload);

    const newHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');
    await prisma.refreshToken.create({
      data: {
        user_id: payload.userId,
        token_hash: newHash,
        expires_at: new Date(Date.now() + REFRESH_EXPIRES_MS),
      },
    });

    setTokenCookies(res, newAccessToken, newRefreshToken);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Token refresh failed' });
  }
}

export async function logout(req: AuthRequest, res: Response): Promise<void> {
  try {
    const token = req.cookies?.refresh_token;
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await prisma.refreshToken.deleteMany({ where: { token_hash: tokenHash } });
    }
    clearTokenCookies(res);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Logout failed' });
  }
}

export async function me(req: AuthRequest, res: Response): Promise<void> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true, name: true, email: true, role: true, company_id: true,
        company: { select: { name: true } },
        license: { select: { trial_ends_at: true, billing_exempt: true, status: true } },
      },
    });
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        companyId: user.company_id,
        companyName: user.company.name,
        trialEndsAt: user.license?.trial_ends_at ?? null,
        billingExempt: user.license?.billing_exempt ?? false,
        licenseStatus: user.license?.status ?? null,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
}
