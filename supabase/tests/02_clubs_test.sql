-- Database tests for membership, Moderators, notices, chat isolation, tasks (owner: Abdulla).
-- Run with: npx supabase test db
begin;
select plan(35);

-- ---------- fixtures ----------
insert into public.allowed_email_domains (domain) values ('uni.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@uni.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'head@uni.test'),
  ('00000000-0000-0000-0000-0000000000b1', 's1@uni.test'),
  ('00000000-0000-0000-0000-0000000000b2', 's2@uni.test'),
  ('00000000-0000-0000-0000-0000000000b3', 's3@uni.test');
select app.bootstrap_master_admin('admin@uni.test');
update public.profiles set account_status = 'active', full_name = 'User ' || right(user_id::text, 2), student_id = 'ID-' || right(user_id::text, 2)
where user_id <> '00000000-0000-0000-0000-0000000000a1';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.admin_create_club('Robotics Club', 'robotics');
select public.admin_create_club('Chess Club', 'chess');
select public.admin_set_club_status((select id from public.clubs where slug = 'robotics'), 'active');
select public.admin_set_club_status((select id from public.clubs where slug = 'chess'), 'active');
select public.admin_appoint_club_head((select id from public.clubs where slug = 'robotics'), '00000000-0000-0000-0000-0000000000c1');
select public.admin_appoint_club_head((select id from public.clubs where slug = 'chess'), '00000000-0000-0000-0000-0000000000b3');
reset role;

create temp table ids as select
  (select id from public.clubs where slug = 'robotics') as robotics,
  (select c.id from public.chat_channels c join public.clubs k on k.id = c.club_id where k.slug = 'robotics' and c.kind = 'club_wide') as general;
grant select on ids to authenticated;

select is((select count(*)::int from public.chat_channels where club_id = (select robotics from ids)), 2,
  'a new club gets a General and a Leadership channel automatically');

-- ---------- applications ----------
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select lives_ok($$select public.apply_to_club((select robotics from ids), '{}'::jsonb)$$, 'a student applies to a club');
select throws_ok($$select public.apply_to_club((select robotics from ids), '{}'::jsonb)$$, 'P0001', 'DUPLICATE',
  'a second pending application to the same club is rejected');
select throws_ok($$select public.decide_application((select id from public.membership_applications limit 1), 'approve')$$,
  'P0001', 'FORBIDDEN', 'a student cannot approve applications');
select throws_ok($$insert into public.club_memberships (club_id, user_id) values ((select robotics from ids), auth.uid())$$,
  '42501', null, 'a student cannot insert a membership directly');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b3';
select is((select count(*)::int from public.membership_applications), 0, 'another club''s Head cannot see the application');
select throws_ok($$select public.decide_application((select a.id from public.membership_applications a), 'approve')$$,
  'P0001', 'NOT_FOUND', 'another club''s Head cannot decide it (cannot even find it)');
select throws_ok($$select * from public.list_club_applications((select robotics from ids))$$, 'P0001', 'FORBIDDEN',
  'another club''s Head cannot list the applications');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select lives_ok($$select public.decide_application((select id from public.membership_applications where applicant_id = '00000000-0000-0000-0000-0000000000b1'), 'approve')$$,
  'the Club Head approves the application');
select throws_ok($$select public.decide_application((select id from public.membership_applications where applicant_id = '00000000-0000-0000-0000-0000000000b1'), 'approve')$$,
  'P0001', 'INVALID_STATE', 'an application cannot be approved twice');
select is((select count(*)::int from public.club_memberships where status = 'active'), 1, 'approval created exactly one membership');
select throws_ok($$select public.appoint_moderator((select robotics from ids), '00000000-0000-0000-0000-0000000000b2', array['notices.manage'])$$,
  'P0001', 'INVALID_STATE', 'a non-member cannot be appointed Moderator');

-- S2 joins, then becomes a Moderator with notices.manage only
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select public.apply_to_club((select robotics from ids), '{}'::jsonb);
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.decide_application((select id from public.membership_applications where applicant_id = '00000000-0000-0000-0000-0000000000b2'), 'approve');
select lives_ok($$select public.appoint_moderator((select robotics from ids), '00000000-0000-0000-0000-0000000000b2', array['notices.manage'])$$,
  'the Head appoints a member as Moderator');
select throws_ok($$select public.set_moderator_permissions((select id from public.club_role_assignments where role = 'moderator'), array['members.manage'])$$,
  'P0001', 'NON_DELEGABLE', 'non-delegable permissions cannot be granted to a Moderator');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select throws_ok($$select public.set_moderator_permissions((select id from public.club_role_assignments where role = 'moderator'), array['notices.manage','chat.moderate'])$$,
  'P0001', 'FORBIDDEN', 'a Moderator cannot change their own permissions');
select throws_ok($$select public.decide_application((select id from public.membership_applications limit 1), 'approve')$$,
  'P0001', 'FORBIDDEN', 'a Moderator without applications.review cannot decide applications');
select lives_ok($$select public.set_notice_state(public.save_notice(null, 'club', (select robotics from ids), 'members', 'Weekly meetup', 'Room 101 at 5pm', null), 'publish')$$,
  'a Moderator with notices.manage publishes a club notice');

-- ---------- notice visibility ----------
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.notices), 1, 'a member sees the published club notice');
select lives_ok($$insert into public.notice_reads (notice_id, user_id) values ((select id from public.notices limit 1), auth.uid())$$,
  'a member marks the notice as read');
