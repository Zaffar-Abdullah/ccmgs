-- Database tests for accounts, governance, roles and audit (owner: Shamme).
-- Run with: npx supabase test db
begin;
select plan(31);

-- ---------- fixtures (as postgres) ----------
insert into public.allowed_email_domains (domain) values ('uni.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@uni.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'student1@uni.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'student2@uni.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'head1@uni.test');

select is((select count(*)::int from public.profiles), 4, 'a profile is created for every new auth user');
select is((select account_status from public.profiles where user_id = '00000000-0000-0000-0000-0000000000b1'),
  'incomplete', 'new profiles start as incomplete');

select is(app.bootstrap_master_admin('admin@uni.test'), 'Master Admin created for admin@uni.test',
  'bootstrap creates the first Master Admin');
select throws_ok($$select app.bootstrap_master_admin('student1@uni.test')$$, 'P0001', null,
  'bootstrap refuses once a Master Admin exists');

update public.profiles set account_status = 'active', full_name = 'Head One', student_id = 'H-001'
where user_id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set account_status = 'active', full_name = 'Student Two', student_id = 'S-002'
where user_id = '00000000-0000-0000-0000-0000000000b2';

select is((app.hook_check_email_domain('{"user":{"email":"x@uni.test"}}'::jsonb)), '{}'::jsonb,
  'sign-up hook accepts an allowed domain');
select ok((app.hook_check_email_domain('{"user":{"email":"x@gmail.com"}}'::jsonb)) ? 'error',
  'sign-up hook rejects a domain that is not allowed');

-- ---------- student completes profile ----------
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

select lives_ok($$select public.complete_profile('Student One', 'S-001', 'ICE', '242', true)$$,
  'student can complete their own profile');
select is((select account_status from public.profiles where user_id = auth.uid()), 'pending_approval',
  'completed profile waits for approval');
select throws_ok($$select public.complete_profile('Student One', 's-002', 'ICE', '242', true)$$, 'P0001', 'DUPLICATE',
  'a student ID cannot be used twice (case-insensitive)');
select is((select count(*)::int from public.profiles), 1, 'a student sees only their own profile');
select throws_ok($$update public.profiles set account_status = 'active' where user_id = auth.uid()$$, '42501', null,
  'a student cannot activate themselves by editing the table');
select throws_ok($$select public.admin_decide_account('00000000-0000-0000-0000-0000000000b1', 'approve')$$,
  'P0001', 'FORBIDDEN', 'a student cannot call Master Admin functions');
select throws_ok($$select app.write_audit('x.y', 'x', null, null, 'forged')$$, '42501', null,
  'a student cannot write audit rows directly');
select throws_ok($$select app.bootstrap_master_admin('student1@uni.test')$$, '42501', null,
  'the bootstrap function is not callable from the API');

-- ---------- Master Admin decisions ----------
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

select lives_ok($$select public.admin_decide_account('00000000-0000-0000-0000-0000000000b1', 'approve')$$,
  'Master Admin approves a pending account');
select throws_ok($$select public.admin_decide_account('00000000-0000-0000-0000-0000000000b1', 'approve')$$,
  'P0001', 'INVALID_STATE', 'an account cannot be decided twice');
select is((select count(*)::int from public.profiles), 4, 'Master Admin can read every profile');

select lives_ok($$select public.admin_create_club('Robotics Club', 'robotics')$$, 'Master Admin creates a club');
select throws_ok($$select public.admin_create_club('Robotics Club', 'robotics-2')$$, 'P0001', 'DUPLICATE',
  'club names are unique');
select lives_ok($$select public.admin_set_club_status((select id from public.clubs where slug = 'robotics'), 'active')$$,
  'draft club can be activated');
select lives_ok($$select public.admin_appoint_club_head((select id from public.clubs where slug = 'robotics'),
  '00000000-0000-0000-0000-0000000000c1')$$, 'Master Admin appoints a Club Head');
select lives_ok($$select public.admin_appoint_club_head((select id from public.clubs where slug = 'robotics'),
  '00000000-0000-0000-0000-0000000000b2', 'Handover')$$, 'appointing again replaces the Head');
select is((select count(*)::int from public.club_role_assignments where role = 'head' and status <> 'ended'), 1,
  'a club never has two Heads');
select throws_ok($$select public.admin_revoke_platform_admin('00000000-0000-0000-0000-0000000000a1')$$,
  'P0001', 'INVALID_STATE', 'the last Master Admin cannot be removed');

-- ---------- Club Head limits ----------
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';

select ok(app.has_club_permission((select id from public.clubs where slug = 'robotics'), 'certificates.manage'),
  'the Head holds every permission in their club');
select throws_ok($$select public.admin_set_club_status((select id from public.clubs where slug = 'robotics'), 'suspended', 'x')$$,
  'P0001', 'FORBIDDEN', 'a Club Head cannot change club lifecycle status');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select ok(not app.has_club_permission((select id from public.clubs where slug = 'robotics'), 'members.view'),
  'the replaced Head lost all permissions');

-- ---------- audit immutability ----------
reset role;
select ok((select count(*) from public.audit_logs where action = 'club_head.replaced') = 1,
  'the replacement was audited');
select throws_ok($$update public.audit_logs set summary = 'tampered'$$, 'P0001', 'AUDIT_IMMUTABLE',
  'audit rows cannot be updated, even by the database owner');
select throws_ok($$delete from public.audit_logs$$, 'P0001', 'AUDIT_IMMUTABLE', 'audit rows cannot be deleted');
select ok((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000b1') = 1,
  'the approved student received a notification');

select * from finish();
rollback;
