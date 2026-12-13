# Tenly — CLAUDE.md

> "Stop asking 'How are you doing?' — start knowing."
> After every 1:1, a leader logs a Tenly score (1–10). Over time those numbers show who's doing well and who needs attention — before it's too late.

**Read `SESSION_MEMORY_<latest date>.md` first.** It is the source of truth for where things stand, what is next and what is undecided. `LAUNCH_AUDIT_2026-11-11.md` holds the audit with per-row status.

---

## Locked product rules (2026-11-11) — never violate

- **Leader-only tool.** Team members never get a license, account, login, invite, email or notification. Tenly does not replace the in-person 1:1: the leader has the conversation and the leader logs the score. Team members are records the leader keeps (name plus optional leader-only notes). `TeamMember.email` exists in the DB but is never required and never used.
- **UI copy says "leader", never "manager".** DB enums (`Role.manager`) are unchanged.
- **No zone labels anywhere** (Crisis / Drifting / Watch / Sweet Spot / Thriving / Silent Zone). No copy implying any score is better than another. Scores are never KPIs. Buckets are direction-only ("Trending down / Steady / Trending up").
- **Never call team data "anonymous" or "anonymized".** The promise is: *"Team member names are never shared with company leadership."*
- **`client/src/lib/theme.ts` is the design-token source of truth.** Scores use the monochromatic violet ramp in `client/src/lib/scores.ts`. No red/green/amber by score.
- **Sensitive data stays server-side.** PII is not yet field-encrypted (P1 backlog with a plan in the audit); never add new plaintext PII columns without raising it.

## Locked pricing (2026-11-11) — replaces every earlier tier

| Item | Price | Billed to |
|---|---|---|
| Leader license (1 leader + 5 team members) | $5.99/mo, **first 90 days free** | License owner |
| Extra team member (beyond 5) | $1.99/mo each | License owner |
| Company Dashboard | $1.99/mo per team member on linked teams | Company |
| Company logins | 3 included (admin counts), $2.99/mo each extra | Company |
| Team members | No access, ever | — |

- The leader is the only license. A company buying for 5 leaders buys 5 licenses. **The leader owns the license**; `License.paid_by_company_id` records a company payer and the license reverts to the leader if the company leaves.
- No team size cap: a leader can add as many members as they pay for. With BILLING_ENABLED=true, member 6+ needs a paid $1.99/mo seat (server returns 402 SEAT_LIMIT; seatService.ts is the one place this is decided). During the free 90 days the first seat opens Stripe Checkout with a card but no charge until day 90. After day 90 with no live subscription, adding members and logging scores return 402 LICENSE_REQUIRED; viewing still works. Accounts with no License row are unlimited until scripts/backfill-licenses.ts runs. The roster also shows a gentle, non-blocking note past 10 members.
- **Billing is OFF** (`BILLING_ENABLED=false`, `VITE_BILLING_ENABLED=false`). Every leader is in the 90-day free period, recorded in `License.trial_ends_at`. Existing leaders: 2026-11-11 → 2027-02-09. Billing (prompt 3) must be live before 2027-02-09.
- Founder/comp accounts have `License.billing_exempt = true` and are excluded from billing and revenue.
- The old Plan/Tier enums, `MEMBER_LIMITS`, PlanModal/UpgradeModal/SetupCompany and both Stripe checkout flows still exist in code but are unreachable behind the flag. They are retired, not a reference.

## Locked Company Dashboard rules

- Company health, never leader performance. Read-only.
- Shows: company average + trend line; per-team average + trend line + participation rate, **by team name**.
- Never shows: team member names or identifiers, individual scores, notes, or the leader's name next to team numbers. **Enforced server-side**: company roles receive pre-aggregated data only (`GET /api/company/overview`, `server/src/controllers/companyController.ts`). Tests in `server/src/__tests__/authz.test.ts` fail if a member name, note or leader email appears in the payload.
- No minimum team size. Teams alphabetical. No sort-by-score, ranking, leaderboard, lowest/highest callouts, red/green team colouring, or alerts about a team.
- (Prompt 3) Teams link to a company by a unique non-guessable team code; the company admin enters it, the **leader approves**, the leader can unlink or regenerate. Linking never moves license ownership.

