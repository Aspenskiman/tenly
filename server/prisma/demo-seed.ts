/**
 * TENLY — Demo Seed Script
 * 
 * Creates a demo manager account with a 4-member team and 16 weeks of
 * richly narrative happiness score data. Each member has a distinct arc:
 *
 *   1. Jordan Reeves   — Trending DOWN: disengaged, checked out, work feels pointless
 *   2. Maya Chen       — Trending UP: challenged, growing, grateful for investment in them
 *   3. Tyler Brooks    — Plateau: 6–8 range, no drama, no depth — just "fine"
 *   4. Sam Ortega      — Erratic: emotional cycles — breakup, car, life falling apart then recovering
 *
 * Demo credentials:
 *   Email:    demo@tenly.app
 *   Password: Demo1234!
 *
 * HOW TO USE:
 * Add this file to your prisma/ directory as demo-seed.ts, then run:
 *   npx ts-node prisma/demo-seed.ts
 *
 * Or add it to package.json scripts:
 *   "seed:demo": "npx ts-node prisma/demo-seed.ts"
 *
 * NOTE: This script is ADDITIVE — it won't wipe existing seed data.
 * It checks for the demo account first to avoid duplicates.
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ─── Helpers ─────────────────────────────────────────────────────────────────

function weeksAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n * 7);
  // Normalize to a weekday (Tuesday-ish)
  d.setHours(10, 0, 0, 0);
  return d;
}

// ─── Score arcs ──────────────────────────────────────────────────────────────
// Week 1 = oldest (16 weeks ago), Week 16 = most recent

// Jordan: starts okay, drifts steadily down
const jordanScores = [7, 7, 6, 6, 5, 5, 5, 4, 4, 4, 3, 3, 4, 3, 3, 2];

// Maya: starts low-mid, climbs with intention
const mayaScores = [4, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10, 9];

// Tyler: flat, no drama, middling
const tylerScores = [6, 7, 6, 7, 8, 7, 6, 7, 7, 6, 7, 6, 8, 7, 6, 7];

// Sam: erratic — breakup hits around week 4, car around week 9, recovery starts week 13
const samScores = [7, 8, 7, 5, 4, 4, 6, 5, 4, 5, 6, 5, 7, 7, 8, 7];

// ─── Notes ───────────────────────────────────────────────────────────────────

const jordanNotes: (string | null)[] = [
  "Solid check-in today. Mentioned feeling like the work has a clear purpose.",
  "Good energy. Said the team dynamic feels right.",
  "A bit quieter than usual. Didn't say much but seemed okay.",
  "Flagged that a project keeps getting reprioritized. Frustrating for them.",
  "Seems like the motivation is slipping. Hard to put a finger on why.",
  "Short conversation. Said everything is 'fine' but their body language said otherwise.",
  "Mentioned they've been going through the motions. Not much passion right now.",
  "Brought up that they question if their work actually matters. Didn't push.",
  "Very flat energy today. Said they feel like they're just showing up.",
  "Admitted they've been distracted and struggling to focus. Said it's been weeks.",
  "Hard conversation. They said they feel invisible on this team.",
  "Short check-in. They said 'I don't know what I'm doing here anymore.' Concerning.",
  "Slight lift today — acknowledged they had a good moment on a project. Holding onto that.",
  "Still low. Said they feel like every day is the same. Talked about needing a change.",
  "No real depth in the conversation. Seemed closed off. Going to keep showing up.",
  "The lowest I've seen them. Feels like they're counting the days. Need to escalate this.",
];

const mayaNotes: (string | null)[] = [
  "Maya said she's still finding her footing in the role. Eager but uncertain.",
  "Mentioned she wants more complex work. Said she feels like she's coasting.",
  "Had a good problem to solve this week. Said it felt good to actually think.",
  "She's been putting in extra time learning on her own. Noticed the training budget.",
  "Said the new project stretches her in a good way. Starting to find her groove.",
  "Really lit up talking about the AWS training. Said it's exactly what she needed.",
  "Growing confidence. Made a decision this week without asking for permission — good sign.",
  "Said she feels like this team actually invests in people. That landed differently than I expected.",
  "Came to the check-in with her own agenda. Led the conversation. Huge shift.",
  null, // skipped notes
  "Said she wants to mentor the new hire eventually. Thinking long-term now.",
  "Energy is contagious. Said she's never felt this engaged in a job before.",
  "Brought up the possibility of a stretch project. I said yes immediately.",
  "Said thank you — unprompted — for the investment in her development. Really meaningful.",
  "Best check-in I've had with anyone in months. She's operating at a new level.",
  "Slight dip in score but energy is still strong. Said she's tired but proud. Keep going.",
];

const tylerNotes: (string | null)[] = [
  null,
  "Tyler's good. No complaints, no asks. Said work is steady.",
  null,
  "Checked in, all good. Said he's just heads down.",
  null,
  "Solid week according to him. No issues.",
  null,
  "Same as last time. Good. Fine. Moving along.",
  null,
  "Tyler said everything's 'cruising.' I'm not worried but not sure there's much growth happening.",
  null,
  "Fine. Good check-in. He's reliable and consistent. Not much else to report.",
  null,
  "No news. Tyler is Tyler. Maybe I should push him a bit.",
  null,
  "End of the quarter and he's still just... fine. Dependable. Not on fire, not struggling.",
];

const samNotes: (string | null)[] = [
  "Sam came in energized. Said life feels good right now.",
  "Great check-in. Mentioned things at home are going really well.",
  "Good week. No issues. Upbeat.",
  "Something shifted. Sam mentioned going through a tough breakup. Seemed blindsided by it.",
  "Really struggling. Said they're not sleeping well and it's affecting everything. Offered to adjust workload.",
  "Still low. Breakup is hitting them hard. Said 'I'm trying but it's hard to care right now.'",
  "A little better — got some distance from the personal stuff. Still fragile.",
  "Check-in was brief. Sam seems to be holding it together but barely.",
  "Car broke down this week. Sam is clearly overwhelmed — back-to-back life stuff piling up.",
  "Said everything feels like it's falling apart at once. Validated that. Just listened.",
  "Starting to stabilize. Said the car situation got resolved. Small win.",
  "Up and down week. Some better days, some rough ones. Still processing everything.",
  "Turning a corner. Said they've been leaning on friends more. Energy is coming back.",
  "Much better. Sam made a joke in the check-in — first time in a while. Good sign.",
  "Strong week. Said they feel like themselves again. Work quality is back up.",
  "Reflected on the past few months. Said it was hard but they came through it. Proud of them.",
];

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('🌱 Starting Tenly demo seed...\n');

  // Check if demo account already exists
  const existing = await prisma.user.findUnique({
    where: { email: 'demo@tenly.app' },
  });

  if (existing) {
    console.log('⚠️  Demo account already exists (demo@tenly.app). Skipping seed to avoid duplicates.');
    console.log('   To re-seed, delete the demo account and its company first.\n');
    return;
  }

  // ── Company ──────────────────────────────────────────────────────────────
  const company = await prisma.company.create({
    data: { name: 'Demo Company' },
  });
  console.log(`✅ Company created: ${company.name} (${company.id})`);

  // ── Manager ───────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash('Demo1234!', 10);
  const manager = await prisma.user.create({
    data: {
      company_id: company.id,
      name: 'Alex Demo',
      email: 'demo@tenly.app',
      password_hash: passwordHash,
      role: 'manager',
    },
  });
  console.log(`✅ Manager created: ${manager.name} (${manager.email})`);

  // ── Team ──────────────────────────────────────────────────────────────────
  const team = await prisma.team.create({
    data: {
      company_id: company.id,
      manager_id: manager.id,
      name: 'Demo Team',
    },
  });
  console.log(`✅ Team created: ${team.name} (${team.id})`);

  // ── Team Members ──────────────────────────────────────────────────────────
  const members = await Promise.all([
    prisma.teamMember.create({
      data: { team_id: team.id, name: 'Jordan Reeves', email: 'jordan@demo.internal' },
    }),
    prisma.teamMember.create({
      data: { team_id: team.id, name: 'Maya Chen', email: 'maya@demo.internal' },
    }),
    prisma.teamMember.create({
      data: { team_id: team.id, name: 'Tyler Brooks', email: 'tyler@demo.internal' },
    }),
    prisma.teamMember.create({
      data: { team_id: team.id, name: 'Sam Ortega', email: 'sam@demo.internal' },
    }),
  ]);

  const [jordan, maya, tyler, sam] = members;
  console.log(`✅ Team members created: ${members.map(m => m.name).join(', ')}`);

  // ── Entries ───────────────────────────────────────────────────────────────
  const allScoreArcs = [
    { member: jordan, scores: jordanScores, notes: jordanNotes },
    { member: maya,   scores: mayaScores,   notes: mayaNotes   },
    { member: tyler,  scores: tylerScores,  notes: tylerNotes  },
    { member: sam,    scores: samScores,    notes: samNotes     },
  ];

  let totalEntries = 0;

  for (const { member, scores, notes } of allScoreArcs) {
    for (let week = 0; week < 16; week++) {
      const weeksBack = 16 - week; // week 0 = 16 weeks ago, week 15 = 1 week ago
      await prisma.happinessEntry.create({
        data: {
          team_member_id: member.id,
          logged_by_user_id: manager.id,
          score: scores[week],
          notes: notes[week],
          interaction_date: weeksAgo(weeksBack),
        },
      });
      totalEntries++;
    }
    console.log(`  📊 ${member.name}: ${scores.join(', ')}`);
  }

  console.log(`\n✅ ${totalEntries} happiness entries created across 16 weeks.\n`);
  console.log('─────────────────────────────────────────────');
  console.log('  DEMO LOGIN CREDENTIALS');
  console.log('  Email:    demo@tenly.app');
  console.log('  Password: Demo1234!');
  console.log('─────────────────────────────────────────────');
  console.log('\n🚀 Demo seed complete!\n');
}

main()
  .catch(e => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
