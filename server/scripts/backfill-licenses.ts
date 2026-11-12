/**
 * Free-period backfill. Gives every existing leader (role manager or creator)
 * a License with a 90-day free period starting 2026-11-11 (launch day), and
 * marks the founder/demo accounts billing_exempt.
 *
 * Additive: only INSERTs License rows for users that have none, and only
 * UPDATEs billing_exempt on the listed founder emails. Idempotent.
 *
 * Usage (from server/):
 *   npx tsx scripts/backfill-licenses.ts            # dry run: prints what it would do
 *   CONFIRM=yes npx tsx scripts/backfill-licenses.ts # applies
 * Optional: FOUNDER_EMAILS="a@x.com,b@y.com" overrides the default list.
 */
import 'dotenv/config';
import { prisma } from '../src/lib/prisma.js';

const LAUNCH_DAY = new Date('2026-11-11T00:00:00Z');
const FREE_PERIOD_DAYS = 90;
// Owner decision 2026-11-11: only these two are comp. bcrimmel10@gmail.com is NOT.
const DEFAULT_FOUNDERS = ['demo@tenly.app', 'bcrimmel@sdzwa.org'];

function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setUTCDate(out.getUTCDate() + n);
  return out;
}

async function main() {
  const apply = process.env.CONFIRM === 'yes';
  const founders = (process.env.FOUNDER_EMAILS ?? DEFAULT_FOUNDERS.join(','))
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const trialEndsAt = addDays(LAUNCH_DAY, FREE_PERIOD_DAYS);

  const dbHost = (process.env.DATABASE_URL ?? '').replace(/^.*@/, '').split('/')[0];
  console.log(`${apply ? 'APPLY' : 'DRY RUN'} against ${dbHost}`);
  console.log(`Free period: ${LAUNCH_DAY.toISOString().slice(0, 10)} → ${trialEndsAt.toISOString().slice(0, 10)}`);
  console.log(`Founder/comp emails: ${founders.join(', ') || '(none)'}`);

  const leaders = await prisma.user.findMany({
    where: { role: { in: ['manager', 'creator'] }, license: null },
    select: { id: true, email: true, role: true },
    orderBy: { created_at: 'asc' },
  });
  console.log(`\nLeaders without a license: ${leaders.length}`);
  for (const u of leaders) console.log(`  + ${u.email} (${u.role})`);

  const founderUsers = await prisma.user.findMany({
    where: { email: { in: founders, mode: 'insensitive' } },
    select: { id: true, email: true },
  });
  const missing = founders.filter((f) => !founderUsers.some((u) => u.email.toLowerCase() === f));
  console.log(`\nFounder accounts found: ${founderUsers.map((u) => u.email).join(', ') || '(none)'}`);
  if (missing.length) console.log(`Founder emails NOT in the database (skipped): ${missing.join(', ')}`);

  if (!apply) {
    console.log('\nDry run only. Re-run with CONFIRM=yes to apply.');
    return;
  }

  let created = 0;
  for (const u of leaders) {
    await prisma.license.create({
      data: {
        owner_user_id: u.id,
        trial_started_at: LAUNCH_DAY,
        trial_ends_at: trialEndsAt,
        status: 'trialing',
      },
    });
    created++;
  }
  const exempt = await prisma.license.updateMany({
    where: { owner_user_id: { in: founderUsers.map((u) => u.id) } },
    data: { billing_exempt: true },
  });
  console.log(`\nCreated ${created} license(s); marked ${exempt.count} billing_exempt.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
