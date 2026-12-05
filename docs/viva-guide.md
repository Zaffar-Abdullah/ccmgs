# Viva guide

Short answers to questions examiners usually ask. Each member should be able to explain their own module
in their own words and open the files listed below during the viva.

## Whole system

**Where does security live?** In the database. Every table has Row Level Security. Browsers cannot write
to tables directly; they call Postgres functions (`security definer`, fixed `search_path`) that check
the caller's permission first and raise a coded error (`FORBIDDEN`, `EVENT_FULL`, …) when the rule fails.
The Next.js server code only decides what to show; it is not trusted to enforce rules.

**Why is the publishable key in the browser safe?** It only identifies the project. What a user can read
or change is decided by RLS using the user's own signed-in token. The secret key is used only in one
server route (the email job) and is never sent to the browser.

**How do you know who did what?** `audit_logs` is append-only: a trigger blocks update and delete, and
only the internal `app.write_audit` function can insert.

**Timezone?** Times are stored as `timestamptz` (UTC) and always shown in Asia/Dhaka.

## Shamme — accounts and governance

Files: `supabase/migrations/…0100–0150`, `src/proxy.ts`, `src/lib/auth/`, `src/app/(auth)/`, `src/app/(app)/admin/{accounts,clubs,settings,audit}`.

- Sign-up flow: allowed-domain hook → email confirmation (`/auth/confirm` verifies a token hash) →
  profile form → `pending_approval` → admin approves → `active`.
- Roles: platform admin (table `platform_admins`), club Head and Moderators (`club_role_assignments`).
  Moderator rights are a list of permission codes; some codes are marked non-delegable and a trigger refuses them.
- Why `getClaims()` and not `getSession()`: claims are verified against the project's signing keys on
  the server; a session read from cookies alone could be forged.

## Abdulla — clubs, membership, communication

Files: `supabase/migrations/…0200–0250`, `src/modules/{clubs,membership,moderators,notices,chat,meetings,tasks}`.

- One open application per student per club is guaranteed by a partial unique index, not by app code.
- Chat uses Supabase Realtime **private** channels. Access to a channel topic is checked by an RLS policy
  on `realtime.messages`, derived from current membership, so a removed member stops receiving messages at once.
  The broadcast carries only ids; the message text is fetched through RLS.
- Moderation: report → moderator resolves → optional mute with an end time. Deleted text is blanked after 30 days.

## Zaffar — events, attendance, certificates, reports, notifications

Files: `supabase/migrations/…0300–0350`, `src/modules/{events,certificates,reports,notifications}`, `src/app/api/`.

- **Capacity under load:** `register_for_event` locks the event row (`FOR UPDATE`), counts confirmed seats,
  then inserts as `confirmed` or `waitlisted`. Tested with 30 parallel registrations for 10 seats → 10 / 20.
- **Waitlist:** when a seat frees up, `app.promote_waitlist` promotes the oldest waitlisted students in one statement.
- **Venue double-booking:** an exclusion constraint on `venue_bookings` (time ranges must not overlap) — the
  database itself refuses the second booking.
- **Check-in QR:** the student's ticket holds a random token; the database stores only its SHA-256 hash, and
  each token works once. Manual check-in exists for when a phone has no camera.
- **Certificates:** issued only to checked-in attendees of a completed event; issuing twice does not create
  duplicates. The PDF is generated on request, and its QR code opens `/verify/<code>`, a public page that shows
  valid / revoked / replaced.
- **Emails:** actions write to `email_outbox` inside the same transaction. A scheduled job sends them through
  Resend with retries, so a slow email provider never blocks a user's click.
