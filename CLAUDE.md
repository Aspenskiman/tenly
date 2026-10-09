# Tenly — CLAUDE.md

> "Stop asking 'How are you doing?' — start knowing."
> Tenly gives leaders a simple, shared language for human connection. After every 1:1, a leader logs a Tenly score (1–10). Over time those numbers reveal who's thriving and who needs attention — before it's too late.

**The score is always logged by the leader after a real conversation, never by the employee.** This is a core product decision, not an oversight.

---

## CANONICAL PRICING — never deviate from this

| Prisma Enum  | Customer Name | Price    | Member Limit |
|--------------|---------------|----------|--------------|
| FREE         | Connect       | $0       | 5            |
| SOLO         | Listen        | $15/mo   | 25           |
| GROWTH       | Align         | $49/mo   | 75           |
| TEAM         | Culture       | $99/mo   | 150          |
| ENTERPRISE   | Elevate       | $199/mo  | 500          |

### Launch offering (decided 2026-10-08)

Only **Connect (free), Listen ($15) and Align ($49)** are shown and sold at launch. Teams over 75 members get a "Talk to us" link. Culture and Elevate stay in the enum and limits table but are hidden; to switch one on, add it to `PAID_PLAN_KEYS` in `server/src/lib/plans.ts` and to `PaidPlanKey` / `PAID_TIERS` in `client/src/lib/plans.ts`, and create its Stripe price.

All prices, plan names, member limits, and Prisma enum values anywhere in the codebase must match this table exactly. Do not invent, assume, or derive pricing from old code — come back to this table.

---

## Tech Stack

| Layer      | Technology                                               |
|------------|----------------------------------------------------------|
| Frontend   | React 18 + TypeScript + Vite + Tailwind CSS + Recharts   |
| Backend    | Node.js + Express + TypeScript                           |
| Database   | PostgreSQL + Prisma ORM                                  |
| Auth       | JWT (15 min access) + Refresh tokens (7 days), httpOnly cookies |
| Email      | Nodemailer — console transport in dev, SMTP in prod      |
| Scheduler  | node-cron — weekly digest every Monday 7 AM ET           |
| Payments   | Stripe (Checkout + webhooks)                             |
| Deployment | Backend → Render, Frontend → Vercel                      |

---

## Project Structure

