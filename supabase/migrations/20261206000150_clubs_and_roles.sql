-- Clubs, permission catalog, club-scoped role assignments, governance functions.
-- Owner: Shamme. Abdulla's Moderator workflow builds on these tables.

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  slug extensions.citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  name extensions.citext not null unique check (char_length(name) between 3 and 120),
  status text not null default 'draft' check (status in ('draft', 'active', 'suspended', 'archived')),
  status_reason text check (status_reason is null or char_length(status_reason) <= 500),
  created_by uuid not null references public.profiles (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index clubs_status_idx on public.clubs (status, name);
create trigger clubs_updated_at before update on public.clubs for each row execute function app.set_updated_at();

create table public.permissions (
  code text primary key check (code ~ '^[a-z_]+(\.[a-z_]+)+$'),
  module text not null,
  description text not null,
  delegable boolean not null
);

insert into public.permissions (code, module, description, delegable) values
  ('club.profile.edit', 'clubs', 'Edit club profile, settings and application questions', false),
  ('members.view', 'clubs', 'See the full member directory and membership history', true),
  ('members.manage', 'clubs', 'Suspend, restore, renew or remove members', false),
  ('applications.review', 'clubs', 'Approve or reject membership applications', true),
  ('moderators.manage', 'clubs', 'Appoint or revoke Moderators and grant permissions', false),
  ('notices.manage', 'clubs', 'Create, publish, pin and archive club notices', true),
  ('chat.moderate', 'clubs', 'Delete messages, mute users and handle reports', true),
  ('meetings.manage', 'clubs', 'Create meetings and record attendance', true),
  ('tasks.manage', 'clubs', 'Create and assign tasks', true),
  ('events.manage', 'events', 'Create, publish, cancel and complete events', true),
  ('events.checkin', 'events', 'Check in attendees by QR or manually', true),
  ('certificates.manage', 'events', 'Issue, revoke and reissue certificates', false),
  ('reports.view', 'events', 'View club reports and export CSV', true);

create table public.club_role_assignments (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  role text not null check (role in ('head', 'moderator')),
  status text not null default 'active' check (status in ('active', 'suspended', 'ended')),
  assigned_by uuid not null references public.profiles (user_id),
  assigned_at timestamptz not null default now(),
  ended_by uuid references public.profiles (user_id),
  ended_at timestamptz,
  end_reason text check (end_reason is null or char_length(end_reason) <= 500),
  check ((status = 'ended') = (ended_at is not null))
);
create unique index club_one_head_key on public.club_role_assignments (club_id) where role = 'head' and status <> 'ended';
create unique index club_role_unique_key on public.club_role_assignments (club_id, user_id, role) where status <> 'ended';
create index club_roles_user_idx on public.club_role_assignments (user_id, club_id) where status = 'active';
create index club_roles_club_idx on public.club_role_assignments (club_id, role, status);

create table public.club_role_permissions (
  assignment_id uuid not null references public.club_role_assignments (id) on delete cascade,
  permission_code text not null references public.permissions (code),
  granted_by uuid not null references public.profiles (user_id),
  granted_at timestamptz not null default now(),
  primary key (assignment_id, permission_code)
);
create index club_role_permissions_code_idx on public.club_role_permissions (permission_code);

-- Moderators may only receive delegable permission codes.
create or replace function app.check_delegable_permission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select role from public.club_role_assignments where id = new.assignment_id) = 'moderator'
     and not (select delegable from public.permissions where code = new.permission_code) then
    raise exception 'NON_DELEGABLE' using errcode = 'P0001', detail = new.permission_code || ' cannot be given to a Moderator';
  end if;
  return new;
end;
$$;

create trigger club_role_permissions_delegable
before insert or update on public.club_role_permissions
for each row execute function app.check_delegable_permission();

-- ---------- authorization helpers (single source of truth) ----------

