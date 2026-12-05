-- Fixture for scripts/load/registration-race.sh (owner: Zaffar).
-- Creates an admin, a Head, a :seats-seat event and :racers students. Every id and email carries
-- the run tag :run, so repeated runs never collide. Clear the rows with: npx supabase db reset
insert into auth.users (id, email) values
  (('00000000-0000-' || :'run' || '-7ace-0000000000a1')::uuid, 'race.admin.' || :'run' || '@example.edu'),
  (('00000000-0000-' || :'run' || '-7ace-0000000000c1')::uuid, 'race.head.' || :'run' || '@example.edu');
insert into auth.users (id, email)
select ('00000000-0000-' || :'run' || '-7ace-' || lpad(i::text, 12, '0'))::uuid, 'race.student' || i || '.' || :'run' || '@example.edu'
from generate_series(1, :racers) i;

-- Make the fixture accounts active without going through the approval screens.
update public.profiles set account_status = 'active', full_name = 'Race User ' || right(user_id::text, 4),
  student_id = 'RACE-' || :'run' || '-' || right(user_id::text, 4)
where user_id::text like '00000000-0000-' || :'run' || '-7ace-%';
insert into public.platform_admins (user_id) values (('00000000-0000-' || :'run' || '-7ace-0000000000a1')::uuid);

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-' || :'run' || '-7ace-0000000000a1', false);
select public.admin_create_club('Race Test Club ' || :'run', 'race-test-' || :'run');
select public.admin_set_club_status((select id from public.clubs where slug = 'race-test-' || :'run'), 'active');
select public.admin_appoint_club_head((select id from public.clubs where slug = 'race-test-' || :'run'), ('00000000-0000-' || :'run' || '-7ace-0000000000c1')::uuid);

select set_config('request.jwt.claim.sub', '00000000-0000-' || :'run' || '-7ace-0000000000c1', false);
select public.set_event_status(public.save_event(null, (select id from public.clubs where slug = 'race-test-' || :'run'),
  'Race test event', null, null, null, now() + interval '1 day', now() + interval '1 day 2 hours',
  null, null, :seats, true, 'campus', false), 'publish');
reset role;
