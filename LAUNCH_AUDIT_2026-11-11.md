# Tenly Launch Audit — 2026-11-11

**Branch audited:** `feat/launch-pricing` (local, unpushed; 3 commits ahead of `feat/tenly-demo-video`, which is itself 20 commits ahead of `main`).
**Mode:** read-only. No code changed. No seeds, migrations or wipes run. Client (`tsc && vite build`) and server (`tsc --noEmit`) both pass.

Severity: **P0** blocks launch · **P1** this week · **P2** backlog.

---

## 0. Premise check — things this prompt assumes that are not in this repo

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| P0 | Scope | repo-wide | No `cryptoService`, `tokenService`, `auditService`, `inviteService`; no AES-256 field encryption of PII; no Anthropic/AI nudge endpoint; no Resend; no Sentry; no team code; no `app.tenly.us` anywhere in code, env or docs. `SESSION_MEMORY_*.md` / `MEMORY_DEV_*.md` do not exist in the repo. Only `emailService` (nodemailer) exists. | Confirm whether these live in another working folder/repo or are target state. Everything below audits what is actually in `Aspenskiman/tenly`. If they exist elsewhere, this audit must be re-run against that tree before launch. | n/a — confirmed absent; prompt 2 rules are source of truth |

---

## 1. Rule conflicts (locked product rules)

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| P0 | Company Dashboard | `server/src/controllers/entryController.ts:61-88`, `server/src/routes/executive.ts:9` | `GET /api/company/entries` returns every team with every member's **name, individual scores and notes**, plus the leader's name. Role gate allows `executive` **and `manager`**, so any leader can read every other team's notes company-wide. Violates "company roles get pre-aggregated data only". | Replace with an aggregate endpoint: company avg + weekly trend; per team (alphabetical, name only) avg + trend + participation rate. Compute in SQL/Prisma groupBy server-side. Remove `manager` from the role list. | fixed — endpoint removed; /api/company/overview is aggregate-only (authz.test.ts) |
| P0 | Company Dashboard | `server/src/controllers/teamController.ts:26-44`, `routes/executive.ts:8` | `GET /api/company/teams` returns member names/emails and leader name/email to `executive`. | For non-creator roles return `{id, name, memberCount}` only. | fixed — no members; leader fields only for creator |
| P0 | Company Dashboard | `client/src/pages/ExecutiveDashboard.tsx:258,375-376` (lowest-first sort), `:130-131` (rank badge), `:133` (leader name), `:173-232` (expandable member list with per-member avgs), `:254-256,320` ("Needs Attention" count), `:317` ("Engagement Score"), `:383` ("Attention directed to lowest-performing teams first"), `:118` (score-coloured accent bar per team) | Every retired element is still present. | Rebuild as Company Dashboard per locked spec: alphabetical, team name only, avg + trend + participation, no ranking/colouring/alerts. | fixed — rebuilt as CompanyDashboard.tsx |
| P0 | Company Dashboard | `client/src/App.tsx:79-86` | `/executive` route has `ProtectedRoute` with no `role` — any signed-in user can open it. | Gate to company roles; server fix above is the real control. | fixed — /company gated to executive+creator; /executive redirects |
| P1 | Scores are not KPIs | `client/src/pages/LogScore.tsx:8-12` | `suggestionAccent()` colours the prompt card green ≥8, yellow ≥5, orange <5 — good/bad colour coding outside the violet ramp. | Use `theme.accent` / the violet ramp only. | fixed — violet ramp only |
| P1 | Scores are not KPIs | `client/src/pages/TeamDashboard.tsx:310-311,400,424`; `client/src/pages/WeeklyDigest.tsx:58-73,111,137` | Members bucketed as "Lean In / Needs Attention" vs "Doing Well" by score threshold (<5, ≥7, <6). Leader-facing, but still copy implying a score is better. | Rename to direction-only buckets ("Trending down / Steady / Trending up") or drop the buckets and sort by last check-in date. | fixed — Trending down / Steady / Trending up |
| P1 | "leader" not "manager" | `server/src/services/emailService.ts:51` ("as a team manager"), `:88` ("because you're a manager"), `:73-76,86` ("members flagged", "At-risk", "Members to check in with") | Email copy uses retired vocabulary and at-risk framing. | Reword; digest should list members by last check-in, not flag them. | fixed — leader wording, no at-risk framing, HTML-escaped |
| P1 | Marketing copy | `marketing/index.html:595` ("who's thriving"), `:736` ("already thriving"), `:727` ("before it's a crisis") | Zone-label vocabulary in hero and body copy. | Reword. | fixed |
| P1 | Marketing links | `marketing/index.html:575,577,598,765,779,780` | All CTAs point at `https://tenly-xi.vercel.app/...`, not `app.tenly.us`. | Point at the production domain once DNS is set. | fixed — app.tenly.us |
| P1 | Marketing pricing | `marketing/index.html` (none), `BRIEFS/TENLY_STATUS.md §4.7` | Repo marketing page has **no pricing section**; the brief says live tenly.us shows "Listen $12 unlimited / Team $49". Whatever is live is not in this repo. | Owner: find what deploys tenly.us; replace with the locked pricing table. | fixed — live site downloaded to marketing-site/, locked pricing applied; owner uploads to Netlify |
| P1 | Old pricing in app | `client/src/lib/plans.ts:19-91`, `client/src/components/Navbar.tsx:8-15` (Connect/Listen/Align/Culture/Elevate/Architect badges), `UpgradeModal.tsx:37-79` ($15/$49, "Connect plan supports up to 5 members" hard-coded), `PlanModal.tsx`, `SetupCompany.tsx`, `server/src/lib/plans.ts`, `server/src/services/stripeService.ts:10-19` ($1500/$4900 inline prices) | Entire UI and server implement the retired tier model. | Replaced by the new billing build (section 6). | deferred to prompt 3 — hidden behind BILLING_ENABLED/VITE_BILLING_ENABLED |
| P2 | Member email | `client/src/pages/TeamRoster.tsx:134-140`, `server/src/routes/teams.ts:14` | "Email (optional)" field on Add Member. Nothing uses it (confirmed: no code emails members), so it is rule-compliant but misleading. | Remove from UI; keep the DB column. | fixed — field removed |
| P2 | theme.ts is source of truth | `client/src/pages/ExecutiveDashboard.tsx:12-25` (private `P` palette), `TeamDashboard.tsx:15` (`CHART_COLORS` rainbow), `Layout.tsx:5`, `Navbar.tsx` (hex literals throughout), `LogScore.tsx:175-176` | Hard-coded colours bypass `theme.ts`. | Migrate to `theme` tokens; per-member lines on the team chart should use violet-ramp variants. | P1 backlog — partially (Navbar, LogScore, buckets); rest remains |
| — | MemberDashboard | `client/src/pages/MemberDashboard.tsx` | **Leader's view — keep.** Route is `/members/:memberId` under `ProtectedRoute role="manager"`, data comes from `getMyTeams`/`getTeamSummary`. No member-facing route, login, invite or self-entry exists anywhere (all unauthenticated routes: register, register-creator, login, refresh, invite accept (leaders), Stripe pre-auth, webhooks). | None. | kept |

