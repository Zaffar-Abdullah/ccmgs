-- QR check-in, attendance and post-event feedback. Owner: Zaffar.

create table public.event_attendance (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.event_registrations (id) on delete restrict,
  event_id uuid not null references public.events (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  checked_in_at timestamptz not null default now(),
  checked_in_by uuid not null references public.profiles (user_id),
  method text not null check (method in ('qr', 'manual')),
  manual_reason text check (manual_reason is null or char_length(manual_reason) <= 300),
  check (method = 'qr' or manual_reason is not null)
);
create index event_attendance_event_idx on public.event_attendance (event_id);
create index event_attendance_user_idx on public.event_attendance (user_id);

create table public.event_feedback (
  event_id uuid not null references public.events (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 1000),
  submitted_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.event_attendance enable row level security;
alter table public.event_feedback enable row level security;

create policy attendance_select on public.event_attendance
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (select 1 from public.events e where e.id = event_id and (app.is_platform_admin()
     or app.has_club_permission(e.club_id, 'events.manage') or app.has_club_permission(e.club_id, 'events.checkin')))
);

create policy feedback_select on public.event_feedback
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (select 1 from public.events e where e.id = event_id and (app.is_platform_admin() or app.has_club_permission(e.club_id, 'events.manage')))
);

revoke insert, update, delete on public.event_attendance, public.event_feedback from anon, authenticated;

-- Issues a fresh single-use check-in token for the student's own confirmed registration.
-- Only its SHA-256 hash is stored; opening the ticket again replaces the old token.
create or replace function public.issue_checkin_token(p_event_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.require_active();
  e public.events%rowtype;
  v_reg public.event_registrations%rowtype;
  v_token text;
begin
  select * into e from public.events where id = p_event_id;
  if not found or e.status <> 'published' or now() >= e.ends_at then perform app.fail('INVALID_STATE', 'Check-in is not available'); end if;
  select * into v_reg from public.event_registrations where event_id = p_event_id and user_id = v_uid and status = 'confirmed' for update;
  if not found then perform app.fail('NOT_FOUND', 'You do not have a confirmed seat'); end if;
  if exists (select 1 from public.event_attendance where registration_id = v_reg.id) then
    return null;  -- already checked in; no token needed
  end if;
  v_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  update public.event_registrations
  set checkin_token_hash = extensions.digest(v_token, 'sha256'), checkin_token_issued_at = now()
  where id = v_reg.id;
  return v_token;
end;
$$;

-- Organizer scans a student's QR code.
create or replace function public.check_in(p_event_id uuid, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.events%rowtype;
  v_reg public.event_registrations%rowtype;
  v_name text;
  v_inserted int;
begin
  select * into e from public.events where id = p_event_id;
  if not found then perform app.fail('NOT_FOUND'); end if;
  perform app.require_club_permission(e.club_id, 'events.checkin');
  perform app.check_rate_limit('check_in', 120, interval '1 minute');
  if e.status <> 'published' then perform app.fail('INVALID_STATE', 'The event is not open for check-in'); end if;
  if now() < e.starts_at - make_interval(mins => e.checkin_opens_minutes_before) or now() > e.ends_at + interval '2 hours' then
    perform app.fail('WINDOW_CLOSED', 'Check-in is outside the allowed time window');
  end if;
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{20,64}$' then perform app.fail('INVALID_TOKEN', 'This QR code is not valid'); end if;
  select * into v_reg from public.event_registrations
  where event_id = p_event_id and checkin_token_hash = extensions.digest(p_token, 'sha256');
  if not found then perform app.fail('INVALID_TOKEN', 'This QR code is not valid for this event'); end if;
  if v_reg.status <> 'confirmed' then perform app.fail('INVALID_STATE', 'This registration is not confirmed'); end if;
  select full_name into v_name from public.profiles where user_id = v_reg.user_id;
  insert into public.event_attendance (registration_id, event_id, user_id, checked_in_by, method)
  values (v_reg.id, p_event_id, v_reg.user_id, auth.uid(), 'qr')
  on conflict (registration_id) do nothing;
  get diagnostics v_inserted = row_count;
  -- The token is single-use.
  update public.event_registrations set checkin_token_hash = null where id = v_reg.id;
  return jsonb_build_object('result', case when v_inserted = 1 then 'checked_in' else 'already_checked_in' end, 'full_name', v_name);
end;
$$;

create or replace function public.manual_check_in(p_registration_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg public.event_registrations%rowtype;
  e public.events%rowtype;
  v_reason text := app.clean_text(p_reason, 'Reason', 3, 300);
begin
  select * into v_reg from public.event_registrations where id = p_registration_id;
  if not found then perform app.fail('NOT_FOUND'); end if;
  select * into e from public.events where id = v_reg.event_id;
  perform app.require_club_permission(e.club_id, 'events.checkin');
  if e.status not in ('published', 'completed') then perform app.fail('INVALID_STATE', 'Check-in is closed'); end if;
  if v_reg.status <> 'confirmed' then perform app.fail('INVALID_STATE', 'Only confirmed registrations can be checked in'); end if;
  insert into public.event_attendance (registration_id, event_id, user_id, checked_in_by, method, manual_reason)
  values (v_reg.id, v_reg.event_id, v_reg.user_id, auth.uid(), 'manual', v_reason);
  perform app.write_audit('attendance.manual', 'event_registration', p_registration_id::text, e.club_id,
    'Manual check-in', null, jsonb_build_object('reason', v_reason));
exception when unique_violation then
  perform app.fail('DUPLICATE', 'Already checked in');
end;
$$;

create or replace function public.submit_feedback(p_event_id uuid, p_rating int, p_comment text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.require_active();
begin
  if not exists (select 1 from public.event_attendance where event_id = p_event_id and user_id = v_uid) then
    perform app.fail('FORBIDDEN', 'Only attendees can give feedback');
  end if;
  if p_rating is null or p_rating not between 1 and 5 then perform app.fail('VALIDATION', 'Rating must be 1-5'); end if;
  insert into public.event_feedback (event_id, user_id, rating, comment)
  values (p_event_id, v_uid, p_rating, app.clean_text(p_comment, 'Comment', 0, 1000))
  on conflict (event_id, user_id) do update set rating = excluded.rating, comment = excluded.comment, submitted_at = now();
end;
$$;

grant execute on function public.issue_checkin_token(uuid) to authenticated;
grant execute on function public.check_in(uuid, text) to authenticated;
grant execute on function public.manual_check_in(uuid, text) to authenticated;
grant execute on function public.submit_feedback(uuid, int, text) to authenticated;
