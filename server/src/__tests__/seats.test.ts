import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import Stripe from 'stripe';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { getStripe } from '../services/stripeService.js';
import { safeReturnPath } from '../services/licenseBilling.js';
import { resetDb, makeCompany, makeUser, makeTeam, makeMember, cookieFor } from './helpers/db.js';

// Locked pricing: $5.99/month leader license after 90 free days, 5 team
// members included (across all the leader's teams), $1.99/month per extra
// member, and a member past the paid seats is blocked once
// BILLING_ENABLED=true. Stripe calls are stubbed; webhook signatures are real
// (signed locally).

const WEBHOOK_SECRET = 'whsec_test_seats';
const saved = {
  billing: process.env.BILLING_ENABLED,
  key: process.env.STRIPE_SECRET_KEY,
  wh: process.env.STRIPE_WEBHOOK_SECRET,
};

let app: Express;
let ipCounter = 0;
const nextIp = () => `10.9.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
function as(u: { id: string; email: string; role: string; company_id: string }) {
  return { 'Cookie': cookieFor(u), 'X-Forwarded-For': nextIp() };
}
type U = Awaited<ReturnType<typeof makeUser>>;
let leader: U;
let teamA: { id: string };
let teamB: { id: string };
let companyId: string;

function signed(event: object) {
  const payload = JSON.stringify(event);
  const header = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  return { payload, header };
}

async function postWebhook(event: object) {
  const { payload, header } = signed(event);
  return request(app)
    .post('/api/billing/webhook')
    .set('stripe-signature', header)
    .set('Content-Type', 'application/json')
    .send(payload);
}

function addMember(teamId: string, name: string) {
  return request(app).post(`/api/teams/${teamId}/members`).set(as(leader)).send({ name });
}

async function license() {
  return prisma.license.findUniqueOrThrow({ where: { owner_user_id: leader.id } });
}

function sub(id: string, status: string, quantity: number, licenseId: string) {
  const data: any[] = [{ id: `si_base_${id}`, quantity: 1, price: { id: 'price_inline_base', unit_amount: 599 }, current_period_end: 1_800_000_000 }];
  if (quantity > 0) data.push({ id: `si_${id}`, quantity, price: { id: 'price_inline_extra', unit_amount: 199 }, current_period_end: 1_800_000_000 });
  return { id, object: 'subscription', status, customer: 'cus_test_1', metadata: { kind: 'tenly_license', licenseId }, items: { data } };
}

beforeAll(async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake_for_tests';
  process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  app = createApp();
});

beforeEach(async () => {
  await resetDb();
  const c = await makeCompany('Seats Co');
  companyId = c.id;
  leader = await makeUser(c.id, 'manager', 'leader@seats.test');
  teamA = await makeTeam(c.id, leader.id, 'Team A');
  teamB = await makeTeam(c.id, leader.id, 'Team B');
  const end = new Date(Date.now() + 90 * 86400_000);
  await prisma.license.create({ data: { owner_user_id: leader.id, trial_ends_at: end } });
  process.env.BILLING_ENABLED = 'true';
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  process.env.BILLING_ENABLED = saved.billing;
  if (saved.key === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = saved.key;
  if (saved.wh === undefined) delete process.env.STRIPE_WEBHOOK_SECRET; else process.env.STRIPE_WEBHOOK_SECRET = saved.wh;
  await prisma.$disconnect();
});

async function fillTo(n: number) {
  for (let i = 0; i < n; i++) await makeMember(i % 2 ? teamB.id : teamA.id, `M${i}`);
}

describe('adding members', () => {
  it('billing off: a 6th member is still allowed (free period behaviour unchanged)', async () => {
    process.env.BILLING_ENABLED = 'false';
    await fillTo(5);
    const res = await addMember(teamA.id, 'Sixth');
    expect(res.status).toBe(201);
  });

  it('billing on: the 5th is allowed, the 6th is blocked with SEAT_LIMIT', async () => {
    await fillTo(4);
    expect((await addMember(teamA.id, 'Fifth')).status).toBe(201);
    const res = await addMember(teamA.id, 'Sixth');
    expect(res.status).toBe(402);
    expect(res.body.code).toBe('SEAT_LIMIT');
    expect(res.body.seats).toMatchObject({ includedMembers: 5, paidExtraMembers: 0, activeMembers: 5, allowedMembers: 5 });
    expect(await prisma.teamMember.count()).toBe(5);
  });

  it('counts members across all of the leader’s teams', async () => {
    await fillTo(5); // split across Team A and Team B
    expect((await addMember(teamB.id, 'Sixth')).status).toBe(402);
  });

  it('archived members free their seat', async () => {
    await fillTo(5);
    const m = await prisma.teamMember.findFirstOrThrow();
    await prisma.teamMember.update({ where: { id: m.id }, data: { archived_at: new Date() } });
    expect((await addMember(teamA.id, 'Replacement')).status).toBe(201);
  });

  it('a paid seat lets the 6th in, and the 7th is blocked again', async () => {
    await fillTo(5);
    await prisma.license.update({ where: { owner_user_id: leader.id }, data: { extra_members_paid: 1, stripe_subscription_id: 'sub_1' } });
    expect((await addMember(teamA.id, 'Sixth')).status).toBe(201);
    expect((await addMember(teamA.id, 'Seventh')).status).toBe(402);
  });

  it('billing-exempt licenses are never blocked', async () => {
    await fillTo(5);
    await prisma.license.update({ where: { owner_user_id: leader.id }, data: { billing_exempt: true } });
    expect((await addMember(teamA.id, 'Sixth')).status).toBe(201);
  });

  it('a leader with no License row (pre-license account) is not blocked until backfilled', async () => {
    await prisma.license.delete({ where: { owner_user_id: leader.id } });
    await fillTo(5);
    expect((await addMember(teamA.id, 'Sixth')).status).toBe(201);
  });

  it('paid seats only count while a subscription is live', async () => {
    await fillTo(5);
    await prisma.license.update({ where: { owner_user_id: leader.id }, data: { extra_members_paid: 3, stripe_subscription_id: null } });
    expect((await addMember(teamA.id, 'Sixth')).status).toBe(402);
  });
});

describe('after the 90 free days', () => {
  async function endTrial() {
    await prisma.license.update({ where: { owner_user_id: leader.id }, data: { trial_ends_at: new Date(Date.now() - 1000), status: 'canceled' } });
  }

  it('with no subscription: adding members and logging scores are blocked, viewing is not', async () => {
    const m = await makeMember(teamA.id, 'First');
    await endTrial();
    const add = await addMember(teamA.id, 'Second');
    expect(add.status).toBe(402);
    expect(add.body.code).toBe('LICENSE_REQUIRED');
    const log = await request(app).post(`/api/teams/members/${m.id}/entries`).set(as(leader))
      .send({ score: 7, interaction_date: new Date().toISOString() });
    expect(log.status).toBe(402);
    expect(log.body.code).toBe('LICENSE_REQUIRED');
    const view = await request(app).get(`/api/teams/members/${m.id}/entries`).set(as(leader));
    expect(view.status).toBe(200);
  });

  it('with a live subscription: everything works', async () => {
    const m = await makeMember(teamA.id, 'First');
    await endTrial();
    await prisma.license.update({ where: { owner_user_id: leader.id }, data: { stripe_subscription_id: 'sub_1', status: 'active' } });
    expect((await addMember(teamA.id, 'Second')).status).toBe(201);
    const log = await request(app).post(`/api/teams/members/${m.id}/entries`).set(as(leader))
      .send({ score: 7, interaction_date: new Date().toISOString() });
    expect(log.status).toBe(201);
  });

  it('billing off: nothing is blocked even after the free period', async () => {
    process.env.BILLING_ENABLED = 'false';
    await endTrial();
    expect((await addMember(teamA.id, 'Second')).status).toBe(201);
  });

  it('two adds at once cannot both take the last free seat', async () => {
    await fillTo(4);
    const [r1, r2] = await Promise.all([addMember(teamA.id, 'X'), addMember(teamB.id, 'Y')]);
    expect([r1.status, r2.status].sort()).toEqual([201, 402]);
    expect(await prisma.teamMember.count()).toBe(5);
  });
});

describe('GET /api/billing/seats', () => {
  it('reports the seat picture', async () => {
    await fillTo(3);
    const res = await request(app).get('/api/billing/seats').set(as(leader));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      billingEnabled: true, includedMembers: 5, activeMembers: 3, allowedMembers: 5,
      canAddMember: true, hasSubscription: false, extraMemberPriceCents: 199,
    });
  });

  it('reports no limit while billing is off', async () => {
    process.env.BILLING_ENABLED = 'false';
    const res = await request(app).get('/api/billing/seats').set(as(leader));
    expect(res.body).toMatchObject({ billingEnabled: false, allowedMembers: null, canAddMember: true });
  });

  it('is leaders only', async () => {
    const exec = await makeUser(companyId, 'executive', 'exec@seats.test');
    const res = await request(app).get('/api/billing/seats').set(as(exec));
    expect(res.status).toBe(403);
  });
});

describe('POST /api/billing/seats/checkout', () => {
  it('is hidden while billing is off', async () => {
    process.env.BILLING_ENABLED = 'false';
    const res = await request(app).post('/api/billing/seats/checkout').set(as(leader)).send({ seats: 1 });
    expect(res.status).toBe(404);
  });

  it('with no subscription: one Checkout for the license plus the seats, free until day 90', async () => {
    const stripe = getStripe();
    const cust = vi.spyOn(stripe.customers, 'create').mockResolvedValue({ id: 'cus_new' } as any);
    const create = vi.spyOn(stripe.checkout.sessions, 'create').mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/cs_test_1' } as any);

    const res = await request(app).post('/api/billing/seats/checkout').set(as(leader))
      .send({ seats: 2, returnPath: '/roster' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ kind: 'checkout', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
    expect(cust).toHaveBeenCalledOnce();

    const lic = await license();
    expect(lic.stripe_customer_id).toBe('cus_new');
    const args = create.mock.calls[0][0] as any;
    expect(args.mode).toBe('subscription');
    expect(args.customer).toBe('cus_new');
    expect(args.line_items).toHaveLength(2);
    expect(args.line_items[0]).toMatchObject({ quantity: 1, price_data: { unit_amount: 599, recurring: { interval: 'month' } } });
    expect(args.line_items[1]).toMatchObject({ quantity: 2, price_data: { unit_amount: 199, recurring: { interval: 'month' } } });
    expect(args.payment_method_collection).toBe('always');
    expect(args.metadata).toMatchObject({ kind: 'tenly_license', licenseId: lic.id });
    expect(args.subscription_data.metadata).toMatchObject({ kind: 'tenly_license', licenseId: lic.id });
    expect(args.subscription_data.trial_end).toBe(Math.floor(lic.trial_ends_at.getTime() / 1000));
    expect(args.success_url).toBe('https://app.tenly.us/roster?billing=done');
    expect(args.cancel_url).toBe('https://app.tenly.us/roster?billing=canceled');
  });

  it('uses configured price IDs when set', async () => {
    process.env.STRIPE_LEADER_PRICE_ID = 'price_leader';
    process.env.STRIPE_EXTRA_MEMBER_PRICE_ID = 'price_extra';
    try {
      const stripe = getStripe();
      vi.spyOn(stripe.customers, 'create').mockResolvedValue({ id: 'cus_new' } as any);
      const create = vi.spyOn(stripe.checkout.sessions, 'create').mockResolvedValue({ url: 'https://checkout.stripe.com/x' } as any);
      await request(app).post('/api/billing/seats/checkout').set(as(leader)).send({ seats: 1 });
      expect((create.mock.calls[0][0] as any).line_items).toEqual([{ price: 'price_leader', quantity: 1 }, { price: 'price_extra', quantity: 1 }]);
    } finally {
      delete process.env.STRIPE_LEADER_PRICE_ID;
      delete process.env.STRIPE_EXTRA_MEMBER_PRICE_ID;
    }
  });

  it('after day 90 there is no trial on the new subscription', async () => {
    await prisma.license.update({ where: { owner_user_id: leader.id }, data: { trial_ends_at: new Date(Date.now() - 1000) } });
    const stripe = getStripe();
    vi.spyOn(stripe.customers, 'create').mockResolvedValue({ id: 'cus_new' } as any);
    const create = vi.spyOn(stripe.checkout.sessions, 'create').mockResolvedValue({ url: 'https://checkout.stripe.com/x' } as any);
    const res = await request(app).post('/api/billing/license/checkout').set(as(leader)).send({});
    expect(res.status).toBe(200);
    const args = create.mock.calls[0][0] as any;
    expect(args.line_items).toHaveLength(1);
    expect(args.subscription_data.trial_end).toBeUndefined();
  });

  it('rejects silly seat counts', async () => {
    for (const seats of [0, -1, 1.5, 51, 'x', '2']) {
      const res = await request(app).post('/api/billing/seats/checkout').set(as(leader)).send({ seats });
      expect(res.status).toBe(400);
    }
  });

  it('with a live subscription: raises the quantity and charges now', async () => {
    const lic0 = await license();
    await prisma.license.update({
      where: { id: lic0.id },
      data: { stripe_customer_id: 'cus_test_1', stripe_subscription_id: 'sub_1', stripe_item_extra_member: 'si_sub_1', extra_members_paid: 1 },
    });
    const stripe = getStripe();
    vi.spyOn(stripe.subscriptions, 'retrieve').mockResolvedValue(sub('sub_1', 'active', 1, lic0.id) as any);
    const update = vi.spyOn(stripe.subscriptions, 'update').mockResolvedValue(sub('sub_1', 'active', 2, lic0.id) as any);
    const create = vi.spyOn(stripe.checkout.sessions, 'create');

    const res = await request(app).post('/api/billing/seats/checkout').set(as(leader)).send({ seats: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ kind: 'added', paidExtraMembers: 2 });
    expect(create).not.toHaveBeenCalled();
    const [, params] = update.mock.calls[0] as any;
    expect(params).toMatchObject({
      items: [{ id: 'si_sub_1', quantity: 2 }],
      proration_behavior: 'always_invoice',
      payment_behavior: 'error_if_incomplete',
    });
    expect((await license()).extra_members_paid).toBe(2);
  });

  it('a subscription with no extra item yet gets one added', async () => {
    const lic0 = await license();
    await prisma.license.update({ where: { id: lic0.id }, data: { stripe_customer_id: 'cus_test_1', stripe_subscription_id: 'sub_1', status: 'trialing' } });
    const stripe = getStripe();
    vi.spyOn(stripe.subscriptions, 'retrieve').mockResolvedValue(sub('sub_1', 'trialing', 0, lic0.id) as any);
    vi.spyOn(stripe.prices, 'create').mockResolvedValue({ id: 'price_new_extra' } as any);
    const update = vi.spyOn(stripe.subscriptions, 'update').mockResolvedValue(sub('sub_1', 'trialing', 1, lic0.id) as any);
    const res = await request(app).post('/api/billing/seats/checkout').set(as(leader)).send({ seats: 1 });
    expect(res.body).toEqual({ kind: 'added', paidExtraMembers: 1 });
    expect((update.mock.calls[0][1] as any).items).toEqual([{ price: 'price_new_extra', quantity: 1 }]);
    expect(await license()).toMatchObject({ extra_members_paid: 1, status: 'trialing', stripe_item_base: 'si_base_sub_1' });
  });

  it('starting a license twice is refused', async () => {
    const lic0 = await license();
    await prisma.license.update({ where: { id: lic0.id }, data: { stripe_customer_id: 'cus_test_1', stripe_subscription_id: 'sub_1' } });
    vi.spyOn(getStripe().subscriptions, 'retrieve').mockResolvedValue(sub('sub_1', 'active', 0, lic0.id) as any);
    const res = await request(app).post('/api/billing/license/checkout').set(as(leader)).send({});
    expect(res.status).toBe(409);
  });

  it('a declined card leaves the seats as they were', async () => {
    const lic0 = await license();
    await prisma.license.update({
      where: { id: lic0.id },
      data: { stripe_customer_id: 'cus_test_1', stripe_subscription_id: 'sub_1', stripe_item_extra_member: 'si_sub_1', extra_members_paid: 1 },
    });
    const stripe = getStripe();
    vi.spyOn(stripe.subscriptions, 'retrieve').mockResolvedValue(sub('sub_1', 'active', 1, lic0.id) as any);
    vi.spyOn(stripe.subscriptions, 'update').mockRejectedValue(Object.assign(new Error('Your card was declined.'), { type: 'StripeCardError', code: 'card_declined' }));

    const res = await request(app).post('/api/billing/seats/checkout').set(as(leader)).send({ seats: 1 });
    expect(res.status).toBe(402);
    expect(res.body.error).toMatch(/declined/);
    expect((await license()).extra_members_paid).toBe(1);
  });

  it('a billing-exempt license is told it needs no seats', async () => {
    await prisma.license.update({ where: { owner_user_id: leader.id }, data: { billing_exempt: true } });
    const res = await request(app).post('/api/billing/seats/checkout').set(as(leader)).send({ seats: 1 });
    expect(res.status).toBe(409);
  });
});

describe('POST /api/billing/portal', () => {
  it('404s with no billing account, else returns the portal URL', async () => {
    const r1 = await request(app).post('/api/billing/portal').set(as(leader)).send({});
    expect(r1.status).toBe(404);
    await prisma.license.update({ where: { owner_user_id: leader.id }, data: { stripe_customer_id: 'cus_test_1' } });
    const portal = vi.spyOn(getStripe().billingPortal.sessions, 'create').mockResolvedValue({ url: 'https://billing.stripe.com/p/session/x' } as any);
    const r2 = await request(app).post('/api/billing/portal').set(as(leader)).send({ returnPath: '//evil.example' });
    expect(r2.status).toBe(200);
    expect(r2.body.url).toBe('https://billing.stripe.com/p/session/x');
    expect((portal.mock.calls[0][0] as any).return_url).toBe('https://app.tenly.us/roster');
  });
});

describe('webhook', () => {
  it('rejects a bad signature', async () => {
    const res = await request(app).post('/api/billing/webhook').set('stripe-signature', 't=1,v1=bad')
      .set('Content-Type', 'application/json').send('{}');
    expect(res.status).toBe(400);
  });

  it('checkout.session.completed stores the subscription and paid seats; a 6th can then be added', async () => {
    const lic = await license();
    vi.spyOn(getStripe().subscriptions, 'retrieve').mockResolvedValue(sub('sub_9', 'active', 1, lic.id) as any);
    const res = await postWebhook({
      id: 'evt_1', type: 'checkout.session.completed',
      data: { object: { id: 'cs_1', object: 'checkout.session', subscription: 'sub_9', customer: 'cus_test_1', metadata: { kind: 'tenly_license', licenseId: lic.id } } },
    });
    expect(res.status).toBe(200);
    const after = await license();
    expect(after).toMatchObject({ stripe_subscription_id: 'sub_9', stripe_item_base: 'si_base_sub_9', stripe_item_extra_member: 'si_sub_9', extra_members_paid: 1, stripe_customer_id: 'cus_test_1', status: 'active' });
    expect(after.current_period_end?.toISOString()).toBe(new Date(1_800_000_000 * 1000).toISOString());

    await fillTo(5);
    expect((await addMember(teamA.id, 'Sixth')).status).toBe(201);
    expect((await addMember(teamA.id, 'Seventh')).status).toBe(402);
  });

  it('replaying the same event changes nothing', async () => {
    const lic = await license();
    const event = { id: 'evt_2', type: 'customer.subscription.updated', data: { object: sub('sub_9', 'active', 3, lic.id) } };
    await postWebhook(event);
    await postWebhook(event);
    expect((await license()).extra_members_paid).toBe(3);
  });

  it('subscription.deleted removes the paid seats', async () => {
    const lic = await license();
    await postWebhook({ id: 'evt_3', type: 'customer.subscription.updated', data: { object: sub('sub_9', 'active', 2, lic.id) } });
    const res = await postWebhook({ id: 'evt_4', type: 'customer.subscription.deleted', data: { object: sub('sub_9', 'canceled', 2, lic.id) } });
    expect(res.status).toBe(200);
    expect(await license()).toMatchObject({ extra_members_paid: 0, stripe_subscription_id: null, stripe_item_extra_member: null, stripe_item_base: null, status: 'trialing' });
  });

  it('an unpaid subscription grants no seats', async () => {
    const lic = await license();
    await postWebhook({ id: 'evt_5', type: 'customer.subscription.updated', data: { object: sub('sub_9', 'unpaid', 2, lic.id) } });
    expect((await license()).extra_members_paid).toBe(0);
  });

  it('a late event from an old subscription does not overwrite the current one', async () => {
    const lic = await license();
    await postWebhook({ id: 'evt_6', type: 'customer.subscription.created', data: { object: sub('sub_new', 'active', 2, lic.id) } });
    await postWebhook({ id: 'evt_7', type: 'customer.subscription.deleted', data: { object: sub('sub_old', 'canceled', 1, lic.id) } });
    expect(await license()).toMatchObject({ stripe_subscription_id: 'sub_new', extra_members_paid: 2 });
  });

  it('events without our metadata fall through to the old handler untouched', async () => {
    const res = await postWebhook({ id: 'evt_8', type: 'invoice.paid', data: { object: { id: 'in_1', metadata: {} } } });
    expect(res.status).toBe(200);
    expect((await license()).extra_members_paid).toBe(0);
  });
});

describe('retired checkout routes stay closed with billing on', () => {
  it.each([
    ['post', '/api/billing/checkout'],
    ['post', '/api/stripe/create-checkout-session'],
    ['get', '/api/stripe/session/cs_test_1'],
    ['post', '/api/auth/register-creator'],
  ] as const)('%s %s → 404', async (method, path) => {
    const res = await (request(app) as any)[method](path).set(as(leader)).send({ plan: 'SOLO' });
    expect(res.status).toBe(404);
  });
});

describe('safeReturnPath', () => {
  it('keeps same-site paths and drops everything else', () => {
    expect(safeReturnPath('/roster')).toBe('/roster');
    expect(safeReturnPath('/roster?x=1#y')).toBe('/roster');
    expect(safeReturnPath('//evil.example')).toBe('/roster');
    expect(safeReturnPath('https://evil.example')).toBe('/roster');
    expect(safeReturnPath('/\\evil')).toBe('/roster');
    expect(safeReturnPath(undefined)).toBe('/roster');
  });
});
