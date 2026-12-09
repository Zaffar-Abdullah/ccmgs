# Database design

CCMGS runs on PostgreSQL (Supabase). The schema is built only from the ordered migration files in
[`supabase/migrations/`](../supabase/migrations), so anyone can rebuild the same database from scratch.

## At a glance

| Object | Count |
|---|---|
| Tables (schema `public`) | 38 |
| Primary keys | 38 |
| Foreign keys | 76 |
| Check constraints | 109 |
| Unique constraints | 12 |
| Partial unique indexes | 12 |
| Exclusion constraints | 1 |
| Triggers | 20 |
| Row Level Security policies | 42 (every table has RLS enabled) |
| Stored functions | 77 public (all `SECURITY DEFINER`) + 45 internal in schema `app` |

These numbers were read from the system catalogs of a database built from the migrations.

## Tables by module

| Module | Tables |
|---|---|
| Accounts and governance | `profiles`, `platform_admins`, `platform_settings`, `allowed_email_domains`, `audit_logs`, `rate_limit_events` |
| Notifications | `notification_types`, `notifications`, `notification_preferences`, `email_outbox`, `job_runs` |
| Clubs and roles | `clubs`, `club_profiles`, `club_settings`, `permissions`, `club_role_assignments`, `club_role_permissions` |
| Membership | `membership_applications`, `club_memberships` |
| Notices | `notices`, `notice_reads` |
| Chat | `chat_channels`, `chat_messages`, `chat_channel_reads`, `chat_message_reports`, `chat_mutes` |
| Meetings and tasks | `club_meetings`, `meeting_attendance`, `tasks`, `task_assignments`, `task_status_history` |
| Events | `venues`, `events`, `venue_bookings`, `event_registrations`, `event_attendance`, `event_feedback`, `certificates` |

`profiles` extends Supabase's `auth.users` one-to-one; login data stays in the `auth` schema.

## Entity–relationship diagrams

The diagrams are generated from the real foreign keys. To keep them readable they leave out the
28 "who did it" references to `profiles` (`created_by`, `decided_by`, `issued_by`, …); those columns
exist and are enforced, they are just not drawn.

Notation: `||` exactly one, `o|` zero or one, `o{` zero or many.

### Accounts and governance

```mermaid
erDiagram
    PROFILES ||--o{ PLATFORM_ADMINS : "user_id"
    NOTIFICATION_TYPES ||--o{ NOTIFICATIONS : "type"
    PROFILES ||--o{ NOTIFICATIONS : "user_id"
    NOTIFICATION_TYPES ||--o{ NOTIFICATION_PREFERENCES : "notification_type"
    PROFILES ||--o{ NOTIFICATION_PREFERENCES : "user_id"
    PROFILES o|--o{ EMAIL_OUTBOX : "user_id"
    PLATFORM_SETTINGS { }
    ALLOWED_EMAIL_DOMAINS { }
    AUDIT_LOGS { }
    RATE_LIMIT_EVENTS { }
```

### Clubs, roles and membership

```mermaid
erDiagram
    CLUBS ||--o{ CLUB_ROLE_ASSIGNMENTS : "club_id"
    PROFILES ||--o{ CLUB_ROLE_ASSIGNMENTS : "user_id"
    CLUB_ROLE_ASSIGNMENTS ||--o{ CLUB_ROLE_PERMISSIONS : "assignment_id"
    PERMISSIONS ||--o{ CLUB_ROLE_PERMISSIONS : "permission_code"
    CLUBS ||--o| CLUB_PROFILES : "club_id"
    CLUBS ||--o| CLUB_SETTINGS : "club_id"
    PROFILES ||--o{ MEMBERSHIP_APPLICATIONS : "applicant_id"
    CLUBS ||--o{ MEMBERSHIP_APPLICATIONS : "club_id"
    CLUBS ||--o{ CLUB_MEMBERSHIPS : "club_id"
    MEMBERSHIP_APPLICATIONS o|--o| CLUB_MEMBERSHIPS : "source_application_id"
    PROFILES ||--o{ CLUB_MEMBERSHIPS : "user_id"
```

### Communication and club work

```mermaid
erDiagram
    CLUBS o|--o{ NOTICES : "club_id"
    NOTICES ||--o{ NOTICE_READS : "notice_id"
    PROFILES ||--o{ NOTICE_READS : "user_id"
    CLUBS o|--o{ CHAT_CHANNELS : "club_id"
    EVENTS o|--o{ CHAT_CHANNELS : "event_id"
    CHAT_CHANNELS ||--o{ CHAT_MESSAGES : "channel_id"
    PROFILES ||--o{ CHAT_MESSAGES : "sender_id"
    CHAT_CHANNELS ||--o{ CHAT_CHANNEL_READS : "channel_id"
    PROFILES ||--o{ CHAT_CHANNEL_READS : "user_id"
    CHAT_MESSAGES ||--o{ CHAT_MESSAGE_REPORTS : "message_id"
    PROFILES ||--o{ CHAT_MESSAGE_REPORTS : "reporter_id"
    CHAT_CHANNELS ||--o{ CHAT_MUTES : "channel_id"
    PROFILES ||--o{ CHAT_MUTES : "user_id"
    CLUBS ||--o{ CLUB_MEETINGS : "club_id"
    CLUB_MEETINGS ||--o{ MEETING_ATTENDANCE : "meeting_id"
    PROFILES ||--o{ MEETING_ATTENDANCE : "user_id"
    CLUBS ||--o{ TASKS : "club_id"
    TASKS ||--o{ TASK_ASSIGNMENTS : "task_id"
    PROFILES ||--o{ TASK_ASSIGNMENTS : "user_id"
    TASKS ||--o{ TASK_STATUS_HISTORY : "task_id"
    CLUBS ||--o{ EVENTS : "club_id"
```

