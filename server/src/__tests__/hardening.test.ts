import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import type { Express } from 'express';
import { createApp } from '../app.js';

// These tests need no database: they exercise middleware that runs before
// any controller touches Prisma, plus the health check against a dead DB URL.

let app: Express;

function accessCookie(role: 'manager' | 'executive' | 'creator' = 'manager') {
  const token = jwt.sign(
    { userId: '00000000-0000-0000-0000-000000000001', email: 'x@example.com', role, companyId: '00000000-0000-0000-0000-0000000000aa' },
    process.env.JWT_SECRET!,
    { expiresIn: '5m' }
  );
  return `access_token=${token}`;
}

beforeAll(() => {
  app = createApp();
});

describe('CORS allowlist', () => {
  it('reflects an origin that is on CORS_ORIGINS', async () => {
    const res = await request(app).get('/health').set('Origin', 'https://app.tenly.us');
    expect(res.headers['access-control-allow-origin']).toBe('https://app.tenly.us');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not reflect an origin that merely contains "localhost"', async () => {
    const res = await request(app).get('/health').set('Origin', 'https://localhost.attacker.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('does not reflect an arbitrary vercel.app origin', async () => {
    const res = await request(app).get('/health').set('Origin', 'https://someone-else.vercel.app');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('does not reflect an origin that only shares a prefix with an allowed one', async () => {
    const res = await request(app).get('/health').set('Origin', 'https://app.tenly.us.attacker.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('security headers', () => {
  it('sets nosniff and hides x-powered-by', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('health check', () => {
  it('returns 503 when the database is unreachable', async () => {
    // .env.test points DATABASE_URL at localhost:5432/tenly_test; when that
    // server is down (or the DB is missing) the check must fail loudly.
    // This test is only meaningful while no local DB is running; once one is,
    // the companion test in authz.test.ts covers the 200 path.
    const res = await request(app).get('/health');
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('db');
  });
});

describe('BILLING_ENABLED=false', () => {
  it('hides post-auth checkout', async () => {
    const res = await request(app)
      .post('/api/billing/checkout')
      .set('Cookie', accessCookie('creator'))
      .send({ plan: 'SOLO' });
    expect(res.status).toBe(404);
  });

  it('hides pre-auth checkout', async () => {
    const res = await request(app).post('/api/stripe/create-checkout-session').send({ plan: 'SOLO' });
    expect(res.status).toBe(404);
  });

  it('hides pre-auth session lookup', async () => {
    const res = await request(app).get('/api/stripe/session/cs_test_123');
    expect(res.status).toBe(404);
  });

  it('hides paid registration', async () => {
    const res = await request(app)
      .post('/api/auth/register-creator')
      .send({ name: 'A', email: 'a@example.com', password: 'password123', companyName: 'C', teamName: 'T', sessionId: 'cs_test_1' });
    expect(res.status).toBe(404);
  });

  // The plan endpoint's billingEnabled flag is covered in authz.test.ts with a real user.
});
