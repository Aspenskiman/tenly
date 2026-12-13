import { Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { AuthRequest } from '../types/index.js';
import { getSeatStatus } from '../services/seatService.js';
import { calculateTrend } from '../services/trendService.js';
import { parseDays, sinceDays } from '../lib/query.js';

// A member is visible to exactly one user: the leader of their team.
// (A creator is the leader of the teams they lead, nothing more.)
async function findOwnedMember(memberId: string, userId: string) {
  return prisma.teamMember.findFirst({
    where: { id: memberId, team: { manager_id: userId } },
    include: { team: true },
  });
}

export async function logEntry(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { memberId } = req.params;
    const { score, notes, interaction_date } = req.body;

    const member = await findOwnedMember(memberId, req.user!.userId);
    if (!member || member.archived_at) {
      res.status(404).json({ error: 'Team member not found' });
      return;
    }

    // After the free period, logging needs a live license (viewing never does).
    const seats = await getSeatStatus(req.user!.userId);
    if (!seats.canLogScores) {
      res.status(402).json({ error: 'Your free 90 days have ended. Start your license to keep logging scores.', code: 'LICENSE_REQUIRED', seats });
      return;
    }

    const entry = await prisma.happinessEntry.create({
      data: {
        team_member_id: memberId,
        logged_by_user_id: req.user!.userId,
        score,
        notes: notes || null,
        interaction_date: new Date(interaction_date),
      },
    });
    res.status(201).json({ entry });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to log entry' });
  }
}

export async function getMemberEntries(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { memberId } = req.params;
    const days = parseDays(req.query.days, 30);
    if (days === null) {
      res.status(400).json({ error: 'days must be an integer between 1 and 365' });
      return;
    }

    const member = await findOwnedMember(memberId, req.user!.userId);
    if (!member) {
      res.status(404).json({ error: 'Team member not found' });
      return;
    }

    const entries = await prisma.happinessEntry.findMany({
      where: {
        team_member_id: memberId,
        interaction_date: { gte: sinceDays(days) },
      },
      orderBy: { interaction_date: 'asc' },
    });

    res.json({ entries });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch entries' });
  }
}

export async function getTeamSummary(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { teamId } = req.params;
    const days = parseDays(req.query.days, 90);
    if (days === null) {
      res.status(400).json({ error: 'days must be an integer between 1 and 365' });
      return;
    }

    const team = await prisma.team.findFirst({
      where: { id: teamId, manager_id: req.user!.userId },
      include: {
        members: {
          where: { archived_at: null },
          orderBy: { name: 'asc' },
          include: {
            entries: {
              where: { interaction_date: { gte: sinceDays(days) } },
              orderBy: { interaction_date: 'asc' },
            },
          },
        },
      },
    });

    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }

    const membersWithTrends = team.members.map((m) => {
      const trend = calculateTrend(m.id, m.entries);
      const lastEntry = m.entries[m.entries.length - 1] ?? null;
      return {
        ...m,
        trend: trend.trend,
        recentAvg: trend.recentAvg,
        delta: trend.delta,
        lastEntry,
      };
    });

    res.json({ team: { ...team, members: membersWithTrends } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch team summary' });
  }
}
