-- Club meetings with attendance, and tasks with assignment and status history. Owner: Abdulla.

create table public.club_meetings (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete restrict,
  title text not null check (char_length(title) between 3 and 150),
  agenda text check (agenda is null or char_length(agenda) <= 5000),
  location text check (location is null or char_length(location) <= 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  minutes text check (minutes is null or char_length(minutes) <= 10000),
  created_by uuid not null references public.profiles (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index club_meetings_club_idx on public.club_meetings (club_id, starts_at desc);
create trigger club_meetings_updated_at before update on public.club_meetings for each row execute function app.set_updated_at();

create table public.meeting_attendance (
  meeting_id uuid not null references public.club_meetings (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  status text not null check (status in ('present', 'absent', 'excused')),
  recorded_by uuid not null references public.profiles (user_id),
  recorded_at timestamptz not null default now(),
  primary key (meeting_id, user_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete restrict,
  title text not null check (char_length(title) between 3 and 150),
  description text check (description is null or char_length(description) <= 5000),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),
  due_at timestamptz,
  completed_at timestamptz,
  created_by uuid not null references public.profiles (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'done') = (completed_at is not null))
);
create index tasks_club_idx on public.tasks (club_id, status, due_at);
create trigger tasks_updated_at before update on public.tasks for each row execute function app.set_updated_at();

create table public.task_assignments (
  task_id uuid not null references public.tasks (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  assigned_by uuid not null references public.profiles (user_id),
  assigned_at timestamptz not null default now(),
  primary key (task_id, user_id)
);
create index task_assignments_user_idx on public.task_assignments (user_id);

create table public.task_status_history (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks (id) on delete restrict,
  from_status text,
  to_status text not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index task_status_history_task_idx on public.task_status_history (task_id, changed_at);

create or replace function app.record_task_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.task_status_history (task_id, from_status, to_status, changed_by)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid());
  end if;
  return new;
end;
$$;

create trigger tasks_status_history after insert or update of status on public.tasks
for each row execute function app.record_task_status();

create or replace function app.can_view_club_work(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_platform_admin() or app.is_active_member(p_club_id) or app.has_any_club_role(p_club_id);
$$;

alter table public.club_meetings enable row level security;
alter table public.meeting_attendance enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignments enable row level security;
alter table public.task_status_history enable row level security;

create policy meetings_select on public.club_meetings for select to authenticated using (app.can_view_club_work(club_id));
create policy meeting_attendance_select on public.meeting_attendance for select to authenticated
using (user_id = (select auth.uid()) or exists (select 1 from public.club_meetings m where m.id = meeting_id and
  (app.is_platform_admin() or app.has_club_permission(m.club_id, 'meetings.manage'))));
create policy tasks_select on public.tasks for select to authenticated using (app.can_view_club_work(club_id));
create policy task_assignments_select on public.task_assignments for select to authenticated
using (exists (select 1 from public.tasks t where t.id = task_id and app.can_view_club_work(t.club_id)));
create policy task_history_select on public.task_status_history for select to authenticated
using (exists (select 1 from public.tasks t where t.id = task_id and app.can_view_club_work(t.club_id)));

revoke insert, update, delete on public.club_meetings, public.meeting_attendance, public.tasks,
  public.task_assignments, public.task_status_history from anon, authenticated;

-- ---------- meetings ----------

create or replace function public.save_meeting(
  p_id uuid, p_club_id uuid, p_title text, p_agenda text, p_location text, p_starts_at timestamptz, p_ends_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club uuid := p_club_id;
  v_id uuid;
  v_members uuid[];
begin
  if p_id is not null then
    select club_id into v_club from public.club_meetings where id = p_id and status = 'scheduled';
    if not found then perform app.fail('INVALID_STATE', 'Only scheduled meetings can be edited'); end if;
  end if;
  perform app.require_club_permission(v_club, 'meetings.manage');
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    perform app.fail('VALIDATION', 'The meeting must end after it starts');
  end if;
  if p_id is null then
    insert into public.club_meetings (club_id, title, agenda, location, starts_at, ends_at, created_by)
    values (v_club, app.clean_text(p_title, 'Title', 3, 150), app.clean_text(p_agenda, 'Agenda', 0, 5000),
            app.clean_text(p_location, 'Location', 0, 200), p_starts_at, p_ends_at, auth.uid())
    returning id into v_id;
    select array_agg(user_id) into v_members from public.club_memberships where club_id = v_club and status = 'active';
    perform app.notify(v_members, 'meeting.scheduled', 'New club meeting: ' || left(p_title, 120), null,
      '/clubs/' || v_club::text || '/meetings', 'club_meeting', v_id::text);
  else
    update public.club_meetings set title = app.clean_text(p_title, 'Title', 3, 150), agenda = app.clean_text(p_agenda, 'Agenda', 0, 5000),
      location = app.clean_text(p_location, 'Location', 0, 200), starts_at = p_starts_at, ends_at = p_ends_at
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.set_meeting_status(p_id uuid, p_status text, p_minutes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.club_meetings%rowtype;
begin
  select * into v from public.club_meetings where id = p_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  perform app.require_club_permission(v.club_id, 'meetings.manage');
  if v.status <> 'scheduled' or p_status not in ('completed', 'cancelled') then
    perform app.fail('INVALID_STATE', 'Only scheduled meetings can be completed or cancelled');
  end if;
  update public.club_meetings set status = p_status, minutes = app.clean_text(p_minutes, 'Minutes', 0, 10000) where id = p_id;
  perform app.write_audit('meeting.' || p_status, 'club_meeting', p_id::text, v.club_id, 'Meeting ' || p_status || ': ' || left(v.title, 100));
end;
$$;

create or replace function public.record_meeting_attendance(p_meeting_id uuid, p_user_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.club_meetings%rowtype;
begin
  select * into v from public.club_meetings where id = p_meeting_id;
  if not found then perform app.fail('NOT_FOUND'); end if;
  perform app.require_club_permission(v.club_id, 'meetings.manage');
  if v.status = 'cancelled' then perform app.fail('INVALID_STATE', 'The meeting was cancelled'); end if;
  if p_status not in ('present', 'absent', 'excused') then perform app.fail('VALIDATION', 'Unknown attendance status'); end if;
  if not (app.user_is_active_member(v.club_id, p_user_id)
          or exists (select 1 from public.club_role_assignments where club_id = v.club_id and user_id = p_user_id and status = 'active')) then
    perform app.fail('INVALID_STATE', 'Only members of this club can be recorded');
  end if;
  insert into public.meeting_attendance (meeting_id, user_id, status, recorded_by)
  values (p_meeting_id, p_user_id, p_status, auth.uid())
  on conflict (meeting_id, user_id) do update set status = excluded.status, recorded_by = excluded.recorded_by, recorded_at = now();
end;
$$;

-- People who can be recorded for a meeting or assigned a task, with names.
create or replace function public.list_club_people(p_club_id uuid)
returns table (user_id uuid, full_name text, role text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (app.is_platform_admin() or app.has_club_permission(p_club_id, 'meetings.manage') or app.has_club_permission(p_club_id, 'tasks.manage')) then
    perform app.fail('FORBIDDEN');
  end if;
  return query
  select p.user_id, p.full_name,
    coalesce((select r.role from public.club_role_assignments r where r.club_id = p_club_id and r.user_id = p.user_id and r.status = 'active' order by r.role limit 1), 'member')
  from public.profiles p
  where p.account_status = 'active' and (
    exists (select 1 from public.club_memberships m where m.club_id = p_club_id and m.user_id = p.user_id and m.status = 'active')
    or exists (select 1 from public.club_role_assignments r where r.club_id = p_club_id and r.user_id = p.user_id and r.status = 'active'))
  order by p.full_name;
end;
$$;

create or replace function public.get_meeting_attendance(p_meeting_id uuid)
returns table (user_id uuid, full_name text, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_club uuid;
begin
  select club_id into v_club from public.club_meetings where id = p_meeting_id;
  if v_club is null or not (app.is_platform_admin() or app.has_club_permission(v_club, 'meetings.manage')) then
    perform app.fail('FORBIDDEN');
  end if;
  return query
  select a.user_id, p.full_name, a.status from public.meeting_attendance a join public.profiles p on p.user_id = a.user_id
  where a.meeting_id = p_meeting_id order by p.full_name;
end;
$$;

-- ---------- tasks ----------

create or replace function public.save_task(
  p_id uuid, p_club_id uuid, p_title text, p_description text, p_priority text, p_due_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club uuid := p_club_id;
  v_id uuid;
begin
  if p_id is not null then
    select club_id into v_club from public.tasks where id = p_id;
    if not found then perform app.fail('NOT_FOUND'); end if;
  end if;
  perform app.require_club_permission(v_club, 'tasks.manage');
  if p_priority not in ('low', 'medium', 'high', 'urgent') then perform app.fail('VALIDATION', 'Unknown priority'); end if;
  if p_id is null then
    insert into public.tasks (club_id, title, description, priority, due_at, created_by)
    values (v_club, app.clean_text(p_title, 'Title', 3, 150), app.clean_text(p_description, 'Description', 0, 5000), p_priority, p_due_at, auth.uid())
    returning id into v_id;
  else
    update public.tasks set title = app.clean_text(p_title, 'Title', 3, 150), description = app.clean_text(p_description, 'Description', 0, 5000),
      priority = p_priority, due_at = p_due_at where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.assign_task(p_task_id uuid, p_user_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tasks%rowtype;
  v_new uuid[];
begin
  select * into v from public.tasks where id = p_task_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  perform app.require_club_permission(v.club_id, 'tasks.manage');
  if exists (select 1 from unnest(coalesce(p_user_ids, '{}')) u
             where not (app.user_is_active_member(v.club_id, u)
                        or exists (select 1 from public.club_role_assignments r where r.club_id = v.club_id and r.user_id = u and r.status = 'active'))) then
    perform app.fail('INVALID_STATE', 'Tasks can be assigned only to members of this club');
  end if;
  select array_agg(u) into v_new from unnest(coalesce(p_user_ids, '{}')) u
  where not exists (select 1 from public.task_assignments a where a.task_id = p_task_id and a.user_id = u);
  delete from public.task_assignments where task_id = p_task_id and not (user_id = any (coalesce(p_user_ids, '{}')));
  insert into public.task_assignments (task_id, user_id, assigned_by)
  select p_task_id, u, auth.uid() from unnest(coalesce(p_user_ids, '{}')) u on conflict do nothing;
  perform app.notify(v_new, 'task.assigned', 'New task: ' || left(v.title, 120), null,
    '/clubs/' || v.club_id::text || '/tasks', 'task', p_task_id::text);
end;
$$;

create or replace function public.set_task_status(p_task_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tasks%rowtype;
begin
  perform app.require_active();
  select * into v from public.tasks where id = p_task_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if not (app.has_club_permission(v.club_id, 'tasks.manage')
          or exists (select 1 from public.task_assignments a where a.task_id = p_task_id and a.user_id = auth.uid())) then
    perform app.fail('FORBIDDEN', 'Only the assignee or a task manager can change the status');
  end if;
  if p_status not in ('todo', 'in_progress', 'blocked', 'done', 'cancelled') then perform app.fail('VALIDATION', 'Unknown status'); end if;
  if p_status = 'cancelled' and not app.has_club_permission(v.club_id, 'tasks.manage') then
    perform app.fail('FORBIDDEN', 'Only a task manager can cancel a task');
  end if;
  update public.tasks set status = p_status, completed_at = case when p_status = 'done' then now() end where id = p_task_id;
end;
$$;

create or replace function public.list_club_tasks(p_club_id uuid)
returns table (id uuid, title text, description text, priority text, status text, due_at timestamptz, completed_at timestamptz,
               assignees jsonb, mine boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.can_view_club_work(p_club_id) then perform app.fail('FORBIDDEN'); end if;
  return query
  select t.id, t.title, t.description, t.priority, t.status, t.due_at, t.completed_at,
    coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'full_name', p.full_name) order by p.full_name)
              from public.task_assignments a join public.profiles p on p.user_id = a.user_id where a.task_id = t.id), '[]'::jsonb),
    exists (select 1 from public.task_assignments a where a.task_id = t.id and a.user_id = auth.uid())
  from public.tasks t
  where t.club_id = p_club_id
  order by case t.status when 'done' then 2 when 'cancelled' then 3 else 1 end, t.due_at nulls last, t.created_at desc
  limit 300;
end;
$$;

grant execute on function public.save_meeting(uuid, uuid, text, text, text, timestamptz, timestamptz) to authenticated;
grant execute on function public.set_meeting_status(uuid, text, text) to authenticated;
grant execute on function public.record_meeting_attendance(uuid, uuid, text) to authenticated;
grant execute on function public.list_club_people(uuid) to authenticated;
grant execute on function public.get_meeting_attendance(uuid) to authenticated;
grant execute on function public.save_task(uuid, uuid, text, text, text, timestamptz) to authenticated;
grant execute on function public.assign_task(uuid, uuid[]) to authenticated;
grant execute on function public.set_task_status(uuid, text) to authenticated;
grant execute on function public.list_club_tasks(uuid) to authenticated;
