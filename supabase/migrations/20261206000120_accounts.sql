-- Accounts: platform settings, allowed domains, profiles, Master Admins.
-- Owner: Shamme.

create table public.platform_settings (
  id smallint primary key default 1 check (id = 1),
  app_email_enabled boolean not null default true,
  email_daily_cap int not null default 60 check (email_daily_cap between 0 and 100),
  privacy_notice_version text not null default '2026-12-v1',
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (1);

create table public.allowed_email_domains (
  id uuid primary key default gen_random_uuid(),
  domain extensions.citext not null unique
    check (domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  is_active boolean not null default true,
  added_by uuid,
  created_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete restrict,
  email extensions.citext not null,
  full_name text check (full_name is null or char_length(full_name) between 2 and 100),
  student_id text check (student_id is null or student_id ~ '^[A-Za-z0-9-]{3,30}$'),
  department text check (department is null or char_length(department) between 2 and 100),
  batch text check (batch is null or char_length(batch) between 1 and 30),
  account_status text not null default 'incomplete'
    check (account_status in ('incomplete', 'pending_approval', 'active', 'rejected', 'suspended', 'deactivated')),
  status_reason text check (status_reason is null or char_length(status_reason) <= 500),
  privacy_notice_version text,
  privacy_accepted_at timestamptz,
  submitted_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index profiles_student_id_key on public.profiles (lower(student_id)) where student_id is not null;
create index profiles_status_idx on public.profiles (account_status, created_at desc);
create index profiles_email_idx on public.profiles (email);
create index profiles_name_trgm_idx on public.profiles using gin (full_name extensions.gin_trgm_ops);

create trigger profiles_updated_at before update on public.profiles
for each row execute function app.set_updated_at();

create table public.platform_admins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  granted_by uuid references public.profiles (user_id),
  granted_at timestamptz not null default now(),
  revoked_by uuid references public.profiles (user_id),
  revoked_at timestamptz,
  check ((revoked_at is null) = (revoked_by is null))
);
create unique index platform_admins_active_key on public.platform_admins (user_id) where revoked_at is null;

-- ---------- helper functions used by RLS everywhere ----------

create or replace function app.is_active_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid() and p.account_status = 'active'
  );
$$;

create or replace function app.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins a
    join public.profiles p on p.user_id = a.user_id
    where a.user_id = auth.uid() and a.revoked_at is null and p.account_status = 'active'
  );
$$;

create or replace function app.require_active()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    perform app.fail('UNAUTHENTICATED');
  end if;
  if not app.is_active_account() then
    perform app.fail('ACCOUNT_NOT_ACTIVE');
  end if;
  return auth.uid();
end;
$$;

create or replace function app.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    perform app.fail('FORBIDDEN', 'Master Admin only');
  end if;
  return auth.uid();
end;
$$;

-- ---------- link auth.users to profiles ----------

create or replace function app.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, email)
  values (new.id, lower(new.email))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function app.handle_new_auth_user();

create or replace function app.handle_auth_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update public.profiles set email = lower(new.email) where user_id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
after update of email on auth.users
for each row execute function app.handle_auth_email_change();

-- Supabase Auth "Before User Created" hook: rejects sign-ups from domains
-- that are not on the allowlist. Enable it in Dashboard > Authentication > Hooks.
create or replace function app.hook_check_email_domain(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(event -> 'user' ->> 'email', ''));
  v_domain text := split_part(v_email, '@', 2);
begin
  if v_domain = '' or not exists (
    select 1 from public.allowed_email_domains d
    where d.domain = v_domain and d.is_active
  ) then
    return jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Please sign up with your university email address.'
      )
    );
  end if;
  return '{}'::jsonb;
end;
$$;

revoke execute on function app.hook_check_email_domain(jsonb) from anon, authenticated, public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema app to supabase_auth_admin;
    grant execute on function app.hook_check_email_domain(jsonb) to supabase_auth_admin;
    grant select on public.allowed_email_domains to supabase_auth_admin;
  end if;
end;
$$;

-- ---------- RLS ----------

alter table public.platform_settings enable row level security;
alter table public.allowed_email_domains enable row level security;
alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;

create policy settings_select on public.platform_settings
for select to authenticated using (true);

create policy domains_select_admin on public.allowed_email_domains
for select to authenticated using (app.is_platform_admin());

create policy profiles_select_own_or_admin on public.profiles
for select to authenticated
using (user_id = (select auth.uid()) or app.is_platform_admin());

create policy admins_select on public.platform_admins
for select to authenticated
using (user_id = (select auth.uid()) or app.is_platform_admin());

-- All writes go through functions; no direct table writes from the API.
revoke insert, update, delete on public.platform_settings, public.allowed_email_domains,
  public.profiles, public.platform_admins from anon, authenticated;