---

## Roles

| Role (DB) | UI word | Access |
|---|---|---|
| `manager` | Leader | Own teams only: roster, log scores, member story, digest |
| `creator` | Company admin | Everything a leader has for their own teams, plus: create/rename teams, assign leaders, invite leaders, company stats, Company Dashboard |
| `executive` | Company viewer | Company Dashboard only (aggregates). 403 on every member-level route |

Self-serve registration always creates a new company (a known company UUID is never a way in). Leaders join an existing company only via invite.

---

## Database safety — non-negotiable

Production has real users. `server/.env` points at a **local** database; the production URL lives only in `server/.env.production.local` (git-ignored) and is used for explicit backup/baseline commands.

- **Never** run `prisma migrate reset`, `db push --force-reset`, `--accept-data-loss`, any seed, or any wipe against production. `prisma/seed.ts` and `prisma/wipe.ts` refuse hosted URLs.
- Migrations are created locally against a throwaway DB and are **additive and backward-compatible only**: no drops, no renames, no type changes. Generate with `prisma migrate diff --from-url <db pushed with HEAD schema> --to-schema-datamodel prisma/schema.prisma --script`, then prove it with a second diff that comes back empty.
- Production applies migrations with `prisma migrate deploy` only, as the Render **pre-deploy command**. Start command is exactly `node dist/index.js`.
- Before any production migration: `pg_dump` the live DB and prove it restores (row counts match). Last verified backup: `C:\Users\bcrim\tenly-backups\tenly-prod-2026-11-11.dump` (pg_dump 18.6; prod is PostgreSQL 18.6).
- Migration history: `20260305000000_init` and `20260510000000_init_complete` overlap, so `migrate deploy` cannot build a **fresh** database from history; use `prisma db push` for local throwaway DBs. Production's `_prisma_migrations` already records all three as applied (failed attempts are marked rolled back), so `migrate deploy` applies only new migrations there. Squashing is P2.
- No secrets in code. Env vars only. Keep `.env.example` current.

### Local Postgres (no admin rights needed)
Portable binaries live in `C:\Users\bcrim\pg17` (port 5432: `tenly_dev`, `tenly_test`) and `C:\Users\bcrim\pg18` (port 5433: `tenly_restore`, the restored prod copy). Start: `C:\Users\bcrim\pg17\pgsql\bin\pg_ctl -D C:\Users\bcrim\pg17\data -o "-p 5432" start` (same pattern for pg18 with `-p 5433`). User `tenly`, trust auth, local only.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + TypeScript + Vite + Tailwind + Recharts, TanStack Query, Sentry (no-op without `VITE_SENTRY_DSN`) |
| Backend | Node 24 + Express 4 + TypeScript, helmet, compression, express-rate-limit, Sentry (no-op without `SENTRY_DSN`) |
| Database | PostgreSQL 18 (Render) + Prisma 5, single client in `server/src/lib/prisma.ts` |
| Auth | JWT access (15 min) + rotating refresh (7 days), httpOnly `secure; sameSite=none` cookies |
| Email | Nodemailer — console transport locally; SMTP creds still to be set in prod |
| Scheduler | node-cron weekly digest, Monday 7 AM ET |
| Payments | Stripe (code present, gated off) |
| Tests | vitest + supertest against `tenly_test` (`server/.env.test`) |
| Deploy | Backend → Render (`server/render.yaml`), Frontend → Vercel (`client/`) |

## Project structure (what matters)

