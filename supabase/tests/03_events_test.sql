-- Database tests for events, waitlist, check-in, certificates, reports (owner: Zaffar).
-- Run with: npx supabase test db
begin;
select plan(38);

-- ---------- fixtures ----------
insert into public.allowed_email_domains (domain) values ('uni.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@uni.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'head@uni.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'mod@uni.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'm1@uni.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'm2@uni.test'),
  ('00000000-0000-0000-0000-0000000000b3', 'm3@uni.test'),
  ('00000000-0000-0000-0000-0000000000e1', 'outsider@uni.test');
select app.bootstrap_master_admin('admin@uni.test');
update public.profiles set account_status = 'active', full_name = 'Person ' || right(user_id::text, 2), student_id = 'ID-' || right(user_id::text, 2)
where user_id <> '00000000-0000-0000-0000-0000000000a1';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.admin_create_club('Robotics Club', 'robotics');
select public.admin_set_club_status((select id from public.clubs where slug = 'robotics'), 'active');
select public.admin_appoint_club_head((select id from public.clubs where slug = 'robotics'), '00000000-0000-0000-0000-0000000000c1');
select public.admin_save_venue(null, 'Seminar Hall', 'Level 3', 120, true);
reset role;

insert into public.club_memberships (club_id, user_id)
select (select id from public.clubs where slug = 'robotics'), u
from unnest(array['00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b1',
                  '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b3']::uuid[]) u;

create temp table ids (robotics uuid, venue uuid, ev uuid, ev2 uuid, ev3 uuid, token text, cert uuid);
insert into ids (robotics, venue) values ((select id from public.clubs where slug = 'robotics'), (select id from public.venues limit 1));
grant select, update on ids to authenticated, anon;

-- ---------- event lifecycle ----------
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$select public.save_event(null, (select robotics from ids), 'Hack Night', null, null, 'Lab 2', now() + interval '2 hours',
  now() + interval '5 hours', null, null, 2, true, 'members', true)$$, 'P0001', 'FORBIDDEN', 'a member cannot create events');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
update ids set ev = public.save_event(null, (select robotics from ids), 'Hack Night', null, null, 'Lab 2', now() + interval '2 hours',
  now() + interval '5 hours', null, null, 2, true, 'members', true);
select isnt((select ev from ids), null::uuid, 'the Club Head creates a draft event');
select lives_ok($$select public.appoint_moderator((select robotics from ids), '00000000-0000-0000-0000-0000000000d1', array['events.checkin'])$$,
  'the Head appoints a check-in Moderator');
select throws_ok($$select public.save_event(null, (select robotics from ids), 'Bad', null, null, null, now() + interval '5 hours',
  now() + interval '2 hours', null, null, null, true, 'members', false)$$, 'P0001', 'VALIDATION', 'an event cannot end before it starts');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.events), 0, 'members cannot see draft events');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select lives_ok($$select public.set_event_status((select ev from ids), 'publish')$$, 'the Head publishes the event');
select is((select count(*)::int from public.chat_channels where event_id = (select ev from ids)), 1, 'publishing creates an event chat channel');

-- ---------- capacity, waitlist, duplicates ----------
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((public.register_for_event((select ev from ids))) ->> 'status', 'confirmed', 'first member gets a seat');
select throws_ok($$select public.register_for_event((select ev from ids))$$, 'P0001', 'DUPLICATE', 'registering twice is rejected');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select is((public.register_for_event((select ev from ids))) ->> 'status', 'confirmed', 'second member gets the last seat');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b3';
select is((public.register_for_event((select ev from ids))) ->> 'status', 'waitlisted', 'third member is waitlisted when full');
select is(((public.get_my_registration((select ev from ids))) ->> 'waitlist_position')::int, 1, 'waitlist position is shown');
select ok(not app.can_read_channel((select id from public.chat_channels where event_id = (select ev from ids))),
  'a waitlisted member cannot read the event chat');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select throws_ok($$select public.register_for_event((select ev from ids))$$, 'P0001', 'NOT_FOUND', 'a non-member cannot register for a members-only event');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select lives_ok($$select public.cancel_registration((select ev from ids))$$, 'a confirmed member cancels');
reset role;
select is((select status from public.event_registrations where user_id = '00000000-0000-0000-0000-0000000000b3'), 'confirmed',
  'the oldest waitlisted member is promoted automatically');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000000b3' and type = 'event.promoted'), 1,
  'the promoted member is notified');
