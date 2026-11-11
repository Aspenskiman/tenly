import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { resetDb, makeCompany, makeUser, makeTeam, makeMember, makeEntry, cookieFor } from './helpers/db.js';

// Two companies, A and B. In A: leader a1 (team T1), leader a2 (team T2),
// executive aExec, creator aCreator (team T3). In B: leader b1 (team TB).
// Every member-level route must be invisible across those boundaries.

let app: Express;
type U = Awaited<ReturnType<typeof makeUser>>;
let a1: U, a2: U, aExec: U, aCreator: U, b1: U;
let t1Member: { id: string }, t2Member: { id: string }, tbMember: { id: string };
let t1: { id: string }, t2: { id: string };

beforeAll(async () => {
  app = createApp();
  await resetDb();

  const A = await makeCompany('Company A');
  const B = await makeCompany('Company B');

  a1 = await makeUser(A.id, 'manager', 'a1@a.test');
  a2 = await makeUser(A.id, 'manager', 'a2@a.test');
  aExec = await makeUser(A.id, 'executive', 'exec@a.test');
  aCreator = await makeUser(A.id, 'creator', 'creator@a.test');
  b1 = await makeUser(B.id, 'manager', 'b1@b.test');

  t1 = await makeTeam(A.id, a1.id, 'Alpha');
  t2 = await makeTeam(A.id, a2.id, 'Beta');
  await makeTeam(A.id, aCreator.id, 'Creator Team');
  const tb = await makeTeam(B.id, b1.id, 'B Team');

  t1Member = await makeMember(t1.id, 'Member One');
  t2Member = await makeMember(t2.id, 'Member Two');
  tbMember = await makeMember(tb.id, 'Member B');

  await makeEntry(t1Member.id, a1.id, 7, 3, 'private note about member one');
  await makeEntry(t2Member.id, a2.id, 4, 2, 'private note about member two');
  await makeEntry(tbMember.id, b1.id, 9, 1, 'private note in company B');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('health with a live database', () => {
  it('returns 200 and db ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.db).toBe('ok');
  });
});

describe('member entries: GET /api/teams/members/:id/entries', () => {
  it('lets a leader read their own member', async () => {
    const res = await request(app).get(`/api/teams/members/${t1Member.id}/entries`).set('Cookie', cookieFor(a1));
    expect(res.status).toBe(200);
    expect(res.body.entries).toHaveLength(1);
  });

  it('hides another leader\'s member in the same company', async () => {
    const res = await request(app).get(`/api/teams/members/${t2Member.id}/entries`).set('Cookie', cookieFor(a1));
    expect(res.status).toBe(404);
  });

  it('hides a member in another company', async () => {
    const res = await request(app).get(`/api/teams/members/${tbMember.id}/entries`).set('Cookie', cookieFor(a1));
    expect(res.status).toBe(404);
  });

  it('is 403 for a company viewer (executive)', async () => {
    const res = await request(app).get(`/api/teams/members/${t1Member.id}/entries`).set('Cookie', cookieFor(aExec));
    expect(res.status).toBe(403);
  });

  it('rejects a non-numeric days query instead of crashing', async () => {
    const res = await request(app).get(`/api/teams/members/${t1Member.id}/entries?days=abc`).set('Cookie', cookieFor(a1));
    expect(res.status).toBe(400);
  });
});

describe('member-level routes are 403 for company viewers', () => {
  it('team summary', async () => {
    const res = await request(app).get(`/api/teams/${t1.id}/summary`).set('Cookie', cookieFor(aExec));
    expect(res.status).toBe(403);
  });
  it('my teams', async () => {
    const res = await request(app).get('/api/teams/my').set('Cookie', cookieFor(aExec));
    expect(res.status).toBe(403);
  });
  it('log entry', async () => {
    const res = await request(app)
      .post(`/api/teams/members/${t1Member.id}/entries`)
      .set('Cookie', cookieFor(aExec))
      .send({ score: 5, interaction_date: new Date().toISOString() });
    expect(res.status).toBe(403);
  });
  it('add member', async () => {
    const res = await request(app).post(`/api/teams/${t1.id}/members`).set('Cookie', cookieFor(aExec)).send({ name: 'X' });
    expect(res.status).toBe(403);
  });
  it('archive member', async () => {
    const res = await request(app).delete(`/api/teams/members/${t1Member.id}`).set('Cookie', cookieFor(aExec));
    expect(res.status).toBe(403);
  });
});

describe('leader cannot touch another leader\'s team', () => {
  it('team summary is 404', async () => {
    const res = await request(app).get(`/api/teams/${t2.id}/summary`).set('Cookie', cookieFor(a1));
    expect(res.status).toBe(404);
  });
  it('logging a score on their member is 404', async () => {
    const res = await request(app)
      .post(`/api/teams/members/${t2Member.id}/entries`)
      .set('Cookie', cookieFor(a1))
      .send({ score: 5, interaction_date: new Date().toISOString() });
    expect(res.status).toBe(404);
  });
  it('adding a member to their team is 404', async () => {
    const res = await request(app).post(`/api/teams/${t2.id}/members`).set('Cookie', cookieFor(a1)).send({ name: 'Intruder' });
    expect(res.status).toBe(404);
  });
  it('archiving their member is 404', async () => {
    const res = await request(app).delete(`/api/teams/members/${t2Member.id}`).set('Cookie', cookieFor(a1));
    expect(res.status).toBe(404);
  });
  it('cross-company team summary is 404', async () => {
    const res = await request(app).get(`/api/teams/${t2.id}/summary`).set('Cookie', cookieFor(b1));
    expect(res.status).toBe(404);
  });
});

describe('company endpoints are pre-aggregated', () => {
  it('GET /api/company/entries no longer exists', async () => {
    const res = await request(app).get('/api/company/entries').set('Cookie', cookieFor(aExec));
    expect(res.status).toBe(404);
  });

  it('GET /api/company/overview returns team names, averages, trends and participation only', async () => {
    const res = await request(app).get('/api/company/overview?days=30').set('Cookie', cookieFor(aExec));
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    // Nothing member-level, nothing about leaders.
    expect(body).not.toContain('Member One');
    expect(body).not.toContain('Member Two');
    expect(body).not.toContain('private note');
    expect(body).not.toContain('a1@a.test');
    expect(body).not.toContain('"notes"');
    expect(body).not.toContain('"members"');
    expect(body).not.toContain('"entries"');
    expect(body).not.toContain('"manager"');
    // Shape
    expect(res.body.teams.map((t: { name: string }) => t.name)).toEqual(['Alpha', 'Beta', 'Creator Team']);
    const alpha = res.body.teams[0];
    expect(alpha).toMatchObject({ name: 'Alpha', memberCount: 1, average: 7, participation: 1 });
    expect(alpha).toHaveProperty('trend');
    expect(alpha).toHaveProperty('weekly');
    expect(res.body.average).toBeCloseTo(5.5, 5);
    expect(res.body.memberCount).toBe(2);
    expect(res.body.teamCount).toBe(3);
  });

  it('overview is scoped to the caller\'s company', async () => {
    const res = await request(app).get('/api/company/overview').set('Cookie', cookieFor(aExec));
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('B Team');
  });

  it('overview is 403 for a leader', async () => {
    const res = await request(app).get('/api/company/overview').set('Cookie', cookieFor(a1));
    expect(res.status).toBe(403);
  });

  it('overview is allowed for the creator (company admin)', async () => {
    const res = await request(app).get('/api/company/overview').set('Cookie', cookieFor(aCreator));
    expect(res.status).toBe(200);
  });

  it('GET /api/company/teams returns no members and no leader details to an executive', async () => {
    const res = await request(app).get('/api/company/teams').set('Cookie', cookieFor(aExec));
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('Member One');
    expect(body).not.toContain('a1@a.test');
    expect(body).not.toContain('"members"');
  });

  it('GET /api/company/teams for the creator carries leader name but never members', async () => {
    const res = await request(app).get('/api/company/teams').set('Cookie', cookieFor(aCreator));
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('Member One');
    expect(body).not.toContain('"members"');
    expect(res.body.teams[0].manager).toBeDefined();
  });
});

describe('registration cannot join an existing company by id', () => {
  it('ignores companyId and creates a fresh company', async () => {
    const A = await prisma.company.findFirst({ where: { name: 'Company A' } });
    const res = await request(app)
      .post('/api/auth/register')
      .set('X-Forwarded-For', '198.51.100.7')
      .send({ name: 'Intruder', email: 'intruder@x.test', password: 'password123', companyId: A!.id });
    expect(res.status).toBe(201);
    expect(res.body.user.companyId).not.toBe(A!.id);
  });
});

describe('free period', () => {
  it('plan endpoint reports billing disabled', async () => {
    const res = await request(app).get('/api/billing/plan').set('Cookie', cookieFor(a1));
    expect(res.status).toBe(200);
    expect(res.body.billingEnabled).toBe(false);
  });

  it('a new leader gets a license with a 90-day free period', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('X-Forwarded-For', '198.51.100.8')
      .send({ name: 'New Leader', email: 'newleader@x.test', password: 'password123' });
    expect(res.status).toBe(201);
    const lic = await prisma.license.findUnique({ where: { owner_user_id: res.body.user.id } });
    expect(lic).not.toBeNull();
    const days = (lic!.trial_ends_at.getTime() - lic!.trial_started_at.getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(90);
    expect(lic!.status).toBe('trialing');
    expect(lic!.billing_exempt).toBe(false);
  });

  it('/me exposes trialEndsAt', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', cookieFor(a1));
    expect(res.status).toBe(200);
    expect(res.body.user).toHaveProperty('trialEndsAt');
  });
});

describe('no member cap during the free period', () => {
  it('lets a leader add an 11th member and beyond', async () => {
    for (let i = 0; i < 12; i++) {
      const res = await request(app).post(`/api/teams/${t1.id}/members`).set('Cookie', cookieFor(a1)).send({ name: `M${i}` });
      expect(res.status).toBe(201);
    }
  });
});

describe('PATCH /api/teams/:id is validated', () => {
  it('rejects a non-string name', async () => {
    const res = await request(app).patch(`/api/teams/${t1.id}`).set('Cookie', cookieFor(aCreator)).send({ name: 42 });
    expect(res.status).toBe(400);
  });
  it('allows reassigning a team to the creator', async () => {
    const res = await request(app).patch(`/api/teams/${t2.id}`).set('Cookie', cookieFor(aCreator)).send({ managerId: aCreator.id });
    expect(res.status).toBe(200);
    // put it back
    await request(app).patch(`/api/teams/${t2.id}`).set('Cookie', cookieFor(aCreator)).send({ managerId: a2.id });
  });
});
