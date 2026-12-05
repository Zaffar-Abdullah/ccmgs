-- Venues (with overlap prevention) and events. Owner: Zaffar.

insert into public.notification_types (code, module, description, is_critical, email_default) values
  ('event.published', 'events', 'A new event was published in your club', false, false),
  ('event.cancelled', 'events', 'An event you registered for was cancelled', false, true),
  ('event.updated', 'events', 'An event you registered for changed', false, false),
  ('event.promoted', 'events', 'You moved from the waitlist to confirmed', false, true),
  ('event.reminder', 'events', 'Reminder: your event starts soon', false, false),
  ('certificate.issued', 'events', 'Your certificate is ready', false, true),
  ('certificate.revoked', 'events', 'A certificate of yours was revoked', false, true);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name extensions.citext not null unique check (char_length(name) between 2 and 120),
  location_note text check (location_note is null or char_length(location_note) <= 200),
  capacity int check (capacity is null or capacity > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete restrict,
  title text not null check (char_length(title) between 3 and 150),
  description text check (description is null or char_length(description) <= 5000),
  venue_id uuid references public.venues (id),
  location_text text check (location_text is null or char_length(location_text) <= 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  capacity int check (capacity is null or capacity > 0),
  waitlist_enabled boolean not null default true,
  visibility text not null default 'members' check (visibility in ('members', 'campus')),
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled', 'completed')),
  certificates_enabled boolean not null default false,
  checkin_opens_minutes_before smallint not null default 60 check (checkin_opens_minutes_before between 0 and 720),
  published_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  completed_at timestamptz,
  created_by uuid not null references public.profiles (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (registration_closes_at is null or registration_closes_at <= ends_at),
  check (registration_opens_at is null or registration_closes_at is null or registration_closes_at > registration_opens_at),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check ((status = 'completed') = (completed_at is not null))
);
create index events_club_idx on public.events (club_id, starts_at desc);
create index events_status_idx on public.events (status, starts_at);
create trigger events_updated_at before update on public.events for each row execute function app.set_updated_at();

-- One booking per event; confirmed bookings of the same venue can never overlap.
create table public.venue_bookings (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues (id),
  event_id uuid not null unique references public.events (id) on delete restrict,
  during tstzrange not null,
  status text not null default 'tentative' check (status in ('tentative', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint venue_no_overlap exclude using gist (venue_id with =, during with &&) where (status = 'confirmed')
);

-- Now that events exist, chat channels may point at them.
alter table public.chat_channels
  add constraint chat_channels_event_id_fkey foreign key (event_id) references public.events (id) on delete restrict;

-- ---------- visibility ----------

create or replace function app.can_view_event(p_club_id uuid, p_status text, p_visibility text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_platform_admin()
    or app.has_club_permission(p_club_id, 'events.manage')
    or app.has_club_permission(p_club_id, 'events.checkin')
    or (
      p_status in ('published', 'completed', 'cancelled')
      and app.is_active_account()
      and (p_visibility = 'campus' or app.is_active_member(p_club_id) or app.has_any_club_role(p_club_id))
    );
$$;

alter table public.venues enable row level security;
alter table public.events enable row level security;
alter table public.venue_bookings enable row level security;

create policy venues_select on public.venues for select to authenticated using (app.is_active_account());
create policy events_select on public.events for select to authenticated using (app.can_view_event(club_id, status, visibility));
create policy venue_bookings_select on public.venue_bookings for select to authenticated using (app.is_active_account());

revoke insert, update, delete on public.venues, public.events, public.venue_bookings from anon, authenticated;

-- ---------- venue admin ----------

create or replace function public.admin_save_venue(p_id uuid, p_name text, p_location_note text, p_capacity int, p_is_active boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.require_admin();
  if p_capacity is not null and p_capacity <= 0 then perform app.fail('VALIDATION', 'Capacity must be positive'); end if;
  begin
    if p_id is null then
      insert into public.venues (name, location_note, capacity, is_active)
      values (app.clean_text(p_name, 'Venue name', 2, 120), app.clean_text(p_location_note, 'Location note', 0, 200), p_capacity, coalesce(p_is_active, true))
      returning id into v_id;
    else
      update public.venues set name = app.clean_text(p_name, 'Venue name', 2, 120), location_note = app.clean_text(p_location_note, 'Location note', 0, 200),
        capacity = p_capacity, is_active = coalesce(p_is_active, true)
      where id = p_id returning id into v_id;
      if v_id is null then perform app.fail('NOT_FOUND'); end if;
    end if;
  exception when unique_violation then
    perform app.fail('DUPLICATE', 'A venue with this name exists');
  end;
  perform app.write_audit('venue.saved', 'venue', v_id::text, null, 'Venue saved: ' || p_name);
  return v_id;
end;
$$;

-- Keeps the event's venue booking in step with the event (tentative while draft).
create or replace function app.sync_venue_booking(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.events%rowtype;
begin
  select * into e from public.events where id = p_event_id;
  if e.venue_id is null or e.status in ('cancelled') then
    update public.venue_bookings set status = 'cancelled' where event_id = p_event_id;
    if e.venue_id is null then
      delete from public.venue_bookings where event_id = p_event_id and status = 'cancelled';
    end if;
    return;
  end if;
  begin
    insert into public.venue_bookings (venue_id, event_id, during, status)
    values (e.venue_id, e.id, tstzrange(e.starts_at, e.ends_at, '[)'),
            case when e.status in ('published', 'completed') then 'confirmed' else 'tentative' end)
    on conflict (event_id) do update set venue_id = excluded.venue_id, during = excluded.during, status = excluded.status;
  exception when exclusion_violation then
    perform app.fail('VENUE_CONFLICT', 'The venue is already booked for an overlapping time');
  end;
end;
$$;

-- ---------- event lifecycle ----------

create or replace function public.save_event(
  p_id uuid, p_club_id uuid, p_title text, p_description text, p_venue_id uuid, p_location_text text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_registration_opens_at timestamptz, p_registration_closes_at timestamptz,
  p_capacity int, p_waitlist_enabled boolean, p_visibility text, p_certificates_enabled boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.events%rowtype;
  v_club uuid := p_club_id;
  v_id uuid;
  v_confirmed int;
  v_recipients uuid[];
begin
  if p_id is not null then
    select * into v_old from public.events where id = p_id for update;
    if not found then perform app.fail('NOT_FOUND'); end if;
    if v_old.status not in ('draft', 'published') then perform app.fail('INVALID_STATE', 'Cancelled or completed events cannot be edited'); end if;
    v_club := v_old.club_id;
  end if;
  perform app.require_club_permission(v_club, 'events.manage');
  if (select status from public.clubs where id = v_club) <> 'active' then perform app.fail('INVALID_STATE', 'The club is not active'); end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then perform app.fail('VALIDATION', 'The event must end after it starts'); end if;
  if p_registration_closes_at is not null and p_registration_closes_at > p_ends_at then
    perform app.fail('VALIDATION', 'Registration must close before the event ends');
  end if;
  if p_registration_opens_at is not null and p_registration_closes_at is not null and p_registration_closes_at <= p_registration_opens_at then
    perform app.fail('VALIDATION', 'Registration must close after it opens');
  end if;
  if p_capacity is not null and p_capacity <= 0 then perform app.fail('VALIDATION', 'Capacity must be positive or empty'); end if;
  if p_visibility not in ('members', 'campus') then perform app.fail('VALIDATION', 'Unknown visibility'); end if;
  if p_venue_id is not null and not exists (select 1 from public.venues where id = p_venue_id and is_active) then
    perform app.fail('VALIDATION', 'Choose an active venue');
  end if;

  if p_id is null then
    insert into public.events (club_id, title, description, venue_id, location_text, starts_at, ends_at,
      registration_opens_at, registration_closes_at, capacity, waitlist_enabled, visibility, certificates_enabled, created_by)
    values (v_club, app.clean_text(p_title, 'Title', 3, 150), app.clean_text(p_description, 'Description', 0, 5000), p_venue_id,
      app.clean_text(p_location_text, 'Location', 0, 200), p_starts_at, p_ends_at, p_registration_opens_at, p_registration_closes_at,
      p_capacity, coalesce(p_waitlist_enabled, true), p_visibility, coalesce(p_certificates_enabled, false), auth.uid())
    returning id into v_id;
  else
    if v_old.status = 'published' and p_capacity is not null then
      select count(*) into v_confirmed from public.event_registrations where event_id = p_id and status = 'confirmed';
      if p_capacity < v_confirmed then
        perform app.fail('VALIDATION', format('Capacity cannot be below the %s confirmed participants', v_confirmed));
      end if;
    end if;
    update public.events set title = app.clean_text(p_title, 'Title', 3, 150), description = app.clean_text(p_description, 'Description', 0, 5000),
      venue_id = p_venue_id, location_text = app.clean_text(p_location_text, 'Location', 0, 200), starts_at = p_starts_at, ends_at = p_ends_at,
      registration_opens_at = p_registration_opens_at, registration_closes_at = p_registration_closes_at, capacity = p_capacity,
      waitlist_enabled = coalesce(p_waitlist_enabled, true), visibility = p_visibility, certificates_enabled = coalesce(p_certificates_enabled, false)
    where id = p_id;
    v_id := p_id;
    if v_old.status = 'published' and (v_old.starts_at <> p_starts_at or v_old.venue_id is distinct from p_venue_id
        or v_old.location_text is distinct from p_location_text) then
      select array_agg(user_id) into v_recipients from public.event_registrations where event_id = p_id and status <> 'cancelled';
      perform app.notify(v_recipients, 'event.updated', 'Event changed: ' || left(p_title, 120), 'Check the new time or place.',
        '/events/' || p_id::text, 'event', p_id::text);
      perform app.write_audit('event.updated', 'event', p_id::text, v_club, 'Published event time or place changed');
    end if;
  end if;
  perform app.sync_venue_booking(v_id);
  return v_id;
end;
$$;

create or replace function public.set_event_status(p_id uuid, p_action text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.events%rowtype;
  v_reason text := app.clean_text(p_reason, 'Reason', 0, 500);
  v_recipients uuid[];
begin
  select * into e from public.events where id = p_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  perform app.require_club_permission(e.club_id, 'events.manage');

  if p_action = 'publish' then
    if e.status <> 'draft' then perform app.fail('INVALID_STATE', 'Only drafts can be published'); end if;
    if e.ends_at <= now() then perform app.fail('VALIDATION', 'The event has already ended'); end if;
    update public.events set status = 'published', published_at = now() where id = p_id;
    perform app.sync_venue_booking(p_id);
    insert into public.chat_channels (scope, club_id, kind, event_id, name)
    values ('club', e.club_id, 'event', e.id, left('Event: ' || e.title, 80)) on conflict do nothing;
    select array_agg(user_id) into v_recipients from public.club_memberships where club_id = e.club_id and status = 'active';
    perform app.notify(v_recipients, 'event.published', 'New event: ' || left(e.title, 120), null, '/events/' || p_id::text, 'event', p_id::text);
    perform app.write_audit('event.published', 'event', p_id::text, e.club_id, 'Published event: ' || left(e.title, 100));
  elsif p_action = 'cancel' then
    if e.status not in ('draft', 'published') then perform app.fail('INVALID_STATE', 'This event cannot be cancelled'); end if;
    if v_reason is null then perform app.fail('VALIDATION', 'A reason is required'); end if;
    select array_agg(user_id) into v_recipients from public.event_registrations where event_id = p_id and status <> 'cancelled';
    update public.event_registrations set status = 'cancelled', cancelled_at = now(), cancel_reason = 'event_cancelled'
    where event_id = p_id and status <> 'cancelled';
    update public.events set status = 'cancelled', cancelled_at = now(), cancel_reason = v_reason where id = p_id;
    perform app.sync_venue_booking(p_id);
    update public.chat_channels set is_archived = true where event_id = p_id;
    perform app.notify(v_recipients, 'event.cancelled', 'Event cancelled: ' || left(e.title, 120), v_reason, '/events/' || p_id::text, 'event', p_id::text);
    perform app.write_audit('event.cancelled', 'event', p_id::text, e.club_id, 'Cancelled event: ' || left(e.title, 100), null, jsonb_build_object('reason', v_reason));
  elsif p_action = 'complete' then
    if e.status <> 'published' then perform app.fail('INVALID_STATE', 'Only published events can be completed'); end if;
    if now() < e.starts_at then perform app.fail('INVALID_STATE', 'The event has not started yet'); end if;
    update public.events set status = 'completed', completed_at = now() where id = p_id;
    perform app.write_audit('event.completed', 'event', p_id::text, e.club_id, 'Completed event: ' || left(e.title, 100));
  else
    perform app.fail('VALIDATION', 'Unknown action');
  end if;
end;
$$;

grant execute on function public.admin_save_venue(uuid, text, text, int, boolean) to authenticated;
grant execute on function public.save_event(uuid, uuid, text, text, uuid, text, timestamptz, timestamptz, timestamptz, timestamptz, int, boolean, text, boolean) to authenticated;
grant execute on function public.set_event_status(uuid, text, text) to authenticated;
