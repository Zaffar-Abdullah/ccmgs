<div align="center">

<img src="public/brand/ccmgs-mark.svg" alt="CCMGS logo" width="88" height="88" />

# CCMGS
### Campus Club Management & Governance System

A web platform for running university clubs — from student accounts and club membership
to events, QR check-in and verifiable certificates — with every rule enforced inside the database.

[![CI](https://github.com/Zaffar-Abdullah/ccmgs/actions/workflows/ci.yml/badge.svg)](https://github.com/Zaffar-Abdullah/ccmgs/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-336791?logo=postgresql&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)

**Live:** [ccmgs.vercel.app](https://ccmgs.vercel.app) · **Demo guide:** [English](docs/walkthrough.md) / [বাংলা](docs/walkthrough.bn.md)

</div>

<p align="center">
  <img src="docs/assets/screenshot-landing.png" alt="CCMGS landing page with the sign-up to certificate flow and a certificate check form" width="49%" />
  <img src="docs/assets/screenshot-sign-in.png" alt="CCMGS sign-in page" width="49%" />
</p>

---

## Academic context

| | |
|---|---|
| **University** | Daffodil International University |
| **Department** | Information and Communication Engineering |
| **Courses** | ICE 3243 — Database Management Systems<br>ICE 3244 — Database Management System Lab |
| **Course teacher** | Adnan Ibney Faruq |
| **Semester** | Fall 2026 |
| **Group** | 12 |

## Team

| Name | Student ID | GitHub | Responsibility |
|---|---|---|---|
| Mahmuda Anjum Shamme | 242-50-056 | [@Shamme123](https://github.com/Shamme123) | Project foundation, accounts and authentication, admin governance, roles and permissions, audit log |
| Md. Abdulla Hasan | 242-50-058 | [@abdullah-pixel-bd](https://github.com/abdullah-pixel-bd) | Club profiles, membership, moderators, notices, real-time chat, meetings and tasks |
| Zaffar Abdullah | 242-50-059 | [@Zaffar-Abdullah](https://github.com/Zaffar-Abdullah) | Events and venues, registration and waitlist, QR check-in, certificates, notifications, reports, deployment |

Each member developed their module on a separate branch and merged it through a reviewed pull request.

## The problem

Clubs in a department are usually run through scattered forms, group chats and spreadsheets.
Membership lists go out of date, events get overbooked, attendance is taken on paper and
certificates cannot be checked. CCMGS brings these into one system with clear roles and a full audit trail.

## Features

| Role | What they can do |
|---|---|
| **Student** | Sign up with a university email (approved by an admin) · apply to clubs · read notices · chat with their club · register for events (automatic waitlist when full) · show a QR ticket · give feedback · download and share certificates |
| **Club Head** | Review applications · manage members · appoint Moderators and choose their permissions · post notices · plan meetings and tasks · create and publish events · run QR check-in · issue certificates · view club reports and export CSV |
| **Moderator** | Only the permissions the Head delegates (for example notices, chat moderation, check-in) |
| **Master Admin** | Approve accounts · create clubs and appoint Heads · manage venues and allowed email domains · view platform reports, system health and the audit log |
| **Anyone** | Browse the club directory · verify a certificate at `/verify/<code>` |

## Database highlights

This project is built around the database. Full details, with ER diagrams, are in
**[docs/database-design.md](docs/database-design.md)**.

- **38 tables** in PostgreSQL, created by 18 ordered migrations
- **76 foreign keys, 109 check constraints, 12 partial unique indexes** encode the business rules
- **Exclusion constraint** makes double-booking a venue impossible
- **Row-level locking** keeps event capacity correct under simultaneous registrations — tested with 30 parallel sessions for 10 seats
- **Row Level Security on every table**; all writes go through permission-checked stored functions
- **Append-only audit log** protected by triggers
- **104 automated database tests** (pgTAP) on constraints, policies and functions

```mermaid
flowchart LR
    B[Browser] --> N[Next.js on Vercel]
    N -->|signed-in user, RLS| P[(PostgreSQL<br/>Supabase)]
    B <-->|private channels| R[Realtime chat]
    R --- P
    C[pg_cron] -->|every 5 min| N
    N --> E[Resend email]
```

## Tech stack

| Layer | Technology |
|---|---|
| Frontend and server | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Database and auth | Supabase: PostgreSQL, Auth, Row Level Security, Realtime, Storage, pg_cron |
| Email | Resend |
| Hosting | Vercel |
| Testing | Vitest (unit), pgTAP (database), Playwright (browser), GitHub Actions (CI) |

## Getting started

Requirements: Node.js 22 and Docker Desktop.

```bash
git clone https://github.com/Zaffar-Abdullah/ccmgs.git
cd ccmgs
npm ci
npx supabase start             # local database, auth and email inbox
npx supabase db reset          # applies all migrations and the seed
cp .env.example .env.local     # then paste the local keys printed by `supabase start`
npm run dev                    # http://localhost:3000
```

To create the first admin, sign up with an
`@example.edu` address, complete the profile, then run in the local SQL editor (http://localhost:54323):

```sql
select app.bootstrap_master_admin('you@example.edu');
```

### Demo data

`supabase/seeds/demo/demo_data.sql` adds a clearly labelled, fictional data set — three clubs, thirteen
accounts, events with check-ins, certificates and a waitlist — for demonstrations. Set a password on its
first line, then run it once in the SQL editor. The [walkthrough](docs/walkthrough.md) uses it step by step.

## Tests

```bash
npm run check                                   # type check, lint, unit tests
npm run db:test                                 # database tests
npm run test:e2e                                # browser tests
bash scripts/load/registration-race.sh 30 10    # concurrency test
```

## Documentation

| Document | Contents |
|---|---|
| [Database design](docs/database-design.md) | ER diagrams, constraints, transactions, security model, normalization |
| [Architecture](docs/architecture.md) | System overview, request flow, how each module works |
| [Metrics](docs/metrics.md) | Definitions of every KPI in the reports |
| [Testing](docs/testing.md) | Test layers and the manual acceptance test |
| [Deployment](docs/deployment.md) | Supabase and Vercel setup, scheduled jobs, demo data, updates, backups |
| [Walkthrough](docs/walkthrough.md) · [বাংলা](docs/walkthrough.bn.md) | A to Z demonstration script with narration |

## Project structure

```
supabase/migrations/   schema, constraints, RLS policies and stored functions
supabase/tests/        pgTAP database tests
src/app/               pages and API routes (Next.js App Router)
src/modules/           feature code: actions, queries and components per module
src/lib/               Supabase clients, auth helpers, formatting
tests/e2e/             Playwright browser tests
scripts/load/          concurrency load test
docs/                  project documentation and screenshots
public/brand/          logo files
```

## Security

Secrets are set only in the Supabase and Vercel dashboards and are never committed.
To report a security problem, contact the team privately instead of opening a public issue.

---

<div align="center">
<sub>Developed by Group 12 · Department of Information and Communication Engineering · Daffodil International University · Fall 2026</sub>
</div>