### Events, attendance and certificates

```mermaid
erDiagram
    CLUBS ||--o{ EVENTS : "club_id"
    VENUES o|--o{ EVENTS : "venue_id"
    EVENTS ||--o| VENUE_BOOKINGS : "event_id"
    VENUES ||--o{ VENUE_BOOKINGS : "venue_id"
    EVENTS ||--o{ EVENT_REGISTRATIONS : "event_id"
    PROFILES ||--o{ EVENT_REGISTRATIONS : "user_id"
    EVENTS ||--o{ EVENT_ATTENDANCE : "event_id"
    EVENT_REGISTRATIONS ||--o| EVENT_ATTENDANCE : "registration_id"
    PROFILES ||--o{ EVENT_ATTENDANCE : "user_id"
    EVENTS ||--o{ EVENT_FEEDBACK : "event_id"
    PROFILES ||--o{ EVENT_FEEDBACK : "user_id"
    EVENT_ATTENDANCE ||--o{ CERTIFICATES : "attendance_id"
    EVENTS ||--o{ CERTIFICATES : "event_id"
    CERTIFICATES o|--o| CERTIFICATES : "replaces_certificate_id"
    PROFILES ||--o{ CERTIFICATES : "user_id"
    JOB_RUNS { }
```

## Integrity rules enforced by the database

Business rules are written as constraints so that no client, script or bug can break them.

| Rule | How it is enforced |
|---|---|
| A student has at most one pending application per club | partial unique index `membership_applications_one_pending` (`WHERE status = 'pending'`) |
| A student has at most one current membership per club | partial unique index `club_memberships_one_current` (`WHERE status IN ('active','suspended')`) |
| A club has at most one active Head | partial unique index `club_one_head_key` |
| One live registration per student per event | partial unique index `event_registrations_one_live` (`WHERE status <> 'cancelled'`) |
| One valid certificate per student per event | partial unique index `certificates_one_valid` (`WHERE status = 'valid'`) |
| A venue cannot be double-booked | exclusion constraint on `venue_bookings`: `EXCLUDE USING gist (venue_id WITH =, during WITH &&) WHERE (status = 'confirmed')` |
| Status values, text lengths, time order (`ends_at > starts_at`), ratings 1–5 | 109 `CHECK` constraints |
| Moderators cannot receive Head-only permissions | trigger on `club_role_permissions` raising `NON_DELEGABLE` |
| The audit log cannot be edited or deleted | triggers `audit_logs_immutable` (`BEFORE UPDATE OR DELETE`) and `audit_logs_no_truncate` |

## Transactions and concurrency

Registration is the busiest write in the system: many students may press *Register* for the same
event at the same moment. `register_for_event` locks the event row before counting seats:

```sql
select * into e from public.events where id = p_event_id for update;
-- … count confirmed registrations, then insert as 'confirmed' or 'waitlisted'
```

Every concurrent call for that event waits for the lock, so the count is always accurate.
Cancelling a confirmed seat promotes the oldest waitlisted students in the same transaction.

The load test [`scripts/load/registration-race.sh`](../scripts/load/registration-race.sh) starts
30 database sessions at once against a 10-seat event. Result: exactly 10 `confirmed` and 20 `waitlisted`.

Other idempotent writes:

- certificate issuing uses `INSERT … ON CONFLICT DO NOTHING` on the `certificates_one_valid` index, so issuing twice never creates duplicates;
- emails are queued in `email_outbox` inside the same transaction as the action, and the sender claims rows with `FOR UPDATE SKIP LOCKED`, so two workers never send the same email.

## Security model

1. **Row Level Security on every table.** Example: a student sees only their own applications,
   a club's reviewers see that club's applications, admins see all.

   ```sql
   create policy applications_select on public.membership_applications
   for select to authenticated
   using (
     applicant_id = (select auth.uid())
     or app.is_platform_admin()
     or app.has_club_permission(club_id, 'applications.review')
   );
   ```

2. **No direct writes from the browser.** Inserts and updates go through stored functions that check the
   caller's permission first. Each function is `SECURITY DEFINER` with a fixed empty `search_path`, and
   execute rights are granted one by one; a visitor who is not signed in can call only three functions
   (public club list, public club page, certificate verification).

3. **Coded errors.** Functions stop with `app.fail('<CODE>', '<detail>')`, which raises SQLSTATE `P0001`
   with codes such as `FORBIDDEN`, `DUPLICATE`, `EVENT_FULL`, `VENUE_CONFLICT`. The web app turns them
   into readable messages.

4. **Audit trail.** Every administrative action writes to `audit_logs` through `app.write_audit`.

5. **Secrets.** The check-in QR code holds a random token; only its SHA-256 hash is stored, and it works once.

## Normalization

The schema is in third normal form for its main entities: each table describes one thing, non-key
columns depend only on the key, and repeating data (permissions of a role, assignees of a task, readers of a
notice) lives in its own table instead of lists inside a row.

A few columns are repeated on purpose, and are kept consistent by the functions that write them:

| Column | Why it is repeated |
|---|---|
| `event_attendance.event_id`, `user_id` (also reachable through `registration_id`) | lets the database index and constrain attendance per event and per student directly |
| `certificates.event_id`, `user_id` (also reachable through `attendance_id`) | required by the partial unique index that allows only one valid certificate per student per event |

## Rebuilding and testing the schema

```bash
npx supabase start      # local Postgres in Docker
npx supabase db reset   # applies all migrations in order
npm run db:test         # 104 pgTAP tests on constraints, RLS and functions
```
