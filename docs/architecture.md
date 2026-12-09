# Architecture

## Overview

```mermaid
flowchart LR
    subgraph Browser
        UI[Next.js pages<br/>React Server Components]
        RT[Realtime chat client]
    end
    subgraph Vercel
        SA[Server actions<br/>and route handlers]
        JOB["/api/jobs/email-outbox"]
    end
    subgraph Supabase
        AUTH[Auth<br/>email confirmation]
        PG[(PostgreSQL<br/>RLS + stored functions)]
        REAL[Realtime<br/>private channels]
        ST[Storage<br/>club logos]
        CRON[pg_cron + pg_net]
    end
    RESEND[Resend<br/>email API]

    UI --> SA
    SA -->|user's own session| PG
    SA --> AUTH
    RT <-->|RLS-checked topics| REAL
    REAL --- PG
    SA --> ST
    CRON -->|every 5 min, shared secret| JOB
    JOB -->|server-only key| PG
    JOB --> RESEND
```

## Where each rule lives

| Layer | Responsibility |
|---|---|
| **PostgreSQL** | All business rules: who may do what, capacity, waitlist, duplicates, audit. Enforced by RLS policies, constraints and `SECURITY DEFINER` functions. |
| **Next.js server** | Reads the signed-in user's claims, calls database functions, renders pages. It decides what to *show*, never what is *allowed*. |
| **Browser** | Forms and display. It holds only the publishable key, which grants nothing by itself; every request runs as the signed-in user under RLS. |

The Supabase secret key is used only by the email job route (`src/lib/supabase/admin.ts`) and never reaches the browser.

## Request flow: registering for an event

```mermaid
sequenceDiagram
    actor S as Student
    participant N as Next.js server action
    participant DB as PostgreSQL
    S->>N: Register
    N->>DB: rpc register_for_event(event_id)
    DB->>DB: lock event row (FOR UPDATE)
    DB->>DB: count confirmed seats
    alt seat free
        DB->>DB: insert registration 'confirmed'
    else full, waitlist on
        DB->>DB: insert registration 'waitlisted'
    end
    DB->>DB: write notification + email_outbox row
    DB-->>N: status
    N-->>S: "You are registered" / "You are on the waitlist"
```

## Modules

### Accounts and governance

Sign-up is limited to the university's email domains by a Postgres hook that runs before Supabase Auth
creates the user. After email confirmation the student completes a profile and waits for an administrator.

```
signed up → email confirmed → profile submitted (pending_approval) → active
                                                   ↘ rejected / suspended
```

Roles: platform administrators (`platform_admins`), and per club one Head and any number of Moderators
(`club_role_assignments`). A Moderator's rights are a list of permission codes chosen by the Head; codes
reserved for the Head cannot be delegated. Server code verifies the session with `getClaims()`, which checks
the token signature, instead of trusting cookie contents.

### Clubs, membership and communication

- Club directory is public; club workspaces need an active account.
- Applications follow `pending → approved / rejected / withdrawn`; approval creates the membership.
- Notices are per club or platform-wide, with read tracking.
- Chat uses Supabase Realtime **private** channels. Access to a channel is derived from the current
  membership by an RLS policy on `realtime.messages`, so a removed member stops receiving messages at once.
  Broadcasts carry only ids; message text is read through RLS.
- Moderation: members report messages, moderators resolve reports and can mute a user for a set time.
  Text of deleted messages is cleared after 30 days.
- Meetings record attendance; every task status change is written to a history table by the same function that changes it.

### Events, attendance and certificates

- Venues are booked by an exclusion constraint, so overlapping confirmed bookings are impossible.
- Registration handles capacity and an automatic waitlist (see the sequence above).
- Check-in: each ticket shows a QR code with a single-use random token; the database stores only its
  SHA-256 hash. Organizers scan with a phone camera or check students in manually with a reason.
- Only students who were checked in can leave feedback (rating 1–5). After the event is marked completed,
  the organizer issues PDF certificates to attendees. Each certificate has a verification code; `/verify/<code>` is public and shows *valid*, *revoked* or *replaced*.

### Notifications and scheduled jobs

Actions write an in-app notification and, when email is enabled for the platform and the user has not turned that type off, an `email_outbox` row in the same transaction.
`pg_cron` calls the email route every five minutes with a shared secret; the route sends through Resend
and records the result. Other scheduled jobs: event reminders (hourly), membership expiry and cleanup (daily).
Their history is visible under **Admin → System health**.

### Reports

Club and platform reports are computed live by SQL functions. Definitions are in [metrics.md](metrics.md).
CSV exports check the `reports.view` permission and are written to the audit log.

## Times and dates

Times are stored as `timestamptz` (UTC) and shown in Asia/Dhaka.