---

## 2. Security

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| P0 | IDOR | `server/src/routes/teams.ts:34`, `server/src/controllers/entryController.ts:38-59` | `GET /api/teams/members/:memberId/entries` has `requireAuth` only; the query filters by `team_member_id` alone. **Any signed-in user in any company** can read any member's scores and notes by UUID. | Join through `team.manager_id = userId` (creator: `team.company_id = companyId`); 404 otherwise. Add a regression test. | fixed — findOwnedMember (authz.test.ts) |
| P0 | Tenant join | `server/src/controllers/authController.ts:21,203-213` | `POST /api/auth/register` accepts `companyId`; anyone who knows a company UUID (returned by `/me`, login, every response) can create a leader account inside that company with no invite. Ex-employees can re-join forever. | Remove `companyId` from `registerSchema`; join only via invite. | fixed — companyId removed from registerSchema |
| P0 | Rate limiting | `server/src/middleware/rateLimiter.ts` (defined), `routes/*.ts` (never imported) | No limiter is applied to any route. Login, register, refresh, invite accept, checkout, invite lookup are unlimited. Defined limits are 500/min anyway. No `app.set('trust proxy', 1)`, so once applied, Render's proxy IP would be rate-limited as one client. | Apply: auth 10/15 min per IP+email, refresh 30/15 min, invites + team-code lookup 20/15 min, checkout 10/hour. Set `trust proxy`. | fixed — loginLimiter 10/15m, register 5, refresh 60, invites 30/10, checkout 10/h; trust proxy |
| P0 | CORS | `server/src/index.ts:17-35` | `origin.includes('vercel.app') \|\| origin.includes('localhost') \|\| origin.includes('render.com')` with `credentials: true`. `https://localhost.attacker.com` and any Vercel preview of anyone's project pass. Combined with `sameSite: 'none'` cookies this is a CSRF/credentialed-read hole. | Exact allowlist from `CORS_ORIGINS` env (`https://app.tenly.us`, dev localhost). Reject everything else. | fixed — exact-match CORS_ORIGINS |
| P1 | Input validation | `server/src/routes/teams.ts:25` (`PATCH /teams/:id` no schema), `entryController.ts:41-44,63-65,93-96` (`days` → `parseInt` → NaN → Invalid Date → Prisma 500), `stripeController.ts:14`, `billingController.ts:32` (manual checks, no Zod) | Not every input is Zod-validated; bad query params crash to 500. | Zod on body **and** query for every route; `days` coerced int 1–365. | fixed — PATCH schema, days 1–365 (coerced); checkout routes unreachable |
| P1 | Email HTML injection | `server/src/services/emailService.ts:76,83-85` | Member names, team name and leader name interpolated raw into HTML email. A member named `<img src=x onerror=…>` lands in the leader's inbox unescaped. | HTML-escape every interpolated value (or send text-only). | fixed — escapeHtml |
| P1 | Secrets / dangerous scripts | `server/package.json:12` (`"wipe": "npx ts-node prisma/wipe.ts"`), `server/prisma/wipe.ts`, `server/prisma/seed.ts:112-118` (`deleteMany` on every table), `server/package.json:40` (`prisma.seed`) | Full-wipe scripts run against whatever `DATABASE_URL` is set. `prisma migrate reset` would auto-seed (= wipe). | Guard both with `if (process.env.NODE_ENV === 'production') throw`; remove `prisma.seed` from package.json. | fixed — refuse hosted URLs; prisma.seed removed; scripts renamed *:local |
| P1 | npm audit (server, prod deps) | `server/package-lock.json` | 10 vulns: **critical** `proxy-addr`, `tar` (via bcrypt's node-pre-gyp); **high** `body-parser`, `brace-expansion`, `nodemailer ≤10.1.3`, `zod <4.6.6` (memory exhaustion on oversized input — GHSA-mrhx-c7xc-m3w5); moderate `qs`, `uuid` (via node-cron). | `npm audit fix` for the non-breaking set; plan zod 4 and node-cron 4 upgrades (breaking). Replace `bcrypt` with `bcryptjs` (already a dep) to drop node-pre-gyp/tar. | partial — 7 left (zod/node-cron/nodemailer need breaking upgrades; tar via bcrypt): P1 backlog |
| P1 | npm audit (client, prod deps) | `client/package-lock.json` | 6 vulns, 3 high: `axios`, `follow-redirects`, `form-data`. All fixable without breaking. | `npm audit fix`. | fixed — 2 moderate left (react-router, needs v7) |
| P1 | Third-party script injection | `client/src/pages/TeamDashboard.tsx:172-178`, `MemberDashboard.tsx:163-169` | Chart.js is loaded at runtime from `cdn.jsdelivr.net` even though `chart.js` is in `package.json`. Supply-chain surface, blocks any CSP, breaks offline. | `import Chart from 'chart.js/auto'` and delete the loader. | P1 backlog |
| P1 | Security headers | `server/src/index.ts` | No helmet, no HSTS, no CSP, no `X-Content-Type-Options`. | Add `helmet()` with a CSP that allows only self + Stripe. | fixed — helmet + CSP + compression |
| P2 | JWT | `server/src/controllers/authController.ts:302-354` | Refresh re-issues tokens from the old JWT payload without re-reading the user — role/company changes and deletions take up to 7 days to bite. Concurrent refreshes race (first deletes the hash, second gets 401 → logout). No cleanup of expired `RefreshToken` rows. | Re-load user on refresh; allow a short grace window on rotation; cron to delete expired rows. | P2 backlog |
| P2 | Enumeration | `authController.ts:192-196` (409 "Email already registered"), `:253-257` (no bcrypt compare when user missing → timing) | Email enumeration via register and login timing. | Generic messages; always run a dummy compare. | P2 backlog |
| P2 | Open redirect to Stripe | `stripeController.ts:23-26`, `billingController.ts:38` | `success_url`/`cancel_url` built from the request `Origin` header; fallback is the wrong domain (`tenly-five.vercel.app`). A crafted request yields a Stripe session that returns to an attacker domain. | Build from `CLIENT_URL` only. | P2 backlog (routes unreachable while billing off) |
| P2 | Password policy | `authController.ts:19,33`, `inviteController.ts:22` | `min(8)`, no max. | Add `max(128)`. | fixed — max(128) on register |
| P2 | Invite expiry | `inviteController.ts:93-131`; email says "expires in 7 days" (`emailService.ts:56`) | Tokens never expire. | Add `expires_at`, check on read/accept. | P2 backlog |
| — | Password hashing | `authController.ts:110,198`, `inviteController.ts:139` | bcrypt cost 10 — acceptable. | Keep; raise to 12 when moving to bcryptjs. | kept |
| — | Raw SQL / XSS | repo-wide | No `$queryRaw`/`$executeRaw`; no `dangerouslySetInnerHTML`; React escapes notes. | None. | n/a |
| — | Secrets in repo/history | `git log --all -p` scan | No live keys found. `server/.env` never committed. Only `client/.env.production` (public API URL) and docker-compose dev creds (`tenly:tenly_secret`) in history. | None. | n/a |

---
| P1 | PII encryption | `server/prisma/schema.prisma` (User.name/email, TeamMember.name, HappinessEntry.notes) | PII is stored in plaintext. Locked rule wants AES-256 field encryption; not today. | Plan: (1) add `*_enc` BYTEA columns beside each PII column (additive), (2) `cryptoService` with AES-256-GCM, key from `PII_KEY` env, key id prefix for rotation, (3) dual-write for one release, (4) backfill script, (5) switch reads, (6) blank the plaintext columns in a later migration. Email stays searchable via a separate HMAC-SHA256 `email_hash` column. | deferred — P1 backlog with plan |


## 3. Stability

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| P1 | Process | `server/src/index.ts:60-63` | No `SIGTERM` handler, no `server.close()`, no `prisma.$disconnect()`, no `unhandledRejection`/`uncaughtException` handlers. Render deploys drop in-flight requests; any stray rejection crashes the process (Node ≥15). | Add graceful shutdown with a 10 s drain and process-level handlers that log to Sentry then exit. | fixed — graceful shutdown + process handlers |
| P1 | Prisma | `authController.ts:11`, `teamController.ts:5`, `memberController.ts:6`, `entryController.ts:6`, `stripeController.ts:10`, `billingController.ts:7`, `inviteController.ts:10`, `stripeService.ts:5`, `schedulerService.ts:6` | **Nine** `new PrismaClient()` instances = nine connection pools against one small Postgres. | Single `src/lib/prisma.ts` singleton; set `connection_limit` in `DATABASE_URL`. | fixed — lib/prisma.ts singleton |
| P1 | Client | `client/src/App.tsx`, `main.tsx` | No React error boundary; a render error blanks the whole app with no message. | Root error boundary + per-route boundaries. | fixed — ErrorBoundary at root |
| P1 | Multi-team leaders | `TeamDashboard.tsx:300`, `TeamRoster.tsx:174`, `LogScore.tsx:50`, `WeeklyDigest.tsx:42`, `MemberDashboard.tsx:198` | Every leader page uses `teams?.[0]` — a leader with two teams can never see the second; `MemberDashboard` for a team-2 member shows "Member" with no trend. Creator-created teams are invisible to their leader. | Team switcher, or scope pages by `teamId` param. | P1 backlog |
| P1 | Stripe calls | `stripeService.ts:7` | `new Stripe(key)` with SDK defaults (80 s timeout). No explicit retry/timeout. Server will not boot at all if `STRIPE_SECRET_KEY` is unset (throws at import). | `new Stripe(key, { timeout: 20000, maxNetworkRetries: 2 })`; fail fast with a clear message. | fixed — timeout 20 s, 2 retries |
| P1 | Webhook idempotency | `stripeService.ts:67-137` | Events are not de-duplicated; Stripe retries on timeout (likely on a cold-started free instance) re-run cancel/update logic. | Persist `event.id` in a `StripeEvent` table; skip seen ids. | deferred to prompt 3 (webhooks idle while billing off) |
| P2 | Error handler | `middleware/errorHandler.ts` | Every error → 500 "Internal server error", including malformed JSON (should be 400) and CORS rejections. No 404 handler. | Map known error types; add 404 JSON handler. | fixed — 400 malformed JSON, 413 too large, JSON 404 |
| P2 | Scheduler | `schedulerService.ts:11-29,62-66` | Runs on every instance (duplicate emails if scaled), loads every user/team/member/entry in one query, `SCHEDULER_ENABLED` env is ignored. | Gate on env; single-instance guard; batch by company. | P2 backlog |
| — | AI nudge fallback / Anthropic / Resend | — | Not present in repo (see §0). | n/a | n/a |

---

## 4. Performance and scale

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| P1 | Indexes | `server/prisma/schema.prisma` | Only three unique indexes exist. Postgres does not auto-index FKs. Missing: `User(company_id)`, `Team(company_id)`, `Team(manager_id)`, `TeamMember(team_id, archived_at)`, `HappinessEntry(team_member_id, interaction_date)`, `HappinessEntry(logged_by_user_id)`, `RefreshToken(user_id)`, `RefreshToken(expires_at)`, `Invite(company_id)`, `Invite(team_id)`, `Invite(email, team_id)`, `Company(stripe_subscription_id)` (looked up by `findFirst` in the webhook). | One additive migration with `@@index` lines. Safe for prod. | fixed — migration 20261111000000_license_and_indexes |
| P2 | Unbounded queries | `entryController.ts:41,63,93` | `days` is unbounded (`?days=99999` = full table scan per member); no pagination anywhere. | Clamp 1–365; paginate member history. | fixed — clamped 1–365 (pagination still P2) |
| P2 | Bundle | `client/dist/assets/index-*.js` = **718 KB** (207 KB gzip), one chunk | No route-level code splitting; recharts **and** chart.js both shipped (chart.js via CDN, recharts bundled). | `React.lazy` per route; pick one chart lib. | P2 backlog |
| P2 | Compression | `server/src/index.ts` | No `compression()`. | Add it (Render does not gzip API responses for you). | fixed |
| — | TanStack Query | `client/src/main.tsx:7-9` | `staleTime 30 s`, `retry 1` — reasonable. | None. | kept |
| — | N+1 | controllers | None; nested `include`s are single queries. `getCompanyEntries` and the scheduler load everything but that is a scope issue (§1/§3). | — | n/a |

---

## 5. Observability

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| P1 | Sentry | client + server | Not installed anywhere. | `@sentry/node` + `@sentry/react` with DSNs via env. | fixed — @sentry/node + @sentry/react, no-op without DSN; create DSNs at sentry.io |
| P1 | Health | `server/src/index.ts:46-48` | `/health` returns ok without touching the DB. Render will keep routing to an instance whose DB is gone. | `SELECT 1` via Prisma with a 2 s timeout; 503 on failure. | fixed — SELECT 1 with 2 s timeout → 503 |
| P1 | Logs | repo-wide | `console.*` only, unstructured, with user emails logged in plaintext (`stripeController.ts:98`). | pino (JSON) with request id; never log emails/tokens. | P1 backlog (email no longer logged by the pre-auth webhook path? still console)  |

---

## 6. Billing readiness

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| P0 | Paid sign-up is broken | `client/src/pages/Register.tsx:21`, `server/src/services/stripeService.ts:164` | Stripe `success_url` is `/register?session_id=…`, but `Register.tsx` ignores `session_id` and calls the **free** `/auth/register`. `registerCreator` and `fetchPreAuthSession` (`client/src/api/auth.ts:51`, `api/stripe.ts:18`) have **zero call sites**. A customer pays and gets a free account; the session is never consumed. | Moot under the new model (no pre-auth checkout). Remove the pre-auth flow. | fixed — flow unreachable (BILLING_ENABLED=false); removed in prompt 3 |
| P0 | Model mismatch | `server/src/lib/plans.ts`, `memberController.ts:22-39` (company-wide member cap), `schema.prisma:16-33` (Plan/Tier enums), `stripeService.ts` (one price per plan) | Everything implements per-company tiers. Locked model needs: per-leader license with 90-day trial, metered extra members, per-company dashboard priced per linked member, metered company logins, team codes, link approval. None exists. | New schema (below) + Stripe products: `leader_base` $5.99 (trial 90 d), `extra_member` $1.99 qty, `dashboard_member` $1.99 qty, `extra_login` $2.99 qty. | deferred to prompt 3 — License table landed today |
| P0 | Founder demo account | `server/prisma/demo-seed.ts` (untracked; `demo@tenly.app`), schema | No `billing_exempt`/internal flag exists, so the demo account would be trialled then billed like everyone else. | `License.billing_exempt` + `Company.billing_exempt`; exclude from checkout, webhooks and revenue queries. | fixed — License.billing_exempt; backfill marks demo@tenly.app + bcrimmel@sdzwa.org |
| P1 | Reusable from `feat/launch-pricing` (the "14 modified / 8 untracked" work, now committed as `005a5be`, `a7fe76a`, `4388896`) | `stripeService.ts:67-137` | **Reusable:** webhook signature verification + raw-body wiring (`index.ts:39-40`), `customer.subscription.deleted` → downgrade pattern, stale-event guard, metadata tagging of subscriptions, idempotent "one session → one company" check, Stripe customer creation + persistence, `BillingSuccess` pending-action pattern. **Not reusable:** PRICE_IDS map, Plan/Tier enums and `MEMBER_LIMITS`, `PAID_PLAN_KEYS`, pre-auth checkout, PlanModal/UpgradeModal/SetupCompany UI, `mapPlanToDb`, inline fallback prices. | Keep the webhook skeleton; rewrite handlers around `License`/`Company` subscription items. | noted for prompt 3 |
| P1 | Stripe fields on User | `schema.prisma:57-58`, `stripeController.ts:91-97` | `User.stripe_customer_id/subscription_id` are written by the optional pre-auth webhook and read nowhere. | Leave columns (no drops today); stop writing them. | deferred to prompt 3 |
| P2 | Member cap copy | `UpgradeModal.tsx:37` | Hard-coded "Connect plan supports up to 5 members". | Removed with the modal. | fixed — modal unreachable; PricingModal replaces it |

---

## 7. Production config and deploy

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| P0 | Start command | `server/render.yaml:7` | `startCommand: npx prisma db push --skip-generate && node dist/index.js`. Locked rule: `node dist/index.js` only. `db push` on every boot is a schema mutation with no history and no backup. | Start = `node dist/index.js`. Run `prisma migrate deploy` as Render **Pre-Deploy Command**. | fixed — start = node dist/index.js; migrate deploy as preDeployCommand |
| P0 | Seed in the production build | `server/render.yaml:6` | `buildCommand` compiles `prisma/seed.ts` (which starts with `deleteMany` on every table) into `dist/`. One `npm run db:seed` on the box wipes production. | Build = `npm ci --include=dev && npx prisma generate && npm run build`. | fixed |
| P0 | Migration history | `server/prisma/migrations/20260305000000_init`, `20260510000000_init_complete` | Both create the same tables; `migrate deploy` fails on a fresh DB. Production was built with `db push`, so `_prisma_migrations` almost certainly does not exist there — `migrate deploy` will try to re-create existing tables and fail. | After backup: `prisma migrate resolve --applied` for all three existing migrations against prod (baseline), then squash locally for future fresh installs. Never `reset`. | fixed for prod — _prisma_migrations exists with all 3 applied (failed rows already rolled back); migrate deploy rehearsed on restored copy. Fresh-DB squash still P2 |
| P0 | Backup | — | No evidence a `pg_dump` of the Render DB has ever been taken or restored. | `pg_dump -Fc "$DATABASE_URL" > tenly-2026-11-11.dump`; restore into a throwaway Postgres; count rows. Before any migration. | fixed — C:\Users\bcrim\tenly-backups\tenly-prod-2026-11-11.dump, restored locally, row counts match |
| P1 | Email transport | `server/render.yaml:16-17` | `EMAIL_TRANSPORT: console` is hard-coded in the blueprint → invites and digests never send in prod. Resend is not integrated; `emailService` is SMTP-only. | Env-driven; add Resend (or SMTP creds) with domain verification for `tenly.us`. | partial — env-driven in render.yaml; SMTP/Resend creds still owner task (P1) |
| P1 | CORS / client env | `server/render.yaml:19`, `client/.env.production:1` | `CLIENT_URL` unsynced (unknown value in dashboard); `VITE_API_URL=https://tenly.onrender.com`; no `CORS_ORIGINS`; `app.tenly.us` absent. Fallback origin `tenly-five.vercel.app` (`stripeController.ts:26`, `billingController.ts:38`) is wrong. | Set `CLIENT_URL=https://app.tenly.us`, add `CORS_ORIGINS`, point `VITE_API_URL` at an `api.tenly.us` CNAME to Render, delete fallbacks. | partial — CORS_ORIGINS added; app.tenly.us DNS + Render/Vercel env values are owner tasks |
| P1 | Render tier | not in repo | `render.yaml` sets no `plan:` → free tier by default. Free instances sleep; Stripe webhooks hit a 30–60 s cold start, time out, retry — the idempotency gap (§3) then double-processes. | Starter tier minimum before enabling Stripe webhooks. | owner task — confirm Render tier before billing goes live |
| P1 | `.env.example` | `/.env.example` | Missing `CLIENT_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PREAUTH_WEBHOOK_SECRET`, `SCHEDULER_ENABLED`; still lists `STRIPE_SOLO/GROWTH_PRICE_ID` (retired). No `server/.env.example`. | Rewrite for the new price IDs, `SENTRY_DSN`, `RESEND_API_KEY`, `CORS_ORIGINS`. | fixed — .env.example rewritten |
| P1 | Tests | repo-wide | Zero automated tests. | At minimum: auth, IDOR regression, webhook handlers, aggregate endpoint never leaks member fields. | fixed — 45 server tests (vitest + supertest); client tests still P1 |
| P1 | App domain | DNS / Vercel / Render env | `app.tenly.us` does not resolve; the live app is `tenly-five.vercel.app`. Marketing CTAs and CORS point at the Vercel URL. | Add `app.tenly.us` CNAME → Vercel, add the domain to the Vercel project, then set `CORS_ORIGINS`/`CLIENT_URL` on Render and re-point the marketing CTAs (manual Netlify upload). | P1 backlog — owner decision 2026-11-11: Vercel URL only for launch |
| P1 | Marketing deploy | `marketing-site/` | www.tenly.us is deployed by manual drag-and-drop to Netlify; the repo cannot update it. | Connect the Netlify site to this repo: base `marketing-site`, publish dir `marketing-site`, no build command; branch `main`. | P1 backlog — folder now versioned; live site fixed by manual upload |
| P2 | Stale worktree/branch | `.worktrees/pricing-tier-reconciliation`, branch `feat/pricing-tier-reconciliation` | Superseded. | Delete after merge. | P2 backlog |
| P2 | Deps | `server/package.json` | Both `bcrypt` and `bcryptjs`, both `ts-node-dev` and `tsx`. | Keep `bcryptjs` + `tsx`. | P2 backlog |

---

## 8. Known bugs (reported, not run)

| Severity | Area | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| — | ExecutiveDashboard `scoreColor` conflict | `client/src/pages/ExecutiveDashboard.tsx:6,90` | **Not reproducible on this branch.** `scoreColor` is imported once (line 6) and never redeclared; `tsc && vite build` passes. The pre-refactor file (`02b24c9`) imported `scoreZoneLabel`; commit `74940e5` (violet ramp) removed it. Only a local `trendColor` const (line 93) shadows a lib export name that isn't imported here — harmless. | None; page is being rebuilt anyway. | n/a — page deleted |
| P2 | Seed: `manager1@acme.com` | `server/prisma/seed.ts:139-152`, `seed.ts:112-118` | `manager1` is created with role `creator`, then the company is set to `tier: 'team'` **without** `plan`, so `plan` stays `FREE` (limit 5) while the seed inserts 11 members. Result: creator sees "Connect" badge, every Add Member returns `UPGRADE_REQUIRED`, and `PATCH /teams/:id` cannot assign them as leader because `updateTeam` only accepts `role: 'manager'` (`teamController.ts:63`). The seed also wipes all tables first. | Set `plan` alongside `tier`; allow creators in `updateTeam`; guard the wipe. Do **not** run against prod. | P2 backlog — seed now refuses hosted DBs; not run |

---

## 9. Counts

- **P0: 16** — 1 scope (§0), 4 Company Dashboard (§1), 4 security (§2), 3 billing (§6), 4 deploy/config (§7)
- **P1: 31** — 7 rules/copy, 7 security, 6 stability, 1 performance, 3 observability, 2 billing, 5 config
- **P2: 16**

(Counts are of table rows marked with that severity.)
