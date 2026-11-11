import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../app.js';

// Limiters run before any controller, so these tests do not need a database:
// whatever the handler would have answered, the (limit+1)th request is 429.

let app: Express;
beforeAll(() => {
  app = createApp();
});

async function hammer(path: string, times: number, body: object, ip: string) {
  let last = 0;
  for (let i = 0; i < times; i++) {
    const res = await request(app).post(path).set('X-Forwarded-For', ip).send(body);
    last = res.status;
  }
  return last;
}

describe('rate limiting', () => {
  it('limits login to 10 attempts per window per IP', async () => {
    const status = await hammer('/api/auth/login', 11, { email: 'nobody@example.com', password: 'wrong-password' }, '203.0.113.10');
    expect(status).toBe(429);
  });

  it('limits registration to 5 per window per IP', async () => {
    const status = await hammer('/api/auth/register', 6, { name: 'x', email: 'rl@example.com', password: 'password123' }, '203.0.113.11');
    expect(status).toBe(429);
  });

  it('limits invite acceptance to 10 per window per IP', async () => {
    const status = await hammer('/api/invites/not-a-real-token/accept', 11, { name: 'x', password: 'password123' }, '203.0.113.12');
    expect(status).toBe(429);
  });

  it('limits invite lookup to 30 per window per IP', async () => {
    let last = 0;
    for (let i = 0; i < 31; i++) {
      const res = await request(app).get('/api/invites/not-a-real-token').set('X-Forwarded-For', '203.0.113.13');
      last = res.status;
    }
    expect(last).toBe(429);
  });

  it('does not share buckets across IPs', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.99')
      .send({ email: 'nobody@example.com', password: 'wrong-password' });
    expect(res.status).not.toBe(429);
  });
});
