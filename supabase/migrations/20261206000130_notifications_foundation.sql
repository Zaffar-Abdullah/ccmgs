-- Notification foundation: types, in-app notifications, preferences, email outbox.
-- Owner: Shamme (foundation). Zaffar owns the notification center UI and email delivery.

create table public.notification_types (
  code text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  module text not null,
  description text not null,
  is_critical boolean not null default false,
  email_default boolean not null default false
);

insert into public.notification_types (code, module, description, is_critical, email_default) values
  ('account.approved', 'governance', 'Your account was approved', true, true),
  ('account.rejected', 'governance', 'Your account request was rejected', true, true),
  ('account.status_changed', 'governance', 'Your account status changed', true, true),
  ('club.head_appointed', 'governance', 'You were appointed Club Head', true, true),
  ('club.head_ended', 'governance', 'Your Club Head role ended', false, true),
  ('club.status_changed', 'governance', 'A club you lead changed status', false, false);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  type text not null references public.notification_types (code),
  title text not null check (char_length(title) between 1 and 150),
  body text check (body is null or char_length(body) <= 1000),
  link_path text check (link_path is null or link_path ~ '^/[^/]'),
  entity_type text,
  entity_id text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.notification_preferences (
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  notification_type text not null references public.notification_types (code),
  email_enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, notification_type)
);

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (user_id) on delete restrict,
  to_email extensions.citext not null,
  template text not null,
  subject text not null check (char_length(subject) <= 200),
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed', 'dead', 'suppressed')),
  attempts smallint not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  provider_message_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status in ('pending', 'failed');

alter table public.notification_types enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.email_outbox enable row level security;

create policy notification_types_select on public.notification_types
for select to authenticated using (true);

create policy notifications_select_own on public.notifications
for select to authenticated using (user_id = (select auth.uid()));

create policy notification_preferences_select_own on public.notification_preferences
for select to authenticated using (user_id = (select auth.uid()));

create policy email_outbox_select_admin on public.email_outbox
for select to authenticated using (app.is_platform_admin());

revoke insert, update, delete on public.notification_types, public.notifications,
  public.notification_preferences, public.email_outbox from anon, authenticated;

-- Creates in-app notifications and, where allowed, queues an email.
-- Called inside business functions so it commits with the change.
-- Email text never contains sensitive details: it only points back to the app.
create or replace function app.notify(
  p_user_ids uuid[],
  p_type text,
  p_title text,
  p_body text default null,
  p_link text default null,
  p_entity_type text default null,
  p_entity_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type public.notification_types%rowtype;
  v_email_on boolean;
  v_uid uuid;
  v_to text;
  v_pref boolean;
begin
  select * into v_type from public.notification_types where code = p_type;
  if not found then
    raise exception 'Unknown notification type %', p_type;
  end if;
  select app_email_enabled into v_email_on from public.platform_settings where id = 1;

  foreach v_uid in array coalesce(p_user_ids, '{}'::uuid[]) loop
    if v_uid is null then
      continue;
    end if;
    insert into public.notifications (user_id, type, title, body, link_path, entity_type, entity_id)
    values (v_uid, p_type, p_title, p_body, p_link, p_entity_type, p_entity_id);

    if v_email_on and v_type.email_default then
      select np.email_enabled into v_pref
      from public.notification_preferences np
      where np.user_id = v_uid and np.notification_type = p_type;
      if v_type.is_critical or coalesce(v_pref, true) then
        select email into v_to from public.profiles where user_id = v_uid;
        if v_to is not null then
          insert into public.email_outbox (user_id, to_email, template, subject, payload, idempotency_key)
          values (
            v_uid, v_to, 'notification', left(p_title, 200),
            jsonb_build_object('title', p_title, 'link', p_link),
            p_type || ':' || coalesce(p_entity_id, '-') || ':' || v_uid::text || ':' || extract(epoch from clock_timestamp())::bigint::text
          )
          on conflict (idempotency_key) do nothing;
        end if;
      end if;
    end if;
  end loop;
end;
$$;

revoke execute on function app.notify(uuid[], text, text, text, text, text, text) from anon, authenticated, public;
