# Testing guide

CCMGS has four layers of tests. Run them from the project folder.

| Layer | Command | Needs | What it proves |
|---|---|---|---|
| Type check | `npm run typecheck` | nothing | TypeScript types are consistent |
| Lint | `npm run lint` | nothing | code style and React rules |
| Unit | `npm test` | nothing | pure functions: error mapping, dates, email validation, CSV escaping, certificate PDF |
| Database | `npm run db:test` | `npx supabase start` (Docker) | RLS, permissions, business rules in Postgres functions (pgTAP) |
| End-to-end | `npm run test:e2e` | local Supabase + `npx playwright install` | real browser flows on desktop, tablet and mobile sizes |

`npm run check` runs the first three together. GitHub Actions runs them on every pull request.

## Database tests (`supabase/tests/`)

| File | Owner | Tests | Covers |
|---|---|---|---|
| `01_governance_test.sql` | Shamme | 31 | account states, domain allow-list, admin-only functions, audit log is append-only, roles |
| `02_clubs_test.sql` | Abdulla | 34 | applications, duplicate prevention, moderator permissions, notices, chat access and moderation |
| `03_events_test.sql` | Zaffar | 38 | capacity, waitlist promotion, venue conflicts, check-in tokens, feedback, certificates, verification, reports |

Each file runs inside a transaction and rolls back, so tests never leave data behind.

## Concurrency check

The capacity rule must hold when many students register at the same moment. The database locks
the event row (`FOR UPDATE`) inside `register_for_event`. The load test proves it:

```bash
npx supabase start
bash scripts/load/registration-race.sh 30 10   # 30 students, 10 seats, all at once
```

Expected output ends with `10 confirmed, 20 waitlisted` and `PASS`. The script opens one database
connection per student and starts them together. It only runs against a local database, and it tags
its test rows with a random run id; `npx supabase db reset` clears them.

## End-to-end tests (`tests/e2e/`)

| Folder | Owner | Flows |
|---|---|---|
| `auth/` | Shamme | wrong domain rejected, sign-up → profile → waiting for approval, returning user kept on the profile page until approved |
| `clubs/` | Abdulla | public directory, unknown club 404, workspace needs sign-in |
| `events/` | Zaffar | certificate verify form, events need sign-in |
| `security/` | Zaffar | job route refuses without secret, export/admin redirect, security headers |

Email confirmation is off (see [deployment.md](deployment.md#11-auth-settings-dashboard--authentication)), so the browser tests need no inbox. Nothing is sent to real people.

## Manual acceptance test

Use three browser profiles: **Admin**, **Club Head**, **Student**.

1. Student signs up → completes profile → sees "waiting for approval".
2. Admin approves the student and creates a club with the Head.
3. Student applies to the club; Head approves; student appears in Members.
4. Head appoints a Moderator with only "notices" permission; Moderator can post a notice but not open Applications.
5. Head creates an event (capacity 2), publishes it; three students register → third is waitlisted.
6. One confirmed student cancels → the waitlisted student is promoted and gets a notification.
7. Head opens Check-in and scans a student's ticket QR from a phone; scanning it again says "already checked in".
8. Head completes the event and issues certificates; student downloads the PDF.
9. Open the certificate's QR link in a private window → "valid". Head revokes it → page says "revoked".
10. Admin opens Reports and Audit log and finds each action above.
