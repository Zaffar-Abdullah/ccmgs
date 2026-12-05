-- Group chat: channels, messages, reports, mutes, realtime authorization. Owner: Abdulla.
-- Access is DERIVED from membership/roles (no copied member lists), see ADR-11.

insert into public.notification_types (code, module, description, is_critical, email_default) values
  ('chat.report_resolved', 'clubs', 'A chat report you made was handled', false, false);

create table public.chat_channels (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('platform', 'club')),
  club_id uuid references public.clubs (id) on delete restrict,
  kind text not null check (kind in ('heads_council', 'club_wide', 'leadership', 'event')),
  event_id uuid,  -- foreign key to events is added by the events module migration
  name text not null check (char_length(name) between 2 and 80),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  check ((scope = 'platform') = (kind = 'heads_council')),
  check ((scope = 'club') = (club_id is not null)),
  check ((kind = 'event') = (event_id is not null))
);
create unique index chat_channels_club_kind on public.chat_channels (club_id, kind) where kind in ('club_wide', 'leadership');
create unique index chat_channels_event on public.chat_channels (event_id) where event_id is not null;
create unique index chat_channels_heads_council on public.chat_channels (kind) where kind = 'heads_council';

create table public.chat_messages (
  id bigint generated always as identity primary key,
  channel_id uuid not null references public.chat_channels (id) on delete restrict,
  sender_id uuid not null references public.profiles (user_id) on delete restrict,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (user_id)
);
create index chat_messages_channel_idx on public.chat_messages (channel_id, id desc);

