import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { assertBillingConfig } from '../lib/config.js';
import { getStripe } from '../services/stripeService.js';

// STRIPE_SECRET_KEY is optional while billing is off. The server must boot and
// serve every non-billing route without it; billing code must fail loudly,
// not crash the process, if it is ever reached without a key.

const saved = { key: process.env.STRIPE_SECRET_KEY, billing: process.env.BILLING_ENABLED };
afterEach(() => {
  if (saved.key === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = saved.key;
  process.env.BILLING_ENABLED = saved.billing;
});

describe('STRIPE_SECRET_KEY optional while BILLING_ENABLED=false', () => {
  it('app boots and serves /health with no Stripe key', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    process.env.BILLING_ENABLED = 'false';
    const app = createApp();
    const res = await request(app).get('/health');
    expect([200, 503]).toContain(res.status); // 503 only if the test DB is down
    expect(res.body).toHaveProperty('db');
  });

  it('assertBillingConfig passes with no key when billing is off', () => {
    delete process.env.STRIPE_SECRET_KEY;
    process.env.BILLING_ENABLED = 'false';
    expect(() => assertBillingConfig()).not.toThrow();
  });

  it('assertBillingConfig refuses to boot billing without a key', () => {
    delete process.env.STRIPE_SECRET_KEY;
    process.env.BILLING_ENABLED = 'true';
    expect(() => assertBillingConfig()).toThrow(/STRIPE_SECRET_KEY/);
  });

  it('getStripe throws a clear error instead of constructing a client with no key', () => {
    delete process.env.STRIPE_SECRET_KEY;
    expect(() => getStripe()).toThrow(/STRIPE_SECRET_KEY/);
  });

  it('webhook route answers 503 (not a crash) when Stripe is not configured', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const app = createApp();
    const res = await request(app)
      .post('/api/billing/webhook')
      .set('stripe-signature', 't=1,v1=abc')
      .set('Content-Type', 'application/json')
      .send('{}');
    expect(res.status).toBe(503);
  });
});

describe('STRIPE_TEST_ONLY guard for test copies', () => {
  afterEach(() => { delete process.env.STRIPE_TEST_ONLY; });

  it('refuses to start with a live key', () => {
    process.env.STRIPE_TEST_ONLY = 'true';
    process.env.BILLING_ENABLED = 'true';
    process.env.STRIPE_SECRET_KEY = 'sk_live_abc';
    expect(() => assertBillingConfig()).toThrow(/not a test key/);
  });

  it('starts with a test key', () => {
    process.env.STRIPE_TEST_ONLY = 'true';
    process.env.BILLING_ENABLED = 'true';
    process.env.STRIPE_SECRET_KEY = 'sk_test_abc';
    expect(() => assertBillingConfig()).not.toThrow();
  });
});
