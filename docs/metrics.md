# Metrics

All numbers in the app are computed by SQL at the moment a page is opened
(`platform_report()` and `club_report()` in `supabase/migrations/20261206000350_reports.sql`).
Nothing is estimated or stored as a fixed number. A rate shows "—" when its denominator is zero.

## Club KPIs (Club → Reports)

| KPI | Formula | Why it matters |
|---|---|---|
| Approval rate | approved applications ÷ (approved + rejected) | how open the club is |
| 90-day retention | members who joined ≥ 90 days ago and are still active ÷ all who joined ≥ 90 days ago | whether members stay |
| Event fill rate | confirmed registrations ÷ total capacity, over published and completed events with a capacity | whether events attract people |
| Attendance rate | checked-in ÷ confirmed, over completed events | whether registered people actually come |
| Certificate issue rate | valid certificates ÷ eligible attendees, over completed events | whether the club finishes its paperwork |

Other club counts: active and suspended members, members joined in 30 days, applications by status,
events by status, tasks by status, completed meetings, and per-event confirmed / waitlisted / attended / average rating.

## Platform counts (Admin → Reports)

Accounts by status, clubs by status, active memberships, events by status, confirmed registrations,
check-ins, valid and revoked certificates, open chat reports, pending and dead emails, and a table of every club.

## CSV exports

`/api/reports/export?kind=…&id=…` with kinds `club_members`, `club_events` and `event_participants`.
The database checks the `reports.view` permission and writes an audit-log entry for every export.
Cells that start with `=`, `+`, `-` or `@` are prefixed with `'` so spreadsheet apps do not run them as formulas.
