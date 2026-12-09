-- =====================================================================================
-- CCMGS demo data
--
-- Fills a CCMGS database with a small, clearly labelled set of SYNTHETIC records so the
-- system can be demonstrated end to end: three clubs, members, a Moderator, notices,
-- chat, meetings, tasks, venues, two completed events with attendance, feedback and
-- certificates, two upcoming events (one with a waitlist) and pending requests to review.
--
-- Everything is fictional. Demo accounts use the reserved domain demo.ccmgs.test,
-- student IDs start with DEMO-, and no email is ever sent to them.
--
-- How to run (Supabase Dashboard -> SQL Editor):
--   1. Make sure a Master Admin already exists (docs/deployment.md, step 7).
--   2. Replace CHANGE_ME below with the password the demo accounts should use.
--      Do not commit your real password; share it with your team privately.
--   3. Paste the whole file and press Run. It runs once; a second run stops safely.
--
-- Most records are created through the same database functions the app uses, so audit
-- entries, notifications and chat channels appear exactly as they would in real use.
-- Two exceptions are made with plain SQL: creating login-ready demo accounts, and moving
-- finished events back in time after their check-ins were recorded.
-- =====================================================================================

select set_config('ccmgs.demo_password', 'CHANGE_ME', false);

-- Acts as a given user for the functions that follow (what a signed-in request does).
create or replace function pg_temp.demo_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), false);
  perform set_config('request.jwt.claims', case when p_user is null then '' else
    json_build_object('sub', p_user, 'role', 'authenticated')::text end, false);
end $$;

-- Creates a login-ready account (email already confirmed) and submits its profile.
create or replace function pg_temp.demo_user(p_email text, p_name text, p_student_id text, p_batch text)
returns uuid language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt(current_setting('ccmgs.demo_password'), extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', p_email, 'email_verified', true),
    'email', now(), now(), now());
  perform pg_temp.demo_as(v_id);
  perform public.complete_profile(p_name, p_student_id, 'Information and Communication Engineering', p_batch, true);
  return v_id;
end $$;

-- Dhaka wall-clock time, a number of days from today.
create or replace function pg_temp.dhaka(p_days int, p_time time) returns timestamptz language sql as $$
  select (((now() at time zone 'Asia/Dhaka')::date + p_days) + p_time) at time zone 'Asia/Dhaka'
$$;

do $demo$
declare
  v_admin uuid;
  -- people
  u_nusrat uuid; u_tanvir uuid; u_farhana uuid; u_rafiul uuid;
  u_ayesha uuid; u_mahin uuid; u_sadia uuid; u_arif uuid; u_lamia uuid; u_imran uuid; u_tasnim uuid; u_rakib uuid;
  u_nabila uuid;
  -- clubs, venues, events
  c_robo uuid; c_debate uuid; c_photo uuid;
  v_hall uuid; v_lab uuid; v_stage uuid;
  e_workshop uuid; e_debate uuid; e_bootcamp uuid; e_walk uuid; e_prep uuid;
  -- helpers
  v_app uuid; v_id uuid; v_channel uuid; v_token text; v_reg uuid; v_task uuid;
  v_user uuid; v_start timestamptz; v_shift interval;
  r record;