```
server/src/
  app.ts                      createApp(): middleware, routes (testable, no listen)
  index.ts                    boot, Sentry init, graceful shutdown
  lib/prisma.ts               THE Prisma client
  lib/config.ts               BILLING_ENABLED, CORS_ORIGINS, CLIENT_URL
  lib/query.ts                bounded ?days= parsing
  lib/sentry.ts
  middleware/                 auth (requireAuth/requireRole), billingEnabled, rateLimiter, validate (Zod), errorHandler
  routes/                     auth, teams, executive (/api/company), billing, stripe, invites
  controllers/                authController (register creates company+team+License), companyController (aggregates),
                              entryController (ownership via findOwnedMember), memberController, teamController, inviteController,
                              billingController + stripeController (retired flows, gated)
  services/                   emailService, schedulerService, stripeService, trendService
  __tests__/                  authz.test.ts (leaks), hardening.test.ts (CORS/headers/health/billing gate), rateLimit.test.ts
server/prisma/
  schema.prisma               Company, User, Team, TeamMember, HappinessEntry, RefreshToken, Invite, License
  migrations/20261111000000_license_and_indexes
  seed.ts / wipe.ts           local only; refuse hosted DBs
server/scripts/
  backfill-licenses.ts        dry-run by default; CONFIRM=yes to apply; FOUNDER_EMAILS=...
  stripe-orphan-sessions.ts   read-only list of paid sessions with no company
client/src/
  App.tsx                     routes; /company (executive+creator), /executive → /company; checkout routes only if VITE_BILLING_ENABLED
  lib/billing.ts              BILLING_ENABLED, LOCKED_PRICING
  lib/theme.ts, lib/scores.ts tokens + violet ramp
  components/                 Navbar (free-period badge → PricingModal), PricingModal, ErrorBoundary, PlanModal/UpgradeModal (retired)
  pages/                      CompanyDashboard, TeamDashboard, TeamRoster, LogScore, MemberDashboard (leader's view), WeeklyDigest,
                              CreatorDashboard, Login, Register, InviteAccept, SetupCompany/BillingSuccess (retired)
marketing-site/               www.tenly.us — index.html + 7 PNGs, no build step. Deployed by MANUAL drag-and-drop to
                              Netlify (not connected to the repo; P1). Pushing never updates the live site. See its README.
```

## Dev commands

```bash
# server
cd server && npm install
npm run dev            # tsx watch, port 3001, DB = tenly_dev
npm test               # vitest against tenly_test (start local Postgres first)
npm run typecheck
npm run build && npm start
npm run db:seed:local  # local only
# client
cd client && npm install && npm run dev   # 5173
npm run build                              # tsc + vite
```

## Environment variables

Server: `DATABASE_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `NODE_ENV`, `PORT`, `CORS_ORIGINS` (exact, comma-separated), `CLIENT_URL`, `BILLING_ENABLED`, `EMAIL_TRANSPORT` (+ `SMTP_*`, `EMAIL_FROM`), `SENTRY_DSN`, `STRIPE_SECRET_KEY` (required at boot), `STRIPE_WEBHOOK_SECRET`.
Client (build-time): `VITE_API_URL`, `VITE_BILLING_ENABLED`, `VITE_SENTRY_DSN`.
Full template: `.env.example`.

## Deployment

- **Deploy branch: `main`.** `master` is retired (kept until after launch, then deleted). Never push to both.
- Backend → Render service `tenly-api`, root `server/`. Build `npm ci --include=dev && npx prisma generate && npm run build`; pre-deploy `npx prisma migrate deploy`; start `node dist/index.js`; health `/health` (checks the DB; 503 when it can't).
- Frontend → Vercel, root `client/`, build `npm run build`, output `dist/`.
- Live URLs (verified 2026-11-11): app **https://tenly-five.vercel.app** (serves /register; `tenly-xi.vercel.app` is dead, `app.tenly.us` does not resolve yet), API `https://tenly.onrender.com`, marketing `https://www.tenly.us` (Netlify, manual upload). Marketing CTAs point at the live app signup; switch them to `app.tenly.us/register` when that DNS exists.

## Brand / vocabulary

"picture" not "dashboard" in copy · "story" not "history" · "signals" not "data" · score 1–10, logged by the leader, never by the employee · "What's your Tenly score?" is the shared language.