select throws_ok($$update public.notices set title = 'hacked'$$, '42501', null, 'a member cannot edit a notice through the API');
select throws_ok($$select public.save_notice(null, 'club', (select robotics from ids), 'members', 'Fake notice', 'x', null)$$,
  'P0001', 'FORBIDDEN', 'a member cannot create notices');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b3';
select is((select count(*)::int from public.notices where club_id = (select robotics from ids)), 0, 'a non-member cannot see the club notice');

-- ---------- chat isolation ----------
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select lives_ok($$select public.send_message((select general from ids), 'Hello club')$$, 'a member posts in the club channel');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b3';
select is((select count(*)::int from public.chat_messages), 0, 'a non-member cannot read the messages');
select throws_ok($$select public.send_message((select general from ids), 'intruder')$$, 'P0001', 'FORBIDDEN',
  'a non-member cannot post in the channel');
select throws_ok($$select * from public.list_channel_messages((select general from ids))$$, 'P0001', 'FORBIDDEN',
  'a non-member cannot load history through the function');
select ok(not app.can_read_realtime_topic('chat:' || (select general from ids)::text),
  'a non-member cannot join the realtime topic');
select set_config('realtime.topic', 'chat:' || (select general from ids)::text, true);
select is((select count(*)::int from realtime.messages), 0, 'realtime RLS hides the broadcast from a non-member');
select throws_ok($$insert into realtime.messages (topic, extension, payload) values ('chat:x', 'broadcast', '{}')$$, '42501', null,
  'browsers cannot broadcast fake realtime messages');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select set_config('realtime.topic', 'chat:' || (select general from ids)::text, true);
select ok((select count(*) from realtime.messages) > 0, 'realtime RLS delivers the broadcast to a member');

-- ---------- membership changes cascade ----------
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select lives_ok($$select public.set_membership_status((select id from public.club_memberships where user_id = '00000000-0000-0000-0000-0000000000b2'), 'remove', 'Graduated')$$,
  'the Head removes a member');
select is((select status from public.club_role_assignments where role = 'moderator'), 'ended',
  'removing the member ended their Moderator role automatically');

-- ---------- tasks ----------
select public.assign_task(public.save_task(null, (select robotics from ids), 'Prepare demo', null, 'high', null),
  array['00000000-0000-0000-0000-0000000000b1']::uuid[]);
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select lives_ok($$select public.set_task_status((select id from public.tasks limit 1), 'in_progress')$$, 'the assignee updates task status');
reset role;
select is((select count(*)::int from public.task_status_history), 2, 'task status history is written by trigger');

-- ---------- admin oversight ----------
-- Regression: this must work before the events module is installed (no app.event_channel_access yet).
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is(app.can_post_channel((select general from ids)), false,
  'a Master Admin who is not a member can read but not post in a club channel');

select * from finish();
rollback;
