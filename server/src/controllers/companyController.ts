import { Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { AuthRequest } from '../types/index.js';
import { parseDays, sinceDays } from '../lib/query.js';

// Company Dashboard data. Locked rules (2026-11-11):
//   - company average + trend, per-team average + trend + participation, by TEAM NAME
//   - never member names/ids, individual scores, notes, or the leader's name
//   - teams alphabetical; no ranking, no lowest/highest, no alerts
// Everything leaves this function already aggregated. The raw rows never
// reach the response.

type Trend = 'up' | 'down' | 'stable' | 'insufficient_data';

interface WeeklyPoint { weekStart: string; average: number | null }

function mondayUtc(d: Date): Date {
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = out.getUTCDay(); // 0 = Sunday
  out.setUTCDate(out.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  return out;
}

function avg(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

function round(n: number | null): number | null {
  return n === null ? null : Math.round(n * 100) / 100;
}

// Direction only: first half of the period vs second half, ±0.5 threshold.
function trendOf(scores: { score: number; date: Date }[], since: Date, now: Date): Trend {
  if (scores.length < 4) return 'insufficient_data';
  const mid = new Date((since.getTime() + now.getTime()) / 2);
  const first = avg(scores.filter((s) => s.date < mid).map((s) => s.score));
  const second = avg(scores.filter((s) => s.date >= mid).map((s) => s.score));
  if (first === null || second === null) return 'insufficient_data';
  const delta = second - first;
  if (delta <= -0.5) return 'down';
  if (delta >= 0.5) return 'up';
  return 'stable';
}

function weekly(scores: { score: number; date: Date }[], since: Date, now: Date): WeeklyPoint[] {
  const buckets = new Map<string, number[]>();
  for (let w = mondayUtc(since); w <= now; w.setUTCDate(w.getUTCDate() + 7)) {
    buckets.set(w.toISOString().slice(0, 10), []);
  }
  for (const s of scores) {
    const key = mondayUtc(s.date).toISOString().slice(0, 10);
    buckets.get(key)?.push(s.score);
  }
  return [...buckets.entries()].map(([weekStart, xs]) => ({ weekStart, average: round(avg(xs)) }));
}

export async function getCompanyOverview(req: AuthRequest, res: Response): Promise<void> {
  try {
    const days = parseDays(req.query.days, 30);
    if (days === null) {
      res.status(400).json({ error: 'days must be an integer between 1 and 365' });
      return;
    }
    const since = sinceDays(days);
    const now = new Date();
    const companyId = req.user!.companyId;

    const teams = await prisma.team.findMany({
      where: { company_id: companyId },
      select: {
        id: true,
        name: true,
        members: {
          where: { archived_at: null },
          select: {
            id: true,
            entries: {
              where: { interaction_date: { gte: since } },
              select: { score: true, interaction_date: true },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const allScores: { score: number; date: Date }[] = [];
    let memberCount = 0;
    let checkedIn = 0;

    const teamOverviews = teams.map((t) => {
      const scores: { score: number; date: Date }[] = [];
      let teamCheckedIn = 0;
      for (const m of t.members) {
        if (m.entries.length > 0) teamCheckedIn++;
        for (const e of m.entries) scores.push({ score: e.score, date: e.interaction_date });
      }
      memberCount += t.members.length;
      checkedIn += teamCheckedIn;
      allScores.push(...scores);
      return {
        id: t.id,
        name: t.name,
        memberCount: t.members.length,
        average: round(avg(scores.map((s) => s.score))),
        trend: trendOf(scores, since, now),
        participation: t.members.length ? round(teamCheckedIn / t.members.length) : null,
        weekly: weekly(scores, since, now),
      };
    });

    res.json({
      days,
      teamCount: teams.length,
      memberCount,
      average: round(avg(allScores.map((s) => s.score))),
      trend: trendOf(allScores, since, now),
      participation: memberCount ? round(checkedIn / memberCount) : null,
      weekly: weekly(allScores, since, now),
      teams: teamOverviews,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch company overview' });
  }
}
