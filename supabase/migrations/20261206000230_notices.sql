-- Club and platform notices with read tracking. Owner: Abdulla.

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('platform', 'club')),
  club_id uuid references public.clubs (id) on delete restrict,
  audience text not null check (audience in ('all_users', 'members', 'leadership')),
  title text not null check (char_length(title) between 3 and 150),
  body text not null check (char_length(body) between 1 and 10000),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  is_pinned boolean not null default false,
  published_at timestamptz,
  expires_at timestamptz,
  created_by uuid not null references public.profiles (user_id),
  updated_by uuid references public.profiles (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'club') = (club_id is not null)),
  check ((scope = 'platform') = (audience = 'all_users')),
  check ((status = 'draft') = (published_at is null) or status = 'archived'),
  check (expires_at is null or published_at is null or expires_at > published_at)
);
create index notices_club_idx on public.notices (club_id, status, is_pinned desc, published_at desc);
create index notices_platform_idx on public.notices (scope, status, published_at desc) where scope = 'platform';
create trigger notices_updated_at before update on public.notices for each row execute function app.set_updated_at();

create table public.notice_reads (
  notice_id uuid not null references public.notices (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  read_at timestamptz not null default now(),
  primary key (notice_id, user_id)
);
create index notice_reads_user_idx on public.notice_reads (user_id);

create or replace function app.can_manage_notice(p_scope text, p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_scope = 'platform' then app.is_platform_admin()
              else app.has_club_permission(p_club_id, 'notices.manage') end;
$$;

alter table public.notices enable row level security;
alter table public.notice_reads enable row level security;

create policy notices_select on public.notices
for select to authenticated
using (
  app.is_platform_admin()
  or app.can_manage_notice(scope, club_id)
  or (
    status = 'published'
    and (expires_at is null or expires_at > now())
    and app.is_active_account()
    and (
      scope = 'platform'
      or (audience = 'members' and (app.is_active_member(club_id) or app.has_any_club_role(club_id)))
      or (audience = 'leadership' and app.has_any_club_role(club_id))
    )
  )
);

create policy notice_reads_select_own on public.notice_reads
for select to authenticated using (user_id = (select auth.uid()));

-- A reader can mark only notices they can actually see (the subquery obeys notices RLS).
create policy notice_reads_insert_own on public.notice_reads
for insert to authenticated
with check (user_id = (select auth.uid()) and exists (select 1 from public.notices n where n.id = notice_id));

revoke insert, update, delete on public.notices from anon, authenticated;
revoke update, delete on public.notice_reads from anon, authenticated;
grant insert on public.notice_reads to authenticated;

-- Creates a draft (p_id null) or edits an existing, non-archived notice.
create or replace function public.save_notice(
  p_id uuid, p_scope text, p_club_id uuid, p_audience text, p_title text, p_body text, p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.notices%rowtype;
  v_id uuid;
begin
  perform app.require_active();
  if p_scope not in ('platform', 'club') then perform app.fail('VALIDATION', 'Unknown scope'); end if;
  if p_scope = 'platform' and p_audience <> 'all_users' then perform app.fail('VALIDATION', 'Platform notices go to all users'); end if;
  if p_scope = 'club' and p_audience not in ('members', 'leadership') then perform app.fail('VALIDATION', 'Choose members or leadership'); end if;
  if p_expires_at is not null and p_expires_at <= now() then perform app.fail('VALIDATION', 'Expiry must be in the future'); end if;

  if p_id is null then
    if not app.can_manage_notice(p_scope, p_club_id) then perform app.fail('FORBIDDEN'); end if;
    insert into public.notices (scope, club_id, audience, title, body, expires_at, created_by)
    values (p_scope, case when p_scope = 'club' then p_club_id end, p_audience,
            app.clean_text(p_title, 'Title', 3, 150), app.clean_text(p_body, 'Body', 1, 10000), p_expires_at, auth.uid())
    returning id into v_id;
    return v_id;
  end if;

  select * into v_row from public.notices where id = p_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if not app.can_manage_notice(v_row.scope, v_row.club_id) then perform app.fail('FORBIDDEN'); end if;
  if v_row.status = 'archived' then perform app.fail('INVALID_STATE', 'Archived notices cannot be edited'); end if;
  if v_row.scope = 'club' and p_audience not in ('members', 'leadership') then perform app.fail('VALIDATION', 'Choose members or leadership'); end if;
  update public.notices set
    title = app.clean_text(p_title, 'Title', 3, 150),
    body = app.clean_text(p_body, 'Body', 1, 10000),
    audience = case when scope = 'platform' then 'all_users' else p_audience end,
    expires_at = p_expires_at,
    updated_by = auth.uid()
  where id = p_id;
  if v_row.status = 'published' then
    perform app.write_audit('notice.edited', 'notice', p_id::text, v_row.club_id, 'Published notice edited: ' || left(p_title, 100));
  end if;
  return p_id;
end;
$$;

create or replace function public.set_notice_state(p_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.notices%rowtype;
  v_recipients uuid[];
begin
  perform app.require_active();
  select * into v_row from public.notices where id = p_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if not app.can_manage_notice(v_row.scope, v_row.club_id) then perform app.fail('FORBIDDEN'); end if;

  if p_action = 'publish' then
    if v_row.status <> 'draft' then perform app.fail('INVALID_STATE', 'Only drafts can be published'); end if;
    if v_row.expires_at is not null and v_row.expires_at <= now() then perform app.fail('VALIDATION', 'The expiry date has passed'); end if;
    update public.notices set status = 'published', published_at = now(), updated_by = auth.uid() where id = p_id;
    if v_row.scope = 'platform' then
      select array_agg(user_id) into v_recipients from public.profiles where account_status = 'active' and user_id <> auth.uid();
    elsif v_row.audience = 'members' then
      select array_agg(distinct u) into v_recipients from (
        select m.user_id u from public.club_memberships m where m.club_id = v_row.club_id and m.status = 'active'
        union select r.user_id from public.club_role_assignments r where r.club_id = v_row.club_id and r.status = 'active'
      ) x where u <> auth.uid();
    else
      select array_agg(distinct r.user_id) into v_recipients from public.club_role_assignments r
      where r.club_id = v_row.club_id and r.status = 'active' and r.user_id <> auth.uid();
    end if;
    perform app.notify(v_recipients, 'notice.published', left(v_row.title, 150), null,
      case when v_row.scope = 'platform' then '/notices' else '/clubs/' || v_row.club_id::text || '/notices' end,
      'notice', p_id::text);
    perform app.write_audit('notice.published', 'notice', p_id::text, v_row.club_id, 'Published notice: ' || left(v_row.title, 100));
  elsif p_action = 'archive' then
    if v_row.status = 'archived' then perform app.fail('INVALID_STATE', 'Already archived'); end if;
    update public.notices set status = 'archived', is_pinned = false, updated_by = auth.uid() where id = p_id;
    perform app.write_audit('notice.archived', 'notice', p_id::text, v_row.club_id, 'Archived notice: ' || left(v_row.title, 100));
  elsif p_action in ('pin', 'unpin') then
    if v_row.status <> 'published' then perform app.fail('INVALID_STATE', 'Only published notices can be pinned'); end if;
    update public.notices set is_pinned = (p_action = 'pin'), updated_by = auth.uid() where id = p_id;
  else
    perform app.fail('VALIDATION', 'Unknown action');
  end if;
end;
$$;

-- Read counts for managers.
create or replace function public.notice_read_counts(p_club_id uuid)
returns table (notice_id uuid, read_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.can_manage_notice(case when p_club_id is null then 'platform' else 'club' end, p_club_id) then
    perform app.fail('FORBIDDEN');
  end if;
  return query
  select n.id, count(r.user_id)
  from public.notices n left join public.notice_reads r on r.notice_id = n.id
  where (p_club_id is null and n.scope = 'platform') or n.club_id = p_club_id
  group by n.id;
end;
$$;

grant execute on function public.save_notice(uuid, text, uuid, text, text, text, timestamptz) to authenticated;
grant execute on function public.set_notice_state(uuid, text) to authenticated;
grant execute on function public.notice_read_counts(uuid) to authenticated;