```
tenly/
├── client/                         # React + Vite + TypeScript
│   ├── .env.production             # VITE_API_URL for production
│   ├── vercel.json
│   └── src/
│       ├── api/
│       │   ├── auth.ts             # login, register, me, refresh, logout
│       │   ├── billing.ts          # getPlanStatus, createCheckoutSession (post-auth upgrade)
│       │   ├── client.ts           # Axios instance (base URL + interceptors)
│       │   ├── invites.ts          # createInvite
│       │   ├── stripe.ts           # createPreAuthCheckoutSession, fetchPreAuthSession
│       │   └── teams.ts            # getAllTeams, getCompanyStats, getCompanyManagers, patchTeam
│       ├── components/
│       │   ├── Layout.tsx
│       │   ├── Navbar.tsx
│       │   ├── PlanModal.tsx       # Shows all plan tiers, handles post-auth upgrade
│       │   ├── ProtectedRoute.tsx
│       │   └── UpgradeModal.tsx    # Shown when member limit hit; triggers Stripe checkout
│       ├── context/
│       │   └── AuthContext.tsx
│       ├── lib/
│       │   ├── scores.ts           # Score color/label helpers
│       │   └── theme.ts            # Dark purple design system tokens
│       └── pages/
│           ├── BillingSuccess.tsx
│           ├── CreatorDashboard.tsx   # Company admin: teams, invites, stats (creator role)
│           ├── ExecutiveDashboard.tsx # Company-wide read-only view (executive role)
│           ├── InviteAccept.tsx       # Token-based invite acceptance
│           ├── LogScore.tsx           # Log a happiness entry
│           ├── Login.tsx / Register.tsx / SetupCompany.tsx
│           ├── ManagerDashboard.tsx / TeamDashboard.tsx
│           ├── MemberDashboard.tsx    # Per-member score history + trend
│           ├── TeamRoster.tsx
│           └── WeeklyDigest.tsx
├── server/
│   ├── .env                        # Local dev secrets (never commit real values)
│   ├── render.yaml                 # Render deployment config
│   └── src/
│       ├── index.ts                # Express app entrypoint
│       ├── controllers/
│       │   ├── authController.ts   # register, registerCreator, login, logout, refresh, me
│       │   ├── billingController.ts# getPlanStatus, createCheckout (post-auth)
│       │   ├── entryController.ts  # Log + retrieve happiness entries
│       │   ├── inviteController.ts # createInvite, getInvite, acceptInvite
│       │   ├── memberController.ts # addMember, archiveMember (enforces member limits)
│       │   ├── stripeController.ts # Pre-auth checkout, session retrieval, pre-auth webhook
│       │   └── teamController.ts   # CRUD for teams, company stats, managers
│       ├── middleware/
│       │   ├── auth.ts             # requireAuth, requireRole
│       │   ├── errorHandler.ts
│       │   ├── rateLimiter.ts
│       │   └── validate.ts         # Zod schema validation middleware
│       ├── routes/
│       │   ├── auth.ts             # /api/auth/*
│       │   ├── billing.ts          # /api/billing/* (plan status, post-auth checkout, webhook)
│       │   ├── executive.ts        # /api/company/* (executive-only read)
│       │   ├── invites.ts          # /api/invites/*
│       │   ├── stripe.ts           # /api/stripe/* (pre-auth checkout, session, webhook)
│       │   └── teams.ts            # /api/teams/* (team + member + entry management)
│       ├── services/
│       │   ├── emailService.ts     # sendInviteEmail, sendWeeklyDigest
│       │   ├── schedulerService.ts # node-cron weekly digest job
│       │   ├── stripeService.ts    # Stripe client, PRICE_IDS, checkout + webhook helpers
│       │   └── trendService.ts     # calculateTrend (recentAvg, trend direction)
│       └── types/
│           └── index.ts            # AuthPayload, AuthRequest
├── server/prisma/
│   ├── schema.prisma               # 6 models: Company, User, Team, TeamMember, HappinessEntry, RefreshToken, Invite
│   ├── seed.ts                     # Acme Corp demo data (3 teams, 11 members, 90 days)
│   ├── demo-seed.ts                # (present, purpose TBD)
│   └── migrations/                 # Prisma migration history
├── docs/superpowers/plans/         # Implementation plans
├── BRIEFS/                         # Project status briefs
├── tenly-video/                    # Remotion video project (separate from main app)
├── marketing/                      # Static marketing page
├── docker-compose.yml              # Local Postgres + app setup
├── .env.example                    # Template for server/.env
└── README.md
```

---

## Roles

| Role        | Access                                                              |
|-------------|---------------------------------------------------------------------|
| `manager`   | Own teams only — log scores, roster, member dashboards             |
| `executive` | Company-wide read-only — all teams, aggregate scores               |
| `creator`   | Company admin — create/rename teams, invite managers, company stats |

The `creator` role is created via the pre-auth Stripe flow (`/setup-company` → payment → `/register`). Regular managers register directly or via invite link.

---

## Two Stripe Flows

**Pre-auth flow** (new company onboarding):
`/setup-company` → `POST /api/stripe/create-checkout-session` → Stripe checkout → `/register?session_id=...` → `POST /api/auth/register-creator`

**Post-auth flow** (upgrade after account creation):
PlanModal / UpgradeModal → `POST /api/billing/checkout` → Stripe checkout → `/billing/success?session_id=...`

Webhooks:
- `/api/billing/webhook` — the one endpoint to register in Stripe. Updates `Company.plan` on checkout and subscription events for both flows, and downgrades to FREE on cancellation.
- `/api/stripe/webhook` — optional. Hydrates user Stripe fields on pre-auth checkout completion. Registration already stores the Stripe IDs on the company.

Both webhook routes require raw body (configured before `express.json()` in `index.ts`).

---

## Key Files

| File | Purpose |
|------|---------|
| `server/.env` | Local dev secrets — JWT, DB, Stripe, SMTP |
| `server/prisma/schema.prisma` | Source of truth for DB schema and enums |
| `server/src/services/stripeService.ts` | Stripe client, PRICE_IDS map, all Stripe helpers |
| `server/src/controllers/billingController.ts` | Plan status and upgrade checkout |
| `server/src/controllers/authController.ts` | `mapStripeTierToDb` maps Stripe session tier → DB plan |
| `client/src/lib/theme.ts` | All design tokens (colors, spacing) — never hardcode colors |
| `client/src/api/client.ts` | Axios base instance with auth interceptors |

---

## Dev Commands

### Server
```bash
cd server
npm install
npm run dev              # ts-node-dev watch mode on port 3001
npm run build            # tsc → dist/
npm start                # node dist/index.js
npx prisma studio        # DB GUI
npx prisma migrate dev   # create + apply migration
npm run db:seed          # seed with Acme Corp demo data
```

