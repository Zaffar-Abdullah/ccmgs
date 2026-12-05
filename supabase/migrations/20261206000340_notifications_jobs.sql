-- Notification center functions, email outbox processing, scheduled jobs. Owner: Zaffar.

create table public.job_runs (
  id bigint generated always as identity primary key,
  job_name text not null check (job_name ~ '^[a-z_-]{3,40}$'),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('ok', 'failed')),
  processed_count int not null default 0,
  error text check (error is null or char_length(error) <= 500)
);
create index job_runs_name_idx on public.job_runs (job_name, started_at desc);
alter table public.job_runs enable row level security;
create policy job_runs_select_admin on public.job_runs for select to authenticated using (app.is_platform_admin());
revoke insert, update, delete on public.job_runs from anon, authenticated;

-- ---------- notification center ----------

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  perform app.require_active();
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.set_notification_preference(p_type text, p_email_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.notification_types%rowtype;
begin
  perform app.require_active();
  select * into t from public.notification_types where code = p_type;
  if not found or not t.email_default then perform app.fail('VALIDATION', 'This notification has no email option'); end if;
  if t.is_critical then perform app.fail('INVALID_STATE', 'Critical account emails cannot be turned off'); end if;
  insert into public.notification_preferences (user_id, notification_type, email_enabled)
  values (auth.uid(), p_type, coalesce(p_email_enabled, true))
  on conflict (user_id, notification_type) do update set email_enabled = excluded.email_enabled, updated_at = now();
end;
$$;

grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
grant execute on function public.set_notification_preference(text, boolean) to authenticated;

-- ---------- email outbox (service role / scheduler only) ----------

-- Claims a batch of due emails, respecting the daily cap. Rows stuck in
-- 'sending' for more than 10 minutes are retried.
create or replace function public.claim_email_batch(p_limit int default 20)
returns table (id uuid, to_email text, subject text, template text, payload jsonb, attempts smallint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap int;
  v_sent_today int;
  v_take int;
begin
  select email_daily_cap into v_cap from public.platform_settings where id = 1;
  select count(*) into v_sent_today from public.email_outbox
  where status = 'sent' and sent_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  v_take := least(greatest(coalesce(p_limit, 20), 0), 50, greatest(v_cap - v_sent_today, 0));
  if v_take = 0 then return; end if;
  return query
  with due as (
    select o.id from public.email_outbox o
    where (o.status in ('pending', 'failed') and o.next_attempt_at <= now())
       or (o.status = 'sending' and o.locked_at < now() - interval '10 minutes')
    order by o.created_at
    limit v_take
    for update skip locked
  )
  update public.email_outbox o set status = 'sending', locked_at = now(), attempts = o.attempts + 1
  from due where o.id = due.id
  returning o.id, o.to_email::text, o.subject, o.template, o.payload, o.attempts;
end;
$$;

create or replace function public.complete_email(p_id uuid, p_ok boolean, p_provider_id text, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.email_outbox set
    status = case when p_ok then 'sent' when attempts >= 5 then 'dead' else 'failed' end,
    sent_at = case when p_ok then now() end,
    provider_message_id = case when p_ok then left(p_provider_id, 200) end,
    last_error = case when p_ok then null else left(p_error, 500) end,
    locked_at = null,
    next_attempt_at = case when p_ok then next_attempt_at
      else now() + (array[interval '1 minute', interval '5 minutes', interval '30 minutes', interval '2 hours', interval '6 hours'])[least(attempts, 5)] end
  where id = p_id and status = 'sending';
end;
$$;

create or replace function public.record_job_run(p_job text, p_ok boolean, p_processed int, p_error text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.job_runs (job_name, finished_at, status, processed_count, error)
  values (p_job, now(), case when p_ok then 'ok' else 'failed' end, coalesce(p_processed, 0), left(p_error, 500));
$$;

revoke execute on function public.claim_email_batch(int) from anon, authenticated;
revoke execute on function public.complete_email(uuid, boolean, text, text) from anon, authenticated;
revoke execute on function public.record_job_run(text, boolean, int, text) from anon, authenticated;
grant execute on function public.claim_email_batch(int) to service_role;
grant execute on function public.complete_email(uuid, boolean, text, text) to service_role;
grant execute on function public.record_job_run(text, boolean, int, text) to service_role;

-- ---------- scheduled jobs (run by pg_cron, see docs/deployment.md) ----------

create or replace function app.enqueue_event_reminders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_users uuid[];
  v_total int := 0;
begin
  for e in
    select id, title from public.events
    where status = 'published' and starts_at between now() + interval '23 hours' and now() + interval '25 hours'
  loop
    select array_agg(r.user_id) into v_users from public.event_registrations r
    where r.event_id = e.id and r.status = 'confirmed'
      and not exists (select 1 from public.notifications n where n.user_id = r.user_id and n.type = 'event.reminder' and n.entity_id = e.id::text);
    perform app.notify(v_users, 'event.reminder', 'Tomorrow: ' || left(e.title, 120), 'Open your ticket to show the QR code at check-in.',
      '/events/' || e.id::text, 'event', e.id::text);
    v_total := v_total + coalesce(cardinality(v_users), 0);
  end loop;
  insert into public.job_runs (job_name, finished_at, status, processed_count) values ('event-reminders', now(), 'ok', v_total);
  return v_total;
end;
$$;

create or replace function app.run_daily_cleanup()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total int := 0;
  v_n int;
begin
  delete from public.rate_limit_events where created_at < now() - interval '2 days';
  get diagnostics v_n = row_count; v_total := v_total + v_n;
  delete from public.notifications where read_at is not null and read_at < now() - interval '180 days';
  get diagnostics v_n = row_count; v_total := v_total + v_n;
  delete from public.email_outbox where status = 'sent' and sent_at < now() - interval '90 days';
  get diagnostics v_n = row_count; v_total := v_total + v_n;
  update public.chat_messages set body = '[removed]' where deleted_at < now() - interval '30 days' and body <> '[removed]';
  get diagnostics v_n = row_count; v_total := v_total + v_n;
  v_total := v_total + app.expire_memberships();
  insert into public.job_runs (job_name, finished_at, status, processed_count) values ('daily-cleanup', now(), 'ok', v_total);
  return v_total;
end;
$$;

revoke execute on function app.enqueue_event_reminders() from anon, authenticated, public;
revoke execute on function app.run_daily_cleanup() from anon, authenticated, public;