begin
  if current_setting('ccmgs.demo_password') = 'CHANGE_ME' or length(current_setting('ccmgs.demo_password')) < 8 then
    raise exception 'Set a demo password of at least 8 characters on the set_config line at the top of this file.';
  end if;
  if exists (select 1 from auth.users where email like '%@demo.ccmgs.test') then
    raise exception 'Demo data is already loaded (accounts @demo.ccmgs.test exist). Nothing was changed.';
  end if;
  select user_id into v_admin from public.platform_admins order by granted_at limit 1;
  if v_admin is null then
    raise exception 'Create the Master Admin first (docs/deployment.md, step 7), then run this file.';
  end if;

  -- The demo addresses must be allowed by the sign-up rules shown in Admin -> Settings.
  perform pg_temp.demo_as(v_admin);
  perform public.admin_upsert_domain('demo.ccmgs.test', true);

  -- ---------- accounts ----------
  u_nusrat  := pg_temp.demo_user('nusrat.head@demo.ccmgs.test',   'Nusrat Jahan',   'DEMO-101', '241');
  u_tanvir  := pg_temp.demo_user('tanvir.head@demo.ccmgs.test',   'Tanvir Hasan',   'DEMO-102', '241');
  u_farhana := pg_temp.demo_user('farhana.head@demo.ccmgs.test',  'Farhana Akter',  'DEMO-103', '242');
  u_rafiul  := pg_temp.demo_user('rafiul.mod@demo.ccmgs.test',    'Rafiul Islam',   'DEMO-104', '242');
  u_ayesha  := pg_temp.demo_user('ayesha@demo.ccmgs.test',        'Ayesha Siddika', 'DEMO-201', '243');
  u_mahin   := pg_temp.demo_user('mahin@demo.ccmgs.test',         'Mahin Rahman',   'DEMO-202', '243');
  u_sadia   := pg_temp.demo_user('sadia@demo.ccmgs.test',         'Sadia Islam',    'DEMO-203', '243');
  u_arif    := pg_temp.demo_user('arif@demo.ccmgs.test',          'Arif Hossain',   'DEMO-204', '242');
  u_lamia   := pg_temp.demo_user('lamia@demo.ccmgs.test',         'Lamia Chowdhury','DEMO-205', '244');
  u_imran   := pg_temp.demo_user('imran@demo.ccmgs.test',         'Imran Kabir',    'DEMO-206', '244');
  u_tasnim  := pg_temp.demo_user('tasnim@demo.ccmgs.test',        'Tasnim Ferdous', 'DEMO-207', '244');
  u_rakib   := pg_temp.demo_user('rakib@demo.ccmgs.test',         'Rakib Ahmed',    'DEMO-208', '243');
  -- Left waiting so the approval step can be shown live.
  u_nabila  := pg_temp.demo_user('nabila@demo.ccmgs.test',        'Nabila Karim',   'DEMO-209', '245');

  perform pg_temp.demo_as(v_admin);
  foreach v_user in array array[u_nusrat, u_tanvir, u_farhana, u_rafiul, u_ayesha, u_mahin, u_sadia, u_arif,
                                u_lamia, u_imran, u_tasnim, u_rakib] loop
    perform public.admin_decide_account(v_user, 'approve', null);
  end loop;

  -- ---------- clubs and Heads ----------
  c_robo   := public.admin_create_club('Robotics & Automation Club', 'robotics-automation');
  c_debate := public.admin_create_club('Debate Society', 'debate-society');
  c_photo  := public.admin_create_club('Photography Society', 'photography-society');
  foreach v_id in array array[c_robo, c_debate, c_photo] loop
    perform public.admin_set_club_status(v_id, 'active', null);
  end loop;
  perform public.admin_appoint_club_head(c_robo, u_nusrat, 'Demo data');
  perform public.admin_appoint_club_head(c_debate, u_tanvir, 'Demo data');
  perform public.admin_appoint_club_head(c_photo, u_farhana, 'Demo data');

  perform pg_temp.demo_as(u_nusrat);
  perform public.update_club_profile(c_robo, 'Build, code and test real machines',
    'Hands-on sessions on microcontrollers, sensors and small robots, from first blink to line followers.',
    'Give every member the confidence to build a working robot by the end of the semester.',
    'robotics@demo.ccmgs.test', '[]'::jsonb);
  perform public.update_club_settings(c_robo, 12, true, null, null,
    '[{"id":"why","label":"Why do you want to join?","type":"long_text","required":true}]'::jsonb, 'members');

  perform pg_temp.demo_as(u_tanvir);
  perform public.update_club_profile(c_debate, 'Think clearly, speak with evidence',
    'Weekly practice rounds in parliamentary format and preparation for inter-university tournaments.',
    'Help members argue fairly, listen carefully and speak with confidence.',
    'debate@demo.ccmgs.test', '[]'::jsonb);
  perform public.update_club_settings(c_debate, 12, true, null, null, '[]'::jsonb, 'members');

  perform pg_temp.demo_as(u_farhana);
  perform public.update_club_profile(c_photo, 'See the campus differently',
    'Photo walks, editing workshops and an end-of-semester exhibition of member work.',
    'Build a community that documents campus life with care and skill.',
    'photo@demo.ccmgs.test', '[]'::jsonb);
  perform public.update_club_settings(c_photo, 12, true, null, null, '[]'::jsonb, 'members');

  -- ---------- membership: apply, then the Head approves ----------
  for r in select * from (values
      (c_robo, u_nusrat, u_rafiul, 'I want to help run the workshops.'),
      (c_robo, u_nusrat, u_ayesha, 'I enjoyed electronics in school and want to build a robot.'),
      (c_robo, u_nusrat, u_mahin, 'Interested in embedded programming.'),
      (c_robo, u_nusrat, u_sadia, 'I want to learn sensors and Arduino.'),
      (c_robo, u_nusrat, u_arif, 'Looking for a team for the robotics contest.'),
      (c_robo, u_nusrat, u_lamia, 'Curious about automation.'),
      (c_debate, u_tanvir, u_imran, null), (c_debate, u_tanvir, u_tasnim, null),
      (c_debate, u_tanvir, u_ayesha, null), (c_debate, u_tanvir, u_rakib, null),
      (c_photo, u_farhana, u_lamia, null), (c_photo, u_farhana, u_sadia, null),
      (c_photo, u_farhana, u_rakib, null), (c_photo, u_farhana, u_mahin, null)
    ) as t(club, head, student, why) loop
    perform pg_temp.demo_as(r.student);
    v_app := public.apply_to_club(r.club, case when r.why is null then '{}'::jsonb else jsonb_build_object('why', r.why) end);
    perform pg_temp.demo_as(r.head);
    perform public.decide_application(v_app, 'approve', null);
  end loop;

  -- Pending applications for the Heads to review during a demonstration.
  perform pg_temp.demo_as(u_imran);
  perform public.apply_to_club(c_robo, '{"why":"I want to learn how to program a robot arm."}'::jsonb);
  perform pg_temp.demo_as(u_tasnim);
  perform public.apply_to_club(c_photo, '{}'::jsonb);

  -- ---------- a Moderator with two delegated permissions ----------
  perform pg_temp.demo_as(u_nusrat);
  perform public.appoint_moderator(c_robo, u_rafiul, array['notices.manage', 'events.checkin']);

  -- ---------- notices ----------
  perform pg_temp.demo_as(u_rafiul);
  v_id := public.save_notice(null, 'club', c_robo, 'members', 'Workshop kits are ready',
    'Each team can collect one Arduino kit from the club desk. Please bring your student ID.', null);
  perform public.set_notice_state(v_id, 'publish');
  perform public.set_notice_state(v_id, 'pin');

  perform pg_temp.demo_as(u_tanvir);
  v_id := public.save_notice(null, 'club', c_debate, 'members', 'Motion for next practice round',
    'This house believes that universities should make all lectures available online. Teams will be announced on the day.', null);
  perform public.set_notice_state(v_id, 'publish');

  perform pg_temp.demo_as(u_farhana);
  v_id := public.save_notice(null, 'club', c_photo, 'members', 'Photo walk route',
    'We start at the main gate, walk past the library and finish at the lake. Phones are welcome; no camera needed.', null);
  perform public.set_notice_state(v_id, 'publish');

  -- ---------- chat ----------
  select id into v_channel from public.chat_channels where club_id = c_robo and kind = 'club_wide';
  perform pg_temp.demo_as(u_nusrat);
  perform public.send_message(v_channel, 'Welcome to the club chat! Workshop photos will be shared here.');
  perform pg_temp.demo_as(u_ayesha);
  perform public.send_message(v_channel, 'Thanks! Will the bootcamp cover servo motors?');
  perform pg_temp.demo_as(u_rafiul);
  perform public.send_message(v_channel, 'Yes, servos are in session two. Bring a laptop with the Arduino IDE installed.');
  perform pg_temp.demo_as(u_mahin);
  perform public.send_message(v_channel, 'Is there a waitlist if the bootcamp fills up?');
  perform pg_temp.demo_as(u_nusrat);
  perform public.send_message(v_channel, 'Yes. If someone cancels, the first person on the waitlist gets the seat automatically.');

  select id into v_channel from public.chat_channels where club_id = c_debate and kind = 'club_wide';
  perform pg_temp.demo_as(u_tanvir);
  perform public.send_message(v_channel, 'Great round last week, everyone. Feedback sheets are in the notices.');
  perform pg_temp.demo_as(u_tasnim);
  perform public.send_message(v_channel, 'Can we practise rebuttals before the next round?');

  -- ---------- meetings ----------
  perform pg_temp.demo_as(u_nusrat);
  v_id := public.save_meeting(null, c_robo, 'Monthly planning meeting', 'Bootcamp plan, kit budget, contest team',
    'Robotics lab', pg_temp.dhaka(-12, '15:00'), pg_temp.dhaka(-12, '16:00'));
  perform public.record_meeting_attendance(v_id, u_rafiul, 'present');
  perform public.record_meeting_attendance(v_id, u_ayesha, 'present');
  perform public.record_meeting_attendance(v_id, u_mahin, 'present');
  perform public.record_meeting_attendance(v_id, u_arif, 'excused');
  perform public.set_meeting_status(v_id, 'completed',
    'Agreed to run a three-day Arduino bootcamp. Rafiul will prepare the kits. Contest team to be chosen after the bootcamp.');
  perform public.save_meeting(null, c_robo, 'Bootcamp final check', 'Room, kits, attendance list',
    'Robotics lab', pg_temp.dhaka(6, '14:00'), pg_temp.dhaka(6, '14:45'));

  -- ---------- tasks ----------
  v_task := public.save_task(null, c_robo, 'Prepare workshop kits', 'Twelve kits with board, breadboard and sensors', 'high', pg_temp.dhaka(-8, '17:00'));
  perform public.assign_task(v_task, array[u_rafiul]);
  perform public.set_task_status(v_task, 'in_progress');
  perform public.set_task_status(v_task, 'done');
  v_task := public.save_task(null, c_robo, 'Book the lab for the bootcamp', 'Confirm the room with the department office', 'medium', pg_temp.dhaka(4, '12:00'));
  perform public.assign_task(v_task, array[u_mahin]);
  perform public.set_task_status(v_task, 'in_progress');
  v_task := public.save_task(null, c_robo, 'Design the bootcamp poster', null, 'low', pg_temp.dhaka(5, '18:00'));
  perform public.assign_task(v_task, array[u_ayesha, u_sadia]);

  -- ---------- venues ----------
  perform pg_temp.demo_as(v_admin);
  v_hall  := public.admin_save_venue(null, 'Seminar Hall A (demo)', 'Ground floor, main academic building', 120, true);
  v_lab   := public.admin_save_venue(null, 'Computer Lab 3 (demo)', 'Third floor, room 305', 40, true);
  v_stage := public.admin_save_venue(null, 'Open Stage (demo)', 'Beside the central field', 300, true);

  -- ---------- two finished events: run them now, then move them into the past ----------
  for r in select * from (values
      (1, c_robo, u_nusrat, 'Line Follower Robot Workshop', v_lab, -21, 30, 'members'),
      (2, c_debate, u_tanvir, 'Intra-Department Debate Round', v_hall, -10, 60, 'campus')
    ) as t(n, club, head, title, venue, days_ago, capacity, visibility) loop
    perform pg_temp.demo_as(r.head);
    v_id := public.save_event(null, r.club, r.title,
      case r.n when 1 then 'Build and tune a two-sensor line follower in teams of three.'
               else 'Practice round in parliamentary format with adjudicator feedback.' end,
      r.venue, null, now() + interval '20 minutes', now() + interval '3 hours',
      now() - interval '1 day', now() + interval '10 minutes', r.capacity, true, r.visibility, true);
    perform public.set_event_status(v_id, 'publish', null);
    if r.n = 1 then e_workshop := v_id; else e_debate := v_id; end if;

    -- registrations and QR check-ins (Lamia registers for the workshop but does not attend)
    foreach v_user in array case r.n when 1 then array[u_ayesha, u_mahin, u_sadia, u_arif, u_lamia]
                                     else array[u_imran, u_tasnim, u_rakib, u_ayesha] end loop
      perform pg_temp.demo_as(v_user);
      perform public.register_for_event(v_id);
      if v_user <> u_lamia then
        v_token := public.issue_checkin_token(v_id);
        perform pg_temp.demo_as(case when r.n = 1 then u_rafiul else r.head end);
        perform public.check_in(v_id, v_token);
      end if;
    end loop;

    -- Move the event and its records to the past date (Dhaka time, 10:00-13:00).
    v_start := pg_temp.dhaka(r.days_ago, '10:00');
    v_shift := v_start - (select starts_at from public.events where id = v_id);
    update public.events set starts_at = starts_at + v_shift, ends_at = ends_at + v_shift,
      registration_opens_at = registration_opens_at + v_shift - interval '6 days',
      registration_closes_at = registration_closes_at + v_shift, published_at = published_at + v_shift - interval '6 days'
      where id = v_id;
    update public.venue_bookings set during = tstzrange(lower(during) + v_shift, upper(during) + v_shift) where event_id = v_id;
    update public.event_registrations set registered_at = registered_at + v_shift - interval '3 days',
      confirmed_at = confirmed_at + v_shift - interval '3 days' where event_id = v_id;
    update public.event_attendance set checked_in_at = checked_in_at + v_shift where event_id = v_id;

    perform pg_temp.demo_as(r.head);
    perform public.set_event_status(v_id, 'complete', null);
  end loop;

  -- feedback from attendees
  perform pg_temp.demo_as(u_ayesha);  perform public.submit_feedback(e_workshop, 5, 'Clear steps and patient mentors. Our robot finished the track!');
  perform pg_temp.demo_as(u_mahin);   perform public.submit_feedback(e_workshop, 4, 'Great session. More time for tuning would help.');
  perform pg_temp.demo_as(u_sadia);   perform public.submit_feedback(e_workshop, 5, null);
  perform pg_temp.demo_as(u_imran);   perform public.submit_feedback(e_debate, 4, 'Useful adjudicator comments.');
  perform pg_temp.demo_as(u_tasnim);  perform public.submit_feedback(e_debate, 5, 'Loved the format.');

  -- certificates for everyone who checked in
  perform pg_temp.demo_as(u_nusrat);  perform public.issue_certificates(e_workshop);
  perform pg_temp.demo_as(u_tanvir);  perform public.issue_certificates(e_debate);
  update public.certificates c set issued_at = e.ends_at + interval '1 day'
    from public.events e where e.id = c.event_id and c.event_id in (e_workshop, e_debate);

  -- ---------- upcoming events ----------
  perform pg_temp.demo_as(u_nusrat);
  e_bootcamp := public.save_event(null, c_robo, 'Arduino Basics Bootcamp',
    'Three short sessions: digital pins, sensors and servo motors. Laptops required.',
    v_lab, null, pg_temp.dhaka(9, '10:00'), pg_temp.dhaka(9, '13:00'),
    now() - interval '1 day', pg_temp.dhaka(8, '23:00'), 3, true, 'members', true);
  perform public.set_event_status(e_bootcamp, 'publish', null);
  -- three seats: the fourth student is placed on the waitlist
  foreach v_user in array array[u_ayesha, u_mahin, u_sadia, u_arif] loop
    perform pg_temp.demo_as(v_user);
    perform public.register_for_event(e_bootcamp);
  end loop;

  perform pg_temp.demo_as(u_farhana);
  e_walk := public.save_event(null, c_photo, 'Campus Photo Walk',
    'A relaxed one-hour walk with tips on light and composition. Open to the whole campus.',
    v_stage, null, pg_temp.dhaka(5, '16:00'), pg_temp.dhaka(5, '17:30'),
    now() - interval '1 day', pg_temp.dhaka(5, '12:00'), 25, true, 'campus', false);
  perform public.set_event_status(e_walk, 'publish', null);
  foreach v_user in array array[u_lamia, u_rakib, u_imran] loop
    perform pg_temp.demo_as(v_user);
    perform public.register_for_event(e_walk);
  end loop;

  perform pg_temp.demo_as(u_tanvir);
  e_prep := public.save_event(null, c_debate, 'Inter-University Debate Preparation',
    'Draft plan; the date may change.', null, 'Debate room (to be confirmed)',
    pg_temp.dhaka(20, '15:00'), pg_temp.dhaka(20, '18:00'), null, null, 20, true, 'members', true);

  -- ---------- email: never send anything to the demo addresses ----------
  update public.email_outbox set status = 'dead', last_error = 'Demo address: not sent'
    where to_email::text like '%@demo.ccmgs.test' and status <> 'sent';

  perform pg_temp.demo_as(null);
  raise notice 'CCMGS demo data loaded: 13 accounts, 3 clubs, 5 events, % certificates.',
    (select count(*) from public.certificates where event_id in (e_workshop, e_debate));
end
$demo$;

select set_config('ccmgs.demo_password', '', false);
