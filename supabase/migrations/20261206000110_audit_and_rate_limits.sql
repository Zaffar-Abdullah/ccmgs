-- Audit log (append-only) and rate limiting. Owner: Shamme.

create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  action text not null check (action ~ '^[a-z_]+(\.[a-z_]+)+$'),
  entity_type text not null,
  entity_id text,
  club_id uuid,
  summary text not null check (char_length(summary) <= 500),
  before_data jsonb,
  after_data jsonb
);

create index audit_logs_occurred_idx on public.audit_logs (occurred_at desc, id desc);
create index audit_logs_club_idx on public.audit_logs (club_id, occurred_at desc) where club_id is not null;
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id) where actor_id is not null;

alter table public.audit_logs enable row level security;

-- Audit rows can never be changed or removed through any API role.
revoke insert, update, delete, truncate on public.audit_logs from anon, authenticated;

create or replace function app.block_audit_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'AUDIT_IMMUTABLE' using errcode = 'P0001';
end;
$$;

create trigger audit_logs_immutable
before update or delete on public.audit_logs
for each row execute function app.block_audit_change();

create trigger audit_logs_no_truncate
before truncate on public.audit_logs
for each statement execute function app.block_audit_change();

-- The only way to write an audit row. Called inside other functions, so the
-- audit entry commits or rolls back together with the change it describes.
create or replace function app.write_audit(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_club_id uuid,
  p_summary text,
  p_before jsonb default null,
  p_after jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, club_id, summary, before_data, after_data)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, p_club_id, left(p_summary, 500), p_before, p_after);
end;
$$;

revoke execute on function app.write_audit(text, text, text, uuid, text, jsonb, jsonb) from anon, authenticated, public;

-- Sliding-window rate limit per user and action.
create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  action text not null,
  created_at timestamptz not null default now()
);

create index rate_limit_events_lookup_idx on public.rate_limit_events (user_id, action, created_at desc);
alter table public.rate_limit_events enable row level security;
revoke all on public.rate_limit_events from anon, authenticated;

create or replace function app.check_rate_limit(p_action text, p_max int, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then
    perform app.fail('UNAUTHENTICATED');
  end if;
  select count(*) into v_count
  from public.rate_limit_events
  where user_id = v_uid and action = p_action and created_at > now() - p_window;
  if v_count >= p_max then
    perform app.fail('RATE_LIMITED', 'Too many requests. Please wait and try again.');
  end if;
  insert into public.rate_limit_events (user_id, action) values (v_uid, p_action);
end;
$$;

revoke execute on function app.check_rate_limit(text, int, interval) from anon, authenticated, public;