create or replace function app.is_club_head(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_active_account() and exists (
    select 1 from public.club_role_assignments r
    join public.clubs c on c.id = r.club_id
    where r.club_id = p_club_id and r.user_id = auth.uid()
      and r.role = 'head' and r.status = 'active' and c.status in ('active', 'draft')
  );
$$;

create or replace function app.has_club_permission(p_club_id uuid, p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_active_account() and exists (
    select 1
    from public.club_role_assignments r
    join public.clubs c on c.id = r.club_id
    left join public.club_role_permissions rp on rp.assignment_id = r.id and rp.permission_code = p_code
    where r.club_id = p_club_id and r.user_id = auth.uid() and r.status = 'active'
      and c.status in ('active', 'draft')
      and (r.role = 'head' or rp.permission_code is not null)
  );
$$;

create or replace function app.has_any_club_role(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_active_account() and exists (
    select 1 from public.club_role_assignments r
    where r.club_id = p_club_id and r.user_id = auth.uid() and r.status = 'active'
  );
$$;

create or replace function app.require_club_permission(p_club_id uuid, p_code text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_active();
  if not app.has_club_permission(p_club_id, p_code) then
    perform app.fail('FORBIDDEN', 'You do not have permission for this club action');
  end if;
  return auth.uid();
end;
$$;

-- ---------- RLS ----------

alter table public.clubs enable row level security;
alter table public.permissions enable row level security;
alter table public.club_role_assignments enable row level security;
alter table public.club_role_permissions enable row level security;

create policy clubs_select on public.clubs
for select to authenticated
using (
  app.is_platform_admin()
  or (app.is_active_account() and status = 'active')
  or app.has_any_club_role(id)
);

create policy permissions_select on public.permissions
for select to authenticated using (app.is_active_account());

create policy club_roles_select on public.club_role_assignments
for select to authenticated
using (
  user_id = (select auth.uid())
  or app.is_platform_admin()
  or app.is_club_head(club_id)
);

create policy club_role_permissions_select on public.club_role_permissions
for select to authenticated
using (
  exists (
    select 1 from public.club_role_assignments r
    where r.id = assignment_id
      and (r.user_id = (select auth.uid()) or app.is_platform_admin() or app.is_club_head(r.club_id))
  )
);

revoke insert, update, delete on public.clubs, public.permissions,
  public.club_role_assignments, public.club_role_permissions from anon, authenticated;

-- ---------- governance functions (Master Admin) ----------

create or replace function public.admin_create_club(p_name text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := app.clean_text(p_name, 'Club name', 3, 120);
  v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  perform app.require_admin();
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) not between 3 and 60 then
    perform app.fail('VALIDATION', 'Slug must be 3-60 lowercase letters, digits and single dashes');
  end if;
  begin
    insert into public.clubs (name, slug, created_by) values (v_name, v_slug, auth.uid()) returning id into v_id;
  exception when unique_violation then
    perform app.fail('DUPLICATE', 'A club with this name or slug already exists');
  end;
  perform app.write_audit('club.created', 'club', v_id::text, v_id, format('Created club %s (draft)', v_name));
  return v_id;
end;
$$;

create or replace function public.admin_rename_club(p_club_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
  v_name text := app.clean_text(p_name, 'Club name', 3, 120);
begin
  perform app.require_admin();
  select name into v_old from public.clubs where id = p_club_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  begin
    update public.clubs set name = v_name where id = p_club_id;
  exception when unique_violation then
    perform app.fail('DUPLICATE', 'A club with this name already exists');
  end;
  perform app.write_audit('club.renamed', 'club', p_club_id::text, p_club_id, format('Renamed %s to %s', v_old, v_name));
end;
$$;

-- Allowed lifecycle: draft->active, active<->suspended, draft/active/suspended->archived.
create or replace function public.admin_set_club_status(p_club_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club public.clubs%rowtype;
  v_reason text := app.clean_text(p_reason, 'Reason', 0, 500);
  v_heads uuid[];
begin
  perform app.require_admin();
  select * into v_club from public.clubs where id = p_club_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if not (
    (v_club.status = 'draft' and p_status in ('active', 'archived')) or
    (v_club.status = 'active' and p_status in ('suspended', 'archived')) or
    (v_club.status = 'suspended' and p_status in ('active', 'archived'))
  ) then
    perform app.fail('INVALID_STATE', format('Cannot change a %s club to %s', v_club.status, coalesce(p_status, '?')));
  end if;
  if p_status in ('suspended', 'archived') and v_reason is null then
    perform app.fail('VALIDATION', 'A reason is required');
  end if;
  update public.clubs set status = p_status, status_reason = v_reason where id = p_club_id;
  perform app.write_audit('club.status_changed', 'club', p_club_id::text, p_club_id,
    format('%s: %s -> %s', v_club.name, v_club.status, p_status),
    jsonb_build_object('status', v_club.status), jsonb_build_object('status', p_status, 'reason', v_reason));
  select array_agg(user_id) into v_heads from public.club_role_assignments
  where club_id = p_club_id and role = 'head' and status <> 'ended';
  perform app.notify(v_heads, 'club.status_changed', format('%s is now %s', v_club.name, p_status),
    v_reason, '/clubs/' || p_club_id::text, 'club', p_club_id::text);
end;
$$;

-- Appoints a Club Head. If the club already has one, this is a replacement:
-- the old assignment ends in the same transaction.
create or replace function public.admin_appoint_club_head(p_club_id uuid, p_user_id uuid, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club public.clubs%rowtype;
  v_old public.club_role_assignments%rowtype;
  v_new_id uuid;
  v_name text;
  v_reason text := app.clean_text(p_reason, 'Reason', 0, 500);
begin
  perform app.require_admin();
  select * into v_club from public.clubs where id = p_club_id for update;
  if not found then perform app.fail('NOT_FOUND', 'Club not found'); end if;
  if v_club.status = 'archived' then perform app.fail('INVALID_STATE', 'Archived clubs cannot get a Head'); end if;
  select full_name into v_name from public.profiles where user_id = p_user_id and account_status = 'active';
  if not found then perform app.fail('INVALID_STATE', 'The new Head must have an active account'); end if;

  select * into v_old from public.club_role_assignments
  where club_id = p_club_id and role = 'head' and status <> 'ended' for update;
  if found then
    if v_old.user_id = p_user_id then perform app.fail('DUPLICATE', 'This person is already the Head'); end if;
    update public.club_role_assignments
    set status = 'ended', ended_at = now(), ended_by = auth.uid(), end_reason = coalesce(v_reason, 'Replaced')
    where id = v_old.id;
    perform app.notify(array[v_old.user_id], 'club.head_ended', format('Your Head role in %s ended', v_club.name),
      null, '/my/clubs', 'club', p_club_id::text);
  end if;

  insert into public.club_role_assignments (club_id, user_id, role, assigned_by)
  values (p_club_id, p_user_id, 'head', auth.uid()) returning id into v_new_id;

  perform app.write_audit(
    case when v_old.id is null then 'club_head.appointed' else 'club_head.replaced' end,
    'club_role_assignment', v_new_id::text, p_club_id,
    format('%s is now Head of %s', v_name, v_club.name),
    case when v_old.id is null then null else jsonb_build_object('previous_user_id', v_old.user_id) end,
    jsonb_build_object('user_id', p_user_id, 'reason', v_reason));
  perform app.notify(array[p_user_id], 'club.head_appointed', format('You are now Head of %s', v_club.name),
    'Open the club workspace to get started.', '/clubs/' || p_club_id::text, 'club', p_club_id::text);
  return v_new_id;
end;
$$;

-- Suspends, restores or removes (ends) a Club Head assignment.
create or replace function public.admin_set_club_head_status(p_assignment_id uuid, p_status text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.club_role_assignments%rowtype;
  v_reason text := app.clean_text(p_reason, 'Reason', 3, 500);
begin
  perform app.require_admin();
  select * into v_row from public.club_role_assignments where id = p_assignment_id and role = 'head' for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if v_row.status = 'ended' then perform app.fail('INVALID_STATE', 'This assignment has already ended'); end if;
  if p_status not in ('active', 'suspended', 'ended') or p_status = v_row.status then
    perform app.fail('INVALID_STATE', 'Choose a different status');
  end if;
  update public.club_role_assignments set
    status = p_status,
    ended_at = case when p_status = 'ended' then now() end,
    ended_by = case when p_status = 'ended' then auth.uid() end,
    end_reason = case when p_status = 'ended' then v_reason else end_reason end
  where id = p_assignment_id;
  perform app.write_audit(
    case p_status when 'ended' then 'club_head.removed' when 'suspended' then 'club_head.suspended' else 'club_head.restored' end,
    'club_role_assignment', p_assignment_id::text, v_row.club_id,
    format('Club Head assignment %s', p_status), jsonb_build_object('status', v_row.status),
    jsonb_build_object('status', p_status, 'reason', v_reason));
  if p_status = 'ended' then
    perform app.notify(array[v_row.user_id], 'club.head_ended', 'Your Club Head role ended', v_reason,
      '/my/clubs', 'club', v_row.club_id::text);
  end if;
end;
$$;

-- What the signed-in user can see and do. Used by the UI only to decide which
-- links to show; every action is still checked again in the database.
create or replace function public.get_my_context()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', p.user_id,
    'email', p.email,
    'full_name', p.full_name,
    'account_status', p.account_status,
    'status_reason', p.status_reason,
    'is_admin', app.is_platform_admin(),
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'club_id', c.id, 'club_name', c.name, 'club_slug', c.slug, 'club_status', c.status,
        'role', r.role, 'status', r.status,
        'permissions', case when r.role = 'head'
          then (select jsonb_agg(code order by code) from public.permissions)
          else coalesce((select jsonb_agg(rp.permission_code order by rp.permission_code)
                         from public.club_role_permissions rp where rp.assignment_id = r.id), '[]'::jsonb) end
      ) order by c.name)
      from public.club_role_assignments r join public.clubs c on c.id = r.club_id
      where r.user_id = p.user_id and r.status = 'active'
    ), '[]'::jsonb)
  )
  from public.profiles p
  where p.user_id = auth.uid();
$$;

grant execute on function public.admin_create_club(text, text) to authenticated;
grant execute on function public.admin_rename_club(uuid, text) to authenticated;
grant execute on function public.admin_set_club_status(uuid, text, text) to authenticated;
grant execute on function public.admin_appoint_club_head(uuid, uuid, text) to authenticated;
grant execute on function public.admin_set_club_head_status(uuid, text, text) to authenticated;
grant execute on function public.get_my_context() to authenticated;

-- Audit visibility: Master Admins see everything; a Club Head sees their club's entries.
create policy audit_logs_select on public.audit_logs
for select to authenticated
using (app.is_platform_admin() or (club_id is not null and app.is_club_head(club_id)));
