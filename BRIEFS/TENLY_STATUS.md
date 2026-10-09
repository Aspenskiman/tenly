# TENLY_STATUS.md

**As of: 2026-10-08**
**Branch: feat/launch-pricing** (local only; not pushed, not merged, not deployed)

This file is the source of truth for where Tenly stands. Update it at the end of every working session.

---

## 1. Where things stand

- The core product is built (section 2).
- `main` and production are unchanged since the 2026-08-03 commit. They still carry the old pricing bugs and a start command that resets the database on every server start.
- `feat/launch-pricing` holds the fixes in two commits (section 3). Client and server type-check clean. **None of it has been run**, locally or against Stripe.
- Launch is blocked on section 4.

## 2. What is built

- **Auth:** register (leader path and paid creator path), login, logout, refresh with token rotation, httpOnly cookies.
- **Teams and members:** create and rename teams, reassign leaders, add and archive members, member limits per company.
- **Scores:** log a 1–10 score with notes and interaction date; member story; trend calculation.
- **Pictures:** leader/team, member, executive (read-only, company-wide), creator (company admin), weekly digest preview.
- **Invites:** creator invites a leader by email to a team; token-based acceptance.
- **Email:** invite and weekly digest templates; node-cron job every Monday 7 AM ET. Console transport only (section 5).
- **Stripe:** sign-up checkout (`/setup-company`) and upgrade checkout (PlanModal, UpgradeModal); webhook for plan changes and cancellations.

## 3. What is on feat/launch-pricing

Commit `005a5be` — pricing reconciliation:
- Plan and Tier enums gain GROWTH and ENTERPRISE_PLUS.
- Shared plan constants: `server/src/lib/plans.ts`, `client/src/lib/plans.ts`.
- Member limits enforced per company for every tier (was: free plan only, per team, limit of 4).
- Paid sign-up maps to the correct plan (was: growth saved as TEAM, team saved as ENTERPRISE).
- Nav badge, PlanModal, UpgradeModal and SetupCompany use canonical names and prices.

Commit `a7fe76a` — three-plan launch and billing fixes:
- Only Listen and Align are sold. Culture and Elevate are hidden. Teams over 75 get a "Talk to us" link.
- Render start command is `npx prisma db push --skip-generate && node dist/index.js`. No reset, no seed.
- Paid sign-up stores the Stripe customer and subscription on the company and tags the subscription with the company ID, so a cancellation downgrades the company.
- A checkout session can create only one company (was: the same session ID could be replayed).
- A plan change cancels the previous subscription (was: two live subscriptions).
- Sign-up checkout uses the configured Stripe price IDs; inline prices are a local-dev fallback.
- `/api/stripe/webhook` reads `STRIPE_PREAUTH_WEBHOOK_SECRET` if set. Registering it in Stripe is optional.
- COMPANY is kept in the Plan enum as an unused legacy value so `db push` never has to drop an enum value.

## 4. Before launch, in order

1. **Owner:** open the LLC business checking account, then activate Stripe under the LLC. EIN is in hand; articles of organization still to locate.
2. **Owner, in Stripe test mode first:** create two monthly prices (Listen $15, Align $49) and one webhook endpoint at `https://tenly.onrender.com/api/billing/webhook` listening for `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`. Copy `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_SOLO_PRICE_ID`, `STRIPE_GROWTH_PRICE_ID` into Render and `server/.env`.
3. **Run the billing flow end to end in test mode:** paid sign-up, upgrade Listen to Align, cancel, hit the member limit. Fix what breaks.
4. **Merge to main and deploy.** Watch the first deploy: the new start command has not been run against the live database. Note the branch was cut from `feat/tenly-demo-video`, so the video commits come along.
5. **Remove the Acme demo accounts from production.** Their password is "password".
6. **Real email.** Set `EMAIL_TRANSPORT=smtp` and SMTP credentials. Until then invites and the weekly digest do not send.
7. **tenly.us pricing.** The site shows Listen at $12 with unlimited members and Team at $49. Bring it in line with Connect / Listen $15 / Align $49.

## 5. Known gaps

- **Email is console-only** in `server/.env` and `render.yaml`.
- **`SCHEDULER_ENABLED` does nothing.** `startScheduler()` runs unconditionally.
- **Migration history is broken.** `20260305000000_init` and `20260510000000_init_complete` both create the same tables, so `prisma migrate deploy` fails on a fresh database. Squash before switching away from `db push`.
- **No automated tests.**
- **UpgradeModal copy is fixed text.** It says "Connect plan supports up to 5 members" even when a Listen company hits 25.
- **Fallback origin** in `stripeController.ts` is `https://tenly-five.vercel.app`; CLAUDE.md lists the frontend as `https://tenly-xi.vercel.app`. Only used when no Origin header and no `CLIENT_URL`.
- **Contact address** is `hello@tenly.app` (constant in `client/src/lib/plans.ts`). The site is tenly.us. Owner to confirm.
- **Not verified:** what is deployed, and whether Render uses `render.yaml` or settings entered in its dashboard.

## 6. Decisions

- 2026-10-08: Launch with three plans (Connect, Listen, Align). Fewer Stripe prices to set up and test; matches the three tiers the site already shows.
- 2026-10-08: Kept the working-folder pricing fix over the 2026-05-17 branch `feat/pricing-tier-reconciliation`. That branch is superseded; delete it after merge.
- 2026-10-08: `prisma db push` in the start command, not `migrate deploy`, because of the broken migration history.
- 2026-10-08: One Stripe webhook endpoint, `/api/billing/webhook`.

## 7. Untracked files left alone

- `server/prisma/demo-seed.ts` — purpose not established.
- `.claude/settings.local.json` — local settings, modified, not committed.