create table public.chat_channel_reads (
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  last_read_message_id bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create table public.chat_message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id bigint not null references public.chat_messages (id) on delete restrict,
  reporter_id uuid not null references public.profiles (user_id) on delete restrict,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  resolved_by uuid references public.profiles (user_id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);
create index chat_reports_open_idx on public.chat_message_reports (status, created_at);

create table public.chat_mutes (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.chat_channels (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  muted_until timestamptz not null,
  reason text not null check (char_length(reason) between 3 and 300),
  muted_by uuid not null references public.profiles (user_id),
  created_at timestamptz not null default now(),
  lifted_at timestamptz
);
create index chat_mutes_active_idx on public.chat_mutes (channel_id, user_id, muted_until) where lifted_at is null;

-- Every club gets a club-wide and a leadership channel.
create or replace function app.create_club_channels()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.chat_channels (scope, club_id, kind, name) values
    ('club', new.id, 'club_wide', 'General'),
    ('club', new.id, 'leadership', 'Leadership')
  on conflict do nothing;
  return new;
end;
$$;

create trigger clubs_create_channels after insert on public.clubs
for each row execute function app.create_club_channels();

insert into public.chat_channels (scope, club_id, kind, name)
select 'club', c.id, k.kind, k.name from public.clubs c
cross join (values ('club_wide', 'General'), ('leadership', 'Leadership')) as k(kind, name)
on conflict do nothing;

insert into public.chat_channels (scope, kind, name) values ('platform', 'heads_council', 'Heads Council')
on conflict do nothing;

-- ---------- access rules ----------

create or replace function app.is_any_active_head()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_active_account() and exists (
    select 1 from public.club_role_assignments r
    where r.user_id = auth.uid() and r.role = 'head' and r.status = 'active'
  );
$$;

create or replace function app.can_read_channel(p_channel_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.chat_channels%rowtype;
begin
  if not app.is_active_account() then return false; end if;
  select * into v from public.chat_channels where id = p_channel_id;
  if not found then return false; end if;
  if app.is_platform_admin() then return true; end if;  -- department oversight
  case v.kind
    when 'heads_council' then return app.is_any_active_head();
    when 'club_wide' then return app.is_active_member(v.club_id) or app.has_any_club_role(v.club_id);
    when 'leadership' then return app.has_any_club_role(v.club_id);
    when 'event' then
      -- Defined by the events module; event channels exist only after it is installed.
      return app.event_channel_access(v.event_id);
    else return false;
  end case;
end;
$$;

create or replace function app.can_post_channel(p_channel_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.chat_channels%rowtype;
begin
  select * into v from public.chat_channels where id = p_channel_id;
  if not found or v.is_archived or not app.can_read_channel(p_channel_id) then return false; end if;
  if exists (select 1 from public.chat_mutes m where m.channel_id = p_channel_id and m.user_id = auth.uid()
             and m.lifted_at is null and m.muted_until > now()) then
    return false;
  end if;
  -- Master Admins read every club channel for oversight but post only in the Heads Council.
  -- A CASE statement (not one OR expression) so the event branch is only planned when it is reached:
  -- app.event_channel_access is defined later by the events module.
  if app.is_platform_admin() and v.kind <> 'heads_council' then
    case v.kind
      when 'club_wide' then return app.is_active_member(v.club_id) or app.has_any_club_role(v.club_id);
      when 'leadership' then return app.has_any_club_role(v.club_id);
      when 'event' then return app.event_channel_access(v.event_id);
      else return false;
    end case;
  end if;
  return true;
end;
$$;

create or replace function app.can_moderate_channel(p_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_platform_admin() or exists (
    select 1 from public.chat_channels c
    where c.id = p_channel_id and c.club_id is not null and app.has_club_permission(c.club_id, 'chat.moderate')
  );
$$;

-- Realtime topics: "chat:<channel uuid>" and "user:<own user uuid>".
create or replace function app.can_read_realtime_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_topic ~ '^chat:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return app.can_read_channel(substr(p_topic, 6)::uuid);
  elsif p_topic ~ '^user:[0-9a-f-]{36}$' then
    return substr(p_topic, 6) = auth.uid()::text;
  end if;
  return false;
end;
$$;

-- ---------- RLS ----------

alter table public.chat_channels enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_channel_reads enable row level security;
alter table public.chat_message_reports enable row level security;
alter table public.chat_mutes enable row level security;

create policy chat_channels_select on public.chat_channels
for select to authenticated using (app.can_read_channel(id));

create policy chat_messages_select on public.chat_messages
for select to authenticated using (app.can_read_channel(channel_id));

create policy chat_reads_select on public.chat_channel_reads
for select to authenticated using (user_id = (select auth.uid()));

create policy chat_reports_select on public.chat_message_reports
for select to authenticated
using (
  reporter_id = (select auth.uid())
  or exists (select 1 from public.chat_messages m where m.id = message_id and app.can_moderate_channel(m.channel_id))
);

create policy chat_mutes_select on public.chat_mutes
for select to authenticated
using (user_id = (select auth.uid()) or app.can_moderate_channel(channel_id));

revoke insert, update, delete on public.chat_channels, public.chat_messages, public.chat_channel_reads,
  public.chat_message_reports, public.chat_mutes from anon, authenticated;

-- Private realtime channels: subscribers must pass the same access rule.
-- There is no INSERT policy, so browsers cannot broadcast fake messages.
create policy ccmgs_realtime_receive on realtime.messages
for select to authenticated
using (realtime.messages.extension = 'broadcast' and app.can_read_realtime_topic(realtime.topic()));

create or replace function app.broadcast_chat_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Payload carries only ids; clients fetch the message through the RLS-checked function.
  perform realtime.send(
    jsonb_build_object('message_id', new.id, 'op', tg_op),
    'message',
    'chat:' || new.channel_id::text,
    true
  );
  return new;
end;
$$;

create trigger chat_messages_broadcast after insert or update on public.chat_messages
for each row execute function app.broadcast_chat_message();

-- ---------- functions ----------

create or replace function public.send_message(p_channel_id uuid, p_body text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.require_active();
  v_id bigint;
begin
  perform app.check_rate_limit('chat_send', 20, interval '1 minute');
  if not app.can_post_channel(p_channel_id) then
    perform app.fail('FORBIDDEN', 'You cannot post in this channel');
  end if;
  insert into public.chat_messages (channel_id, sender_id, body)
  values (p_channel_id, v_uid, app.clean_text(p_body, 'Message', 1, 2000))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.edit_message(p_message_id bigint, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.chat_messages%rowtype;
begin
  perform app.require_active();
  select * into v from public.chat_messages where id = p_message_id for update;
  if not found or v.sender_id <> auth.uid() or v.deleted_at is not null then
    perform app.fail('FORBIDDEN', 'You can edit only your own messages');
  end if;
  if v.created_at < now() - interval '15 minutes' then
    perform app.fail('INVALID_STATE', 'Messages can be edited for 15 minutes');
  end if;
  if not app.can_post_channel(v.channel_id) then perform app.fail('FORBIDDEN'); end if;
  update public.chat_messages set body = app.clean_text(p_body, 'Message', 1, 2000), edited_at = now() where id = p_message_id;
end;
$$;

create or replace function public.delete_message(p_message_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.chat_messages%rowtype;
  v_club uuid;
begin
  perform app.require_active();
  select * into v from public.chat_messages where id = p_message_id for update;
  if not found or v.deleted_at is not null then perform app.fail('NOT_FOUND'); end if;
  if v.sender_id <> auth.uid() and not app.can_moderate_channel(v.channel_id) then
    perform app.fail('FORBIDDEN', 'You can delete only your own messages');
  end if;
  update public.chat_messages set deleted_at = now(), deleted_by = auth.uid() where id = p_message_id;
  if v.sender_id <> auth.uid() then
    select club_id into v_club from public.chat_channels where id = v.channel_id;
    perform app.write_audit('chat.message_deleted', 'chat_message', p_message_id::text, v_club, 'Moderator deleted a chat message');
  end if;
end;
$$;

create or replace function public.report_message(p_message_id bigint, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.chat_messages%rowtype;
begin
  perform app.require_active();
  perform app.check_rate_limit('chat_report', 10, interval '1 hour');
  select * into v from public.chat_messages where id = p_message_id;
  if not found or not app.can_read_channel(v.channel_id) then perform app.fail('NOT_FOUND'); end if;
  if v.sender_id = auth.uid() then perform app.fail('INVALID_STATE', 'You cannot report your own message'); end if;
  if p_reason not in ('spam', 'harassment', 'inappropriate', 'other') then perform app.fail('VALIDATION', 'Choose a reason'); end if;
  begin
    insert into public.chat_message_reports (message_id, reporter_id, reason, details)
    values (p_message_id, auth.uid(), p_reason, app.clean_text(p_details, 'Details', 0, 500));
  exception when unique_violation then
    perform app.fail('DUPLICATE', 'You already reported this message');
  end;
end;
$$;

create or replace function public.resolve_report(p_report_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.chat_message_reports%rowtype;
  v_msg public.chat_messages%rowtype;
begin
  perform app.require_active();
  select * into v_report from public.chat_message_reports where id = p_report_id for update;
  if not found or v_report.status <> 'open' then perform app.fail('NOT_FOUND', 'Open report not found'); end if;
  select * into v_msg from public.chat_messages where id = v_report.message_id;
  if not app.can_moderate_channel(v_msg.channel_id) then perform app.fail('FORBIDDEN'); end if;
  if p_action = 'delete' then
    update public.chat_messages set deleted_at = coalesce(deleted_at, now()), deleted_by = coalesce(deleted_by, auth.uid())
    where id = v_msg.id;
    update public.chat_message_reports set status = 'actioned', resolved_by = auth.uid(), resolved_at = now()
    where message_id = v_msg.id and status = 'open';
  elsif p_action = 'dismiss' then
    update public.chat_message_reports set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now() where id = p_report_id;
  else
    perform app.fail('VALIDATION', 'Unknown action');
  end if;
  perform app.write_audit('chat.report_' || case when p_action = 'delete' then 'actioned' else 'dismissed' end,
    'chat_message_report', p_report_id::text, (select club_id from public.chat_channels where id = v_msg.channel_id),
    'Chat report ' || p_action);
  perform app.notify(array[v_report.reporter_id], 'chat.report_resolved', 'Your chat report was reviewed', null,
    '/chat/' || v_msg.channel_id::text, 'chat_message_report', p_report_id::text);
end;
$$;

create or replace function public.mute_user(p_channel_id uuid, p_user_id uuid, p_minutes int, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club uuid;
begin
  perform app.require_active();
  if not app.can_moderate_channel(p_channel_id) then perform app.fail('FORBIDDEN'); end if;
  if p_user_id = auth.uid() then perform app.fail('INVALID_STATE', 'You cannot mute yourself'); end if;
  if p_minutes is null or p_minutes not between 5 and 10080 then perform app.fail('VALIDATION', 'Mute for 5 minutes to 7 days'); end if;
  select club_id into v_club from public.chat_channels where id = p_channel_id;
  if v_club is not null and exists (select 1 from public.club_role_assignments where club_id = v_club and user_id = p_user_id and role = 'head' and status = 'active') then
    perform app.fail('FORBIDDEN', 'The Club Head cannot be muted');
  end if;
  insert into public.chat_mutes (channel_id, user_id, muted_until, reason, muted_by)
  values (p_channel_id, p_user_id, now() + make_interval(mins => p_minutes), app.clean_text(p_reason, 'Reason', 3, 300), auth.uid());
  perform app.write_audit('chat.user_muted', 'chat_channel', p_channel_id::text, v_club, format('Muted a user for %s minutes', p_minutes));
end;
$$;

-- Message history with sender names, newest first (keyset pagination).
create or replace function public.list_channel_messages(p_channel_id uuid, p_before_id bigint default null, p_after_id bigint default null, p_limit int default 30)
returns table (id bigint, sender_id uuid, sender_name text, body text, created_at timestamptz, edited_at timestamptz, is_deleted boolean, is_mine boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.can_read_channel(p_channel_id) then perform app.fail('FORBIDDEN'); end if;
  return query
  select m.id, m.sender_id, p.full_name,
    case when m.deleted_at is null then m.body end,
    m.created_at, m.edited_at, m.deleted_at is not null, m.sender_id = auth.uid()
  from public.chat_messages m
  join public.profiles p on p.user_id = m.sender_id
  where m.channel_id = p_channel_id
    and (p_before_id is null or m.id < p_before_id)
    and (p_after_id is null or m.id > p_after_id)
  order by m.id desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

create or replace function public.list_my_channels()
returns table (id uuid, name text, kind text, club_id uuid, club_name text, is_archived boolean, last_message_id bigint, unread boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.kind, c.club_id, cl.name::text, c.is_archived,
    lm.last_id,
    coalesce(lm.last_id > coalesce(r.last_read_message_id, 0), false)
  from public.chat_channels c
  left join public.clubs cl on cl.id = c.club_id
  left join lateral (select max(m.id) as last_id from public.chat_messages m where m.channel_id = c.id) lm on true
  left join public.chat_channel_reads r on r.channel_id = c.id and r.user_id = auth.uid()
  where app.can_read_channel(c.id)
    and (c.kind <> 'club_wide' or not app.is_platform_admin() or app.is_active_member(c.club_id) or app.has_any_club_role(c.club_id))
    and (c.kind <> 'leadership' or not app.is_platform_admin() or app.has_any_club_role(c.club_id))
  order by lm.last_id desc nulls last, c.name;
$$;

create or replace function public.mark_channel_read(p_channel_id uuid, p_last_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.can_read_channel(p_channel_id) then perform app.fail('FORBIDDEN'); end if;
  insert into public.chat_channel_reads (channel_id, user_id, last_read_message_id)
  values (p_channel_id, auth.uid(), greatest(coalesce(p_last_id, 0), 0))
  on conflict (channel_id, user_id) do update
  set last_read_message_id = greatest(public.chat_channel_reads.last_read_message_id, excluded.last_read_message_id), updated_at = now();
end;
$$;

-- Open reports the viewer may handle (club moderators, or Master Admins for everything).
create or replace function public.list_open_reports()
returns table (report_id uuid, channel_id uuid, channel_name text, club_name text, message_id bigint, message_body text,
               sender_id uuid, sender_name text, reporter_name text, reason text, details text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, c.id, c.name, cl.name::text, m.id, m.body, m.sender_id, sp.full_name, rp.full_name, r.reason, r.details, r.created_at
  from public.chat_message_reports r
  join public.chat_messages m on m.id = r.message_id
  join public.chat_channels c on c.id = m.channel_id
  left join public.clubs cl on cl.id = c.club_id
  join public.profiles sp on sp.user_id = m.sender_id
  join public.profiles rp on rp.user_id = r.reporter_id
  where r.status = 'open' and app.can_moderate_channel(c.id)
  order by r.created_at
  limit 200;
$$;

grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.edit_message(bigint, text) to authenticated;
grant execute on function public.delete_message(bigint) to authenticated;
grant execute on function public.report_message(bigint, text, text) to authenticated;
grant execute on function public.resolve_report(uuid, text) to authenticated;
grant execute on function public.mute_user(uuid, uuid, int, text) to authenticated;
grant execute on function public.list_channel_messages(uuid, bigint, bigint, int) to authenticated;
grant execute on function public.list_my_channels() to authenticated;
grant execute on function public.mark_channel_read(uuid, bigint) to authenticated;
grant execute on function public.list_open_reports() to authenticated;