select is((select count(*)::int from public.event_registrations where event_id = (select ev from ids) and status = 'confirmed'), 2,
  'confirmed seats never exceed capacity');

-- ---------- check-in ----------
update public.events set checkin_opens_minutes_before = 240 where id = (select ev from ids);
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
update ids set token = public.issue_checkin_token((select ev from ids));
select ok((select token from ids) ~ '^[A-Za-z0-9_-]{32}$', 'a confirmed member receives a random check-in token');
select ok((select checkin_token_hash from public.event_registrations where user_id = auth.uid() and status <> 'cancelled') <> convert_to((select token from ids), 'UTF8'),
  'only a hash of the token is stored');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$select public.check_in((select ev from ids), (select token from ids))$$, 'P0001', 'FORBIDDEN',
  'a member without events.checkin cannot check people in');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select is((public.check_in((select ev from ids), (select token from ids))) ->> 'result', 'checked_in', 'the check-in Moderator scans the QR');
select throws_ok($$select public.check_in((select ev from ids), (select token from ids))$$, 'P0001', 'INVALID_TOKEN', 'a QR token works only once');
select throws_ok($$select public.check_in((select ev from ids), 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')$$, 'P0001', 'INVALID_TOKEN', 'a guessed token is rejected');

-- ---------- venue conflicts (exclusion constraint) ----------
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
update ids set ev2 = public.save_event(null, (select robotics from ids), 'Talk A', null, (select venue from ids), null,
  now() + interval '3 days', now() + interval '3 days 2 hours', null, null, null, true, 'campus', false);
update ids set ev3 = public.save_event(null, (select robotics from ids), 'Talk B', null, (select venue from ids), null,
  now() + interval '3 days 1 hour', now() + interval '3 days 3 hours', null, null, null, true, 'campus', false);
select lives_ok($$select public.set_event_status((select ev2 from ids), 'publish')$$, 'the first booking of the venue is confirmed');
select throws_ok($$select public.set_event_status((select ev3 from ids), 'publish')$$, 'P0001', 'VENUE_CONFLICT',
  'an overlapping confirmed booking of the same venue is impossible');

-- ---------- certificates ----------
select throws_ok($$select public.issue_certificates((select ev from ids))$$, 'P0001', 'INVALID_STATE', 'certificates need a completed event');
reset role;
update public.events set starts_at = now() - interval '1 hour' where id = (select ev from ids);
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.set_event_status((select ev from ids), 'complete');
select is(public.issue_certificates((select ev from ids)), 1, 'one certificate is issued to the one attendee');
select is(public.issue_certificates((select ev from ids)), 0, 'issuing again creates no duplicates');
update ids set cert = (select id from public.certificates limit 1);

reset role;
set local role anon;
select is((public.verify_certificate((select verification_code from public.certificates limit 1))) ->> 'status', null,
  'anon cannot read the certificates table to find a code');
reset role;
create temp table code as select verification_code from public.certificates limit 1;
grant select on code to anon;
set local role anon;
select is((public.verify_certificate((select verification_code from code))) ->> 'status', 'valid', 'anyone can verify a certificate by code');
select ok(not ((public.verify_certificate((select verification_code from code))) ?| array['email', 'student_id', 'user_id']),
  'public verification reveals no email, student ID or user id');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$select public.revoke_certificate((select cert from ids), 'fraud')$$, 'P0001', 'FORBIDDEN',
  'a member cannot revoke a certificate, even with its id');
select throws_ok($$select * from public.export_rows('event_participants', (select ev from ids))$$, 'P0001', 'FORBIDDEN', 'a member cannot export reports');
select throws_ok($$select public.claim_email_batch(5)$$, '42501', null, 'the email queue is not reachable from the API');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select lives_ok($$select public.revoke_certificate((select cert from ids), 'Issued by mistake')$$, 'the Club Head revokes a certificate');
reset role;
set local role anon;
select is((public.verify_certificate((select verification_code from code))) ->> 'status', 'revoked', 'verification shows the revoked status');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select ok(((public.club_report((select robotics from ids))) -> 'kpi' ->> 'attendance_rate')::numeric = 50.0,
  'attendance rate = attended / confirmed (1 of 2) for completed events');

select * from finish();
rollback;