### Client
```bash
cd client
npm install
npm run dev              # Vite dev server on port 5173
npm run build            # tsc + vite build → dist/
```

### Docker (local Postgres)
```bash
docker-compose up -d
```

---

## Environment Variables

### `server/.env` (local dev)

| Variable               | Used By                  | Note                                     |
|------------------------|--------------------------|------------------------------------------|
| `DATABASE_URL`         | Prisma                   | Postgres connection string               |
| `JWT_SECRET`           | auth middleware, controllers | Access token signing — **not** JWT_ACCESS_SECRET |
| `JWT_REFRESH_SECRET`   | authController           | Refresh token signing                    |
| `JWT_ACCESS_EXPIRY`    | (unused in code)         | Code hardcodes '15m'                     |
| `JWT_REFRESH_EXPIRY`   | (unused in code)         | Code hardcodes '7d'                      |
| `PORT`                 | Express                  | Default 3000; dev overrides to 3001      |
| `NODE_ENV`             | General                  | 'development' or 'production'            |
| `CLIENT_URL`           | CORS, redirect URLs      | Dev: http://localhost:5173               |
| `EMAIL_TRANSPORT`      | emailService             | 'console' (dev) or 'smtp' (prod)        |
| `SMTP_HOST`            | emailService             | Only if EMAIL_TRANSPORT=smtp             |
| `SMTP_PORT`            | emailService             | Default 587                              |
| `SMTP_USER`            | emailService             | SMTP auth username                       |
| `SMTP_PASS`            | emailService             | SMTP auth password                       |
| `EMAIL_FROM`           | emailService             | Default: noreply@tenly.app               |
| `STRIPE_SECRET_KEY`    | stripeService            | sk_test_... or sk_live_...               |
| `STRIPE_WEBHOOK_SECRET`| stripeService, stripeController | whsec_... from Stripe CLI or Dashboard |
| `STRIPE_SOLO_PRICE_ID` | stripeService PRICE_IDS  | price_... from Stripe Dashboard          |
| `STRIPE_GROWTH_PRICE_ID` | stripeService PRICE_IDS | price_... from Stripe Dashboard (Align)  |
| `STRIPE_PREAUTH_WEBHOOK_SECRET` | stripeController | Optional. Only if `/api/stripe/webhook` is registered in Stripe as a second endpoint |

### `client/.env.production` (Vercel)

| Variable       | Value                          |
|----------------|--------------------------------|
| `VITE_API_URL` | https://tenly.onrender.com     |

---

## Deployment

### Backend → Render
- Service name: `tenly-api`
- Root dir: `server/`
- Build: `npm install --include=dev && npx prisma generate && npm run build`
- Start: `node dist/index.js`
- Start: `npx prisma db push --skip-generate && node dist/index.js`. Never add `--force-reset` or the seed here: it wipes production data on every start.
- Migration history under `prisma/migrations` has two overlapping init migrations, so `prisma migrate deploy` does not work on a fresh database until they are squashed.
- Env vars set in Render Dashboard (see `render.yaml` for the full list)

### Frontend → Vercel
- Root dir: `client/`
- Build command: `npm run build`
- Output dir: `dist/`
- Env var: `VITE_API_URL=https://tenly.onrender.com`

Live URLs:
- Frontend: https://tenly-xi.vercel.app
- Backend: https://tenly.onrender.com

---

## Current State / Active Work

**Read `BRIEFS/TENLY_STATUS.md` before doing anything.** It is the source of truth for what is built, what is on which branch, and what blocks launch. Update it at the end of every working session, in the same commit as the work.

The pricing reconciliation plan (`docs/superpowers/plans/2026-05-16-pricing-tier-reconciliation.md`) is implemented on `feat/launch-pricing`. It is kept for reference only.

---

## Seed Data

Demo company: **Acme Corp**

| Role      | Email               | Password |
|-----------|---------------------|----------|
| Executive | exec@acme.com       | password |
| Creator   | manager1@acme.com   | password |
| Manager   | manager2@acme.com   | password |
| Manager   | manager3@acme.com   | password |

Notable members: Bob Nguyen (↓ downward trend), Frank Torres (↑ upward trend)

---

## Brand / Vocabulary

- "picture" not "dashboard" (in copy)
- "story" not "history"
- "signals" not "data"
- Score range: 1–10, logged by leader, never by employee
- The score creates a shared language — "What's your Tenly score?" vs "How are you doing?"
