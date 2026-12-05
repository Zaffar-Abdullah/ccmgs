# CCMGS — Campus Club Management & Governance System

A web app for running university clubs: student accounts with admin approval, club membership,
moderators with limited permissions, notices, real-time chat, meetings and tasks, events with
capacity and waitlists, QR check-in, feedback, verifiable PDF certificates, reports and an audit log.

## Stack

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Supabase (Postgres, Auth, RLS, Realtime, Storage, pg_cron) ·
Resend (email) · Vercel (hosting) · Vitest, pgTAP and Playwright (tests)

## Run locally

Requirements: Node 22, Docker (for local Supabase).

```bash
npm ci
npx supabase start             # local database, auth and test inbox
npx supabase db reset          # applies migrations and the seed
cp .env.example .env.local     # then paste the local keys printed by `supabase start`
npm run dev                    # http://localhost:3000
```

Local emails appear in the test inbox at http://localhost:54324.
To create the first admin, sign up with an `@example.edu` address, confirm it from the inbox, then run
`select app.bootstrap_master_admin('you@example.edu');` in the local SQL editor (http://localhost:54323).

## Tests

```bash
npm run check        # type check + lint + unit tests
npm run db:test      # database tests (needs supabase start)
npm run test:e2e     # browser tests (needs supabase start)
```

Details: [docs/testing.md](docs/testing.md).

## Project layout

```
supabase/migrations/   database schema, RLS policies and business rules (Postgres functions)
supabase/tests/        pgTAP database tests
src/app/               pages and API routes (App Router)
src/modules/           feature code: actions, queries and components per module
src/lib/               Supabase clients, auth context, formatting helpers
tests/e2e/             Playwright tests
docs/                  deployment, testing, metrics and viva notes
```

## Team and modules

| Member | GitHub | Module |
|---|---|---|
| Shamme | @Shamme123 | Accounts, authentication, admin governance, roles, audit log, project foundation |
| Abdulla | @abdullah-pixel-bd | Club profiles, membership, moderators, notices, chat, meetings, tasks |
| Zaffar | @Zaffar-Abdullah | Events, venues, registration and waitlist, check-in, feedback, certificates, notifications, reports |

## Deployment

See [docs/deployment.md](docs/deployment.md). Secrets are set only in the Supabase and Vercel dashboards.

## Security notes

- Every table uses Row Level Security; writes go through permission-checked Postgres functions.
- The Supabase secret key, Resend key and job secret are server-only and never committed.
- Found a security problem? Open a private report to the maintainers instead of a public issue.
