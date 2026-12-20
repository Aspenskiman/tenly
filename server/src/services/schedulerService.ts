import cron from 'node-cron';
import { prisma } from '../lib/prisma.js';
import { calculateTrend } from './trendService.js';
import { sendWeeklyDigest } from './emailService.js';


// The demo account (demo@tenly.app) is not a real inbox; mail to it would bounce.
const NO_MAIL_DOMAINS = ['tenly.app'];

function canMail(email: string): boolean {
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  return !NO_MAIL_DOMAINS.includes(domain);
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function runWeeklyDigest() {
  console.log('[Scheduler] Running weekly digest...');

  const managers = await prisma.user.findMany({
    where: { role: 'manager' },
    include: {
      teams: {
        include: {
          members: {
            where: { archived_at: null },
            include: {
              entries: {
                where: {
                  // Trends compare the last 14 days with the 14 before, so load 28.
                  interaction_date: { gte: new Date(Date.now() - 28 * DAY_MS) },
                },
              },
            },
          },
        },
      },
    },
  });

  let sent = 0;
  let failed = 0;
  for (const manager of managers) {
    if (!canMail(manager.email)) continue;
    for (const team of manager.teams) {
      if (team.members.length === 0) continue;
      const since = Date.now() - 14 * DAY_MS;
      const allScores = team.members.flatMap((m) =>
        m.entries.filter((e) => new Date(e.interaction_date).getTime() >= since).map((e) => e.score),
      );
      const teamAvg =
        allScores.length > 0 ? allScores.reduce((s, v) => s + v, 0) / allScores.length : null;

      const trendingDown = team.members
        .map((m) => {
          const trend = calculateTrend(m.id, m.entries);
          const recent = trend.recentAvg ?? 0;
          return { name: m.name, avg: recent, trend: trend.trend };
        })
        .filter((m) => m.trend === 'down');

      const now = new Date();
      const period = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

      // One failed email must not stop the rest of the digests.
      try {
        await sendWeeklyDigest({
          managerName: manager.name,
          managerEmail: manager.email,
          teamName: team.name,
          period,
          teamAvg,
          trendingDown,
        });
        sent++;
      } catch (err) {
        failed++;
        console.error(`[Scheduler] Digest for team ${team.id} failed:`, err instanceof Error ? err.message : err);
      }
    }
  }

  console.log(`[Scheduler] Weekly digest complete. Sent ${sent}, failed ${failed}.`);
}

export function startScheduler() {
  // Every Monday at 7am
  cron.schedule(
    '0 7 * * 1',
    () => {
      runWeeklyDigest().catch((err) => console.error('[Scheduler] Weekly digest crashed:', err));
    },
    { timezone: 'America/New_York' },
  );
  console.log('[Scheduler] Weekly digest scheduled for Mondays at 7am ET');
}
