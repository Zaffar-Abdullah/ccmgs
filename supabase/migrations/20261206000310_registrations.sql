-- Event registration with capacity, waitlist and promotion. Owner: Zaffar.

create table public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  status text not null check (status in ('confirmed', 'waitlisted', 'cancelled')),
  registered_at timestamptz not null default clock_timestamp(),
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason is null or cancel_reason in ('self', 'organizer', 'event_cancelled')),
  checkin_token_hash bytea,
  checkin_token_issued_at timestamptz,
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check (status <> 'confirmed' or confirmed_at is not null)
);
create unique index event_registrations_one_live on public.event_registrations (event_id, user_id) where status <> 'cancelled';
create unique index event_registrations_token on public.event_registrations (checkin_token_hash) where checkin_token_hash is not null;
create index event_registrations_queue_idx on public.event_registrations (event_id, status, registered_at);
create index event_registrations_user_idx on public.event_registrations (user_id, registered_at desc);

alter table public.event_registrations enable row level security;

create policy registrations_select on public.event_registrations
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.events e where e.id = event_id
      and (app.is_platform_admin() or app.has_club_permission(e.club_id, 'events.manage') or app.has_club_permission(e.club_id, 'events.checkin'))
  )
);
revoke insert, update, delete on public.event_registrations from anon, authenticated;

