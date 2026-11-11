# SESSION_MEMORY_2026-11-11

**Branch:** `feat/launch-pricing` (local). Deploy branch is `main` (owner confirming Render/Vercel dashboards). **Nothing pushed yet.**
**Commits today:** `dbcbbd2` (hardening, leak fixes, billing gate, License, tests, Company Dashboard, copy) + docs commit.

## Where we are

Prompt 1 (audit) and prompt 2 (harden + free-start launch) are done up to the point of deploying. Launch = hardened free period, no paid checkout. Billing ships in prompt 3 and must be live before **2027-02-09** (first free periods end).

### Verified facts about production
- Render Postgres **18.6**; 3 companies, 3 users, 3 teams, 12 members, 81 entries, 24 refresh tokens, 0 invites.
- Users: `bcrimmel10@gmail.com`, `demo@tenly.app`, `bcrimmel@sdzwa.org` (company plan ENTERPRISE_PLUS, `stripe_subscription_id = internal_comp`).
- `_prisma_migrations` exists; all 3 migrations recorded applied, failed attempts already marked rolled back. `prisma migrate deploy` rehearsed on the restored copy: applies only `20261111000000_license_and_indexes`, no `migrate resolve` needed.
- Backup: `C:\Users\bcrim\tenly-backups\tenly-prod-2026-11-11.dump` (28 KB, custom format). Restored into local pg18 `tenly_restore` (port 5433); row counts match exactly. Pre-change `server/.env` saved as `server.env.before-2026-11-11.bak` in the same folder.
- `server/.env` used to point at **production**. Now points at local `tenly_dev`; prod URL is in git-ignored `server/.env.production.local`.
- The `STRIPE_SECRET_KEY` in `server/.env` (sk_test) is **invalid** (Stripe 401). The orphan-session scan could not run.

### Done today
- See `LAUNCH_AUDIT_2026-11-11.md` Status column. Headline: all P0s fixed except the two deferred to prompt 3 (billing model) — and those are unreachable behind `BILLING_ENABLED=false`.
- 45 server tests green (`npm test`): cross-company/cross-leader 404s, executive 403s on member routes, aggregate payload contains no names/notes/leader, CORS exact-match, headers, health, billing gate, rate limits, no member cap, License created on register/invite.
- Client and server type-check and build clean.

## What's next (in order)

1. **Owner:** confirm Render + Vercel deploy from `main`; confirm Render tier (free tier cold starts will break Stripe webhooks in prompt 3).
2. **Owner:** set env on Render: `CORS_ORIGINS=https://app.tenly.us` (plus the Vercel URL until DNS moves), `CLIENT_URL`, `BILLING_ENABLED=false`, `SENTRY_DSN` (optional), a **valid** `STRIPE_SECRET_KEY` (server refuses to boot without one; test key is fine while billing is off). Vercel: `VITE_API_URL`, `VITE_BILLING_ENABLED=false`, `VITE_SENTRY_DSN` (optional).
3. Merge `feat/launch-pricing` → `main` (dry merge is conflict-free), push, watch the Render pre-deploy (`migrate deploy`) and first boot.
4. Run `scripts/backfill-licenses.ts` against prod (dry run, then `CONFIRM=yes`) with `FOUNDER_EMAILS=demo@tenly.app,bcrimmel@sdzwa.org` — **after owner OK**. Open question below on `bcrimmel10@gmail.com`.
5. Post-deploy smoke test (in the prompt-2 delivery message).
6. Give me a valid Stripe key (test and, when ready, live) → run `scripts/stripe-orphan-sessions.ts` → owner refunds by hand.
7. Prompt 3: billing (License ↔ Stripe, team codes, CompanyTeamLink, company logins, webhook idempotency, remove pre-auth flow).

## Marketing site (www.tenly.us)
- Netlify static site, manual drag-and-drop, was not in the repo. Downloaded 2026-11-11 into `marketing-site/` (index.html + 7 PNGs) and fixed: locked pricing, "leader", no zone labels, no "anonymized", names-never-shared promise, testimonials removed (unconfirmed quotes; restorable from git history of the first `marketing-site/` commit), all 4 CTAs → `https://tenly-five.vercel.app/register`. Old `marketing/` folder deleted (superseded).
- **Live app URL is `tenly-five.vercel.app`**, not `tenly-xi` (404) — CLAUDE.md corrected. `app.tenly.us` does not resolve. `tenly.onrender.com/health` did not answer (timeout) when checked — Render instance likely asleep/free tier.
- Owner uploads `C:\Projects\Tenly\marketing-site\` to Netlify; then verify with the commands in `marketing-site/README.md`.
- P1: connect Netlify to the repo (`marketing-site/` as publish dir, no build command) so pushes deploy.

## Open decisions (owner)
- Testimonials on www.tenly.us: were the three quotes from real users? If yes, say so and I restore the section with "leader" wording.
- Is `bcrimmel10@gmail.com` also a founder/comp account (`billing_exempt`)? Backfill currently marks only `demo@tenly.app` and `bcrimmel@sdzwa.org`.
- Contact address: `hello@tenly.app` is still the constant in `client/src/lib/plans.ts` (unreachable UI). Site is tenly.us.
- What deploys `tenly.us`? The repo's `marketing/index.html` now has the locked pricing, but the live site is not in this repo's deploy path.
- Email: SMTP vs Resend. Until set, invites and digests do not send.

## P1 backlog carried
- AES-256 field encryption of PII (plan in audit §2 PII row).
- Leader pages only show `teams[0]`; multi-team leaders need a switcher.
- Chart.js loaded from jsdelivr at runtime (bundle it); route code-splitting (727 KB chunk).
- Structured logs (pino); client tests; remaining theme-token cleanup; zod 4 / node-cron 4 / nodemailer upgrades (breaking) and dropping native `bcrypt` for `bcryptjs` (removes the critical `tar` advisory).
- Squash the overlapping init migrations for fresh installs.

## Rollback
Render: redeploy previous deploy from the dashboard (the new migration is additive; the old code ignores the `License` table and new indexes, so no down-migration is needed). Vercel: promote the previous deployment. DB: `pg_restore --clean --dbname=<prod> tenly-prod-2026-11-11.dump` only as a last resort — it discards everything written after the backup.