-- Event chat access (called by the chat module's can_read_channel).
create or replace function app.event_channel_access(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id
      and (app.has_any_club_role(e.club_id)
           or exists (select 1 from public.event_registrations r
                      where r.event_id = e.id and r.user_id = auth.uid() and r.status = 'confirmed'))
  );
$$;

-- Promotes the oldest waitlisted registrations into free seats. Caller holds the event row lock.
create or replace function app.promote_waitlist(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.events%rowtype;
  v_free int;
  v_promoted uuid[];
begin
  select * into e from public.events where id = p_event_id;
  if e.status <> 'published' or e.ends_at <= now() then return; end if;
  if e.capacity is null then
    v_free := 2147483647;
  else
    select e.capacity - count(*) into v_free from public.event_registrations where event_id = p_event_id and status = 'confirmed';
  end if;
  if v_free <= 0 then return; end if;
  with next_in_line as (
    select id from public.event_registrations
    where event_id = p_event_id and status = 'waitlisted'
    order by registered_at, id
    limit v_free
  ), promoted as (
    update public.event_registrations r set status = 'confirmed', confirmed_at = now()
    from next_in_line n where r.id = n.id
    returning r.user_id
  )
  select array_agg(user_id) into v_promoted from promoted;
  perform app.notify(v_promoted, 'event.promoted', 'You got a seat: ' || left(e.title, 120), null,
    '/events/' || p_event_id::text, 'event', p_event_id::text);
end;
$$;

create or replace function public.register_for_event(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.require_active();
  e public.events%rowtype;
  v_confirmed int;
  v_status text;
  v_id uuid;
begin
  perform app.check_rate_limit('event_register', 20, interval '1 hour');
  -- The row lock makes concurrent registrations for this event wait their turn,
  -- so the capacity count below is always accurate.
  select * into e from public.events where id = p_event_id for update;
  if not found or not app.can_view_event(e.club_id, e.status, e.visibility) then perform app.fail('NOT_FOUND', 'Event not found'); end if;
  if e.status <> 'published' then perform app.fail('INVALID_STATE', 'Registration is not open for this event'); end if;
  if now() < coalesce(e.registration_opens_at, e.published_at)
     or now() >= coalesce(e.registration_closes_at, e.starts_at) then
    perform app.fail('WINDOW_CLOSED', 'Registration is closed');
  end if;
  if e.visibility = 'members' and not (app.is_active_member(e.club_id) or app.has_any_club_role(e.club_id)) then
    perform app.fail('FORBIDDEN', 'This event is for club members only');
  end if;
  if exists (select 1 from public.event_registrations where event_id = p_event_id and user_id = v_uid and status <> 'cancelled') then
    perform app.fail('DUPLICATE', 'You are already registered');
  end if;

  select count(*) into v_confirmed from public.event_registrations where event_id = p_event_id and status = 'confirmed';
  if e.capacity is null or v_confirmed < e.capacity then
    v_status := 'confirmed';
  elsif e.waitlist_enabled then
    v_status := 'waitlisted';
  else
    perform app.fail('EVENT_FULL', 'The event is full');
  end if;

  insert into public.event_registrations (event_id, user_id, status, confirmed_at)
  values (p_event_id, v_uid, v_status, case when v_status = 'confirmed' then now() end)
  returning id into v_id;
  return jsonb_build_object('registration_id', v_id, 'status', v_status);
end;
$$;

create or replace function public.cancel_registration(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.require_active();
  e public.events%rowtype;
  v_reg public.event_registrations%rowtype;
begin
  select * into e from public.events where id = p_event_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  select * into v_reg from public.event_registrations where event_id = p_event_id and user_id = v_uid and status <> 'cancelled' for update;
  if not found then perform app.fail('NOT_FOUND', 'You are not registered'); end if;
  if now() >= e.starts_at then perform app.fail('INVALID_STATE', 'The event has already started'); end if;
  update public.event_registrations set status = 'cancelled', cancelled_at = now(), cancel_reason = 'self', checkin_token_hash = null
  where id = v_reg.id;
  if v_reg.status = 'confirmed' then perform app.promote_waitlist(p_event_id); end if;
end;
$$;

create or replace function public.organizer_cancel_registration(p_registration_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg public.event_registrations%rowtype;
  e public.events%rowtype;
  v_reason text := app.clean_text(p_reason, 'Reason', 3, 500);
begin
  select * into v_reg from public.event_registrations where id = p_registration_id;
  if not found then perform app.fail('NOT_FOUND'); end if;
  select * into e from public.events where id = v_reg.event_id for update;
  perform app.require_club_permission(e.club_id, 'events.manage');
  select * into v_reg from public.event_registrations where id = p_registration_id for update;
  if v_reg.status = 'cancelled' then perform app.fail('INVALID_STATE', 'Already cancelled'); end if;
  update public.event_registrations set status = 'cancelled', cancelled_at = now(), cancel_reason = 'organizer', checkin_token_hash = null
  where id = p_registration_id;
  perform app.write_audit('registration.cancelled_by_organizer', 'event_registration', p_registration_id::text, e.club_id,
    'Organizer cancelled a registration', null, jsonb_build_object('reason', v_reason));
  perform app.notify(array[v_reg.user_id], 'event.updated', 'Your registration was cancelled: ' || left(e.title, 100), v_reason,
    '/events/' || e.id::text, 'event', e.id::text);
  if v_reg.status = 'confirmed' then perform app.promote_waitlist(e.id); end if;
end;
$$;

-- The signed-in student's registration with waitlist position.
create or replace function public.get_my_registration(p_event_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'status', r.status, 'registered_at', r.registered_at,
    'waitlist_position', case when r.status = 'waitlisted' then (
      select count(*) + 1 from public.event_registrations w
      where w.event_id = r.event_id and w.status = 'waitlisted' and (w.registered_at, w.id) < (r.registered_at, r.id)) end
  )
  from public.event_registrations r
  where r.event_id = p_event_id and r.user_id = auth.uid() and r.status <> 'cancelled';
$$;

-- Seat counts for an event page (visible to anyone who can see the event).
create or replace function public.get_event_counts(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.events%rowtype;
begin
  select * into e from public.events where id = p_event_id;
  if not found or not app.can_view_event(e.club_id, e.status, e.visibility) then perform app.fail('NOT_FOUND'); end if;
  return jsonb_build_object(
    'confirmed', (select count(*) from public.event_registrations where event_id = p_event_id and status = 'confirmed'),
    'waitlisted', (select count(*) from public.event_registrations where event_id = p_event_id and status = 'waitlisted'),
    'capacity', e.capacity
  );
end;
$$;

create or replace function public.list_event_participants(p_event_id uuid)
returns table (registration_id uuid, user_id uuid, full_name text, student_id text, email text, status text,
               registered_at timestamptz, checked_in_at timestamptz, check_in_method text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_club uuid;
  v_full boolean;
begin
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then perform app.fail('NOT_FOUND'); end if;
  v_full := app.is_platform_admin() or app.has_club_permission(v_club, 'events.manage');
  if not (v_full or app.has_club_permission(v_club, 'events.checkin')) then perform app.fail('FORBIDDEN'); end if;
  return query
  select r.id, r.user_id, p.full_name, p.student_id, case when v_full then p.email::text end, r.status, r.registered_at,
    a.checked_in_at, a.method
  from public.event_registrations r
  join public.profiles p on p.user_id = r.user_id
  left join public.event_attendance a on a.registration_id = r.id
  where r.event_id = p_event_id
  order by case r.status when 'confirmed' then 0 when 'waitlisted' then 1 else 2 end, r.registered_at;
end;
$$;

grant execute on function public.register_for_event(uuid) to authenticated;
grant execute on function public.cancel_registration(uuid) to authenticated;
grant execute on function public.organizer_cancel_registration(uuid, text) to authenticated;
grant execute on function public.get_my_registration(uuid) to authenticated;
grant execute on function public.get_event_counts(uuid) to authenticated;
grant execute on function public.list_event_participants(uuid) to authenticated;
