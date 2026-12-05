-- Membership applications and memberships (multi-club). Owner: Abdulla.

insert into public.notification_types (code, module, description, is_critical, email_default) values
  ('membership.application_received', 'clubs', 'A student applied to your club', false, false),
  ('membership.application_decided', 'clubs', 'Your club application was decided', false, true),
  ('membership.status_changed', 'clubs', 'Your club membership changed', false, true),
  ('club.moderator_changed', 'clubs', 'Your Moderator role changed', false, false),
  ('notice.published', 'clubs', 'A new notice was published', false, false),
  ('meeting.scheduled', 'clubs', 'A club meeting was scheduled', false, false),
  ('task.assigned', 'clubs', 'A task was assigned to you', false, false);

create table public.membership_applications (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete restrict,
  applicant_id uuid not null references public.profiles (user_id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  questions_snapshot jsonb not null default '[]'::jsonb,
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  decided_by uuid references public.profiles (user_id),
  decided_at timestamptz,
  decision_remarks text check (decision_remarks is null or char_length(decision_remarks) <= 1000),
  withdrawn_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((status in ('approved', 'rejected')) = (decided_at is not null))
);
create unique index membership_applications_one_pending on public.membership_applications (club_id, applicant_id) where status = 'pending';
create index membership_applications_club_idx on public.membership_applications (club_id, status, submitted_at);
create index membership_applications_applicant_idx on public.membership_applications (applicant_id, submitted_at desc);
create trigger membership_applications_updated_at before update on public.membership_applications for each row execute function app.set_updated_at();

create table public.club_memberships (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'suspended', 'left', 'removed', 'expired')),
  joined_at timestamptz not null default now(),
  valid_until timestamptz,
  source_application_id uuid unique references public.membership_applications (id),
  status_reason text check (status_reason is null or char_length(status_reason) <= 500),
  ended_at timestamptz,
  ended_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  check ((status in ('left', 'removed', 'expired')) = (ended_at is not null))
);
create unique index club_memberships_one_current on public.club_memberships (club_id, user_id) where status in ('active', 'suspended');
create index club_memberships_user_idx on public.club_memberships (user_id, club_id) where status = 'active';
create index club_memberships_club_idx on public.club_memberships (club_id, status);
create trigger club_memberships_updated_at before update on public.club_memberships for each row execute function app.set_updated_at();

-- ---------- helpers ----------

create or replace function app.user_is_active_member(p_club_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.club_memberships m
    join public.profiles p on p.user_id = m.user_id
    where m.club_id = p_club_id and m.user_id = p_user_id and m.status = 'active'
      and (m.valid_until is null or m.valid_until > now()) and p.account_status = 'active'
  );
$$;

create or replace function app.is_active_member(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.user_is_active_member(p_club_id, auth.uid());
$$;

-- Ending or suspending a membership ends that person's Moderator role in the club.
create or replace function app.end_moderator_when_membership_ends()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status <> 'active' then
    update public.club_role_assignments
    set status = 'ended', ended_at = now(), ended_by = auth.uid(), end_reason = 'Membership ' || new.status
    where club_id = new.club_id and user_id = new.user_id and role = 'moderator' and status <> 'ended';
  end if;
  return new;
end;
$$;

create trigger club_memberships_end_moderator after update of status on public.club_memberships
for each row execute function app.end_moderator_when_membership_ends();

-- ---------- RLS ----------

alter table public.membership_applications enable row level security;
alter table public.club_memberships enable row level security;

create policy applications_select on public.membership_applications
for select to authenticated
using (
  applicant_id = (select auth.uid())
  or app.is_platform_admin()
  or app.has_club_permission(club_id, 'applications.review')
);

create policy memberships_select on public.club_memberships
for select to authenticated
using (
  user_id = (select auth.uid())
  or app.is_platform_admin()
  or app.has_club_permission(club_id, 'members.view')
);

revoke insert, update, delete on public.membership_applications, public.club_memberships from anon, authenticated;

-- ---------- public directory ----------

create or replace function public.list_public_clubs()
returns table (id uuid, slug text, name text, tagline text, logo_path text, recruiting boolean, member_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.slug::text, c.name::text, p.tagline, p.logo_path, app.recruitment_is_open(c.id),
    (select count(*) from public.club_memberships m where m.club_id = c.id and m.status = 'active')
  from public.clubs c
  join public.club_profiles p on p.club_id = c.id
  where c.status = 'active'
  order by c.name;
$$;

-- One club's public page, plus the signed-in viewer's own status in it.
create or replace function public.get_public_club(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'slug', c.slug, 'name', c.name,
    'tagline', p.tagline, 'description', p.description, 'mission', p.mission,
    'contact_email', p.contact_email, 'logo_path', p.logo_path, 'social_links', p.social_links,
    'recruiting', app.recruitment_is_open(c.id),
    'recruitment_closes_at', s.recruitment_closes_at,
    'questions', s.application_questions,
    'member_count', (select count(*) from public.club_memberships m where m.club_id = c.id and m.status = 'active'),
    'head_name', (select pr.full_name from public.club_role_assignments r join public.profiles pr on pr.user_id = r.user_id
                  where r.club_id = c.id and r.role = 'head' and r.status = 'active' limit 1),
    'viewer', case when auth.uid() is null then null else jsonb_build_object(
      'is_active_account', app.is_active_account(),
      'membership_status', (select m.status from public.club_memberships m
                            where m.club_id = c.id and m.user_id = auth.uid() and m.status in ('active', 'suspended')),
      'pending_application_id', (select a.id from public.membership_applications a
                                 where a.club_id = c.id and a.applicant_id = auth.uid() and a.status = 'pending'),
      'has_role', app.has_any_club_role(c.id)
    ) end
  )
  from public.clubs c
  join public.club_profiles p on p.club_id = c.id
  join public.club_settings s on s.club_id = c.id
  where c.slug = lower(p_slug) and c.status = 'active';
$$;

-- ---------- application workflow ----------

create or replace function public.apply_to_club(p_club_id uuid, p_answers jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.require_active();
  v_questions jsonb;
  v_q jsonb;
  v_answer text;
  v_clean jsonb := '{}'::jsonb;
  v_id uuid;
  v_club_name text;
  v_reviewers uuid[];
begin
  perform app.check_rate_limit('apply_to_club', 10, interval '1 hour');
  select c.name, s.application_questions into v_club_name, v_questions
  from public.clubs c join public.club_settings s on s.club_id = c.id
  where c.id = p_club_id and c.status = 'active';
  if not found then perform app.fail('NOT_FOUND', 'Club not found or not active'); end if;
  if not app.recruitment_is_open(p_club_id) then
    perform app.fail('WINDOW_CLOSED', 'This club is not accepting applications right now');
  end if;
  if exists (select 1 from public.club_memberships where club_id = p_club_id and user_id = v_uid and status in ('active', 'suspended')) then
    perform app.fail('DUPLICATE', 'You are already a member of this club');
  end if;

  for v_q in select * from jsonb_array_elements(v_questions) loop
    v_answer := btrim(coalesce(p_answers ->> (v_q ->> 'id'), ''));
    if (v_q ->> 'required')::boolean and v_answer = '' then
      perform app.fail('VALIDATION', 'Please answer: ' || (v_q ->> 'label'));
    end if;
    if char_length(v_answer) > 2000 then
      perform app.fail('VALIDATION', 'Answers can be at most 2000 characters');
    end if;
    v_clean := v_clean || jsonb_build_object(v_q ->> 'id', v_answer);
  end loop;

  begin
    insert into public.membership_applications (club_id, applicant_id, questions_snapshot, answers)
    values (p_club_id, v_uid, v_questions, v_clean) returning id into v_id;
  exception when unique_violation then
    perform app.fail('DUPLICATE', 'You already have a pending application for this club');
  end;

  select array_agg(distinct r.user_id) into v_reviewers
  from public.club_role_assignments r
  left join public.club_role_permissions rp on rp.assignment_id = r.id and rp.permission_code = 'applications.review'
  where r.club_id = p_club_id and r.status = 'active' and (r.role = 'head' or rp.permission_code is not null);
  perform app.notify(v_reviewers, 'membership.application_received', 'New application to ' || v_club_name,
    null, '/clubs/' || p_club_id::text || '/applications', 'membership_application', v_id::text);
  return v_id;
end;
$$;

create or replace function public.withdraw_application(p_application_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.require_active();
begin
  update public.membership_applications set status = 'withdrawn', withdrawn_at = now()
  where id = p_application_id and applicant_id = v_uid and status = 'pending';
  if not found then perform app.fail('INVALID_STATE', 'Only your own pending application can be withdrawn'); end if;
end;
$$;

create or replace function public.decide_application(p_application_id uuid, p_decision text, p_remarks text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.membership_applications%rowtype;
  v_term smallint;
  v_remarks text := app.clean_text(p_remarks, 'Remarks', 0, 1000);
  v_club_name text;
begin
  select * into v_app from public.membership_applications where id = p_application_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  perform app.require_club_permission(v_app.club_id, 'applications.review');
  if v_app.status <> 'pending' then perform app.fail('INVALID_STATE', 'This application was already decided'); end if;
  if p_decision not in ('approve', 'reject') then perform app.fail('VALIDATION', 'Unknown decision'); end if;
  if p_decision = 'reject' and v_remarks is null then perform app.fail('VALIDATION', 'Add remarks when rejecting'); end if;
  if v_app.applicant_id = auth.uid() then perform app.fail('FORBIDDEN', 'You cannot decide your own application'); end if;
  select c.name, s.membership_term_months into v_club_name, v_term
  from public.clubs c join public.club_settings s on s.club_id = c.id where c.id = v_app.club_id;

  if p_decision = 'approve' then
    if not exists (select 1 from public.profiles where user_id = v_app.applicant_id and account_status = 'active') then
      perform app.fail('INVALID_STATE', 'The applicant account is not active');
    end if;
    begin
      insert into public.club_memberships (club_id, user_id, source_application_id, valid_until)
      values (v_app.club_id, v_app.applicant_id, v_app.id,
              case when v_term is null then null else now() + make_interval(months => v_term) end);
    exception when unique_violation then
      perform app.fail('DUPLICATE', 'The applicant is already a member');
    end;
  end if;

  update public.membership_applications set
    status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now(), decision_remarks = v_remarks
  where id = p_application_id;

  perform app.write_audit('application.' || case when p_decision = 'approve' then 'approved' else 'rejected' end,
    'membership_application', p_application_id::text, v_app.club_id,
    format('Application to %s %s', v_club_name, case when p_decision = 'approve' then 'approved' else 'rejected' end),
    null, jsonb_build_object('remarks', v_remarks));
  perform app.notify(array[v_app.applicant_id], 'membership.application_decided',
    format('Your application to %s was updated', v_club_name), null, '/my/applications',
    'membership_application', p_application_id::text);
end;
$$;

-- Club Head manages a membership: suspend, restore, remove or renew.
create or replace function public.set_membership_status(p_membership_id uuid, p_action text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.club_memberships%rowtype;
  v_term smallint;
  v_reason text := app.clean_text(p_reason, 'Reason', 0, 500);
  v_new text;
begin
  select * into v_m from public.club_memberships where id = p_membership_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  perform app.require_club_permission(v_m.club_id, 'members.manage');
  if v_m.user_id = auth.uid() then perform app.fail('FORBIDDEN', 'You cannot change your own membership here'); end if;

  if p_action = 'suspend' and v_m.status = 'active' then v_new := 'suspended';
  elsif p_action = 'restore' and v_m.status = 'suspended' then v_new := 'active';
  elsif p_action = 'remove' and v_m.status in ('active', 'suspended') then v_new := 'removed';
  elsif p_action = 'renew' and v_m.status = 'active' then v_new := 'active';
  else perform app.fail('INVALID_STATE', 'That change is not possible for this membership');
  end if;
  if p_action in ('suspend', 'remove') and v_reason is null then perform app.fail('VALIDATION', 'A reason is required'); end if;

  if p_action = 'renew' then
    select membership_term_months into v_term from public.club_settings where club_id = v_m.club_id;
    if v_term is null then perform app.fail('INVALID_STATE', 'This club has no membership term to renew'); end if;
    update public.club_memberships
    set valid_until = greatest(coalesce(valid_until, now()), now()) + make_interval(months => v_term)
    where id = p_membership_id;
  else
    update public.club_memberships set
      status = v_new,
      status_reason = v_reason,
      ended_at = case when v_new = 'removed' then now() end,
      ended_by = case when v_new = 'removed' then auth.uid() end
    where id = p_membership_id;
  end if;

  perform app.write_audit('membership.' || case p_action when 'suspend' then 'suspended' when 'restore' then 'restored'
    when 'remove' then 'removed' else 'renewed' end, 'club_membership', p_membership_id::text, v_m.club_id,
    format('Membership %s', p_action), jsonb_build_object('status', v_m.status), jsonb_build_object('status', v_new, 'reason', v_reason));
  perform app.notify(array[v_m.user_id], 'membership.status_changed', 'Your club membership was updated', null,
    '/my/clubs', 'club_membership', p_membership_id::text);
end;
$$;

create or replace function public.leave_club(p_club_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.require_active();
begin
  update public.club_memberships set status = 'left', ended_at = now(), ended_by = v_uid, status_reason = 'Left voluntarily'
  where club_id = p_club_id and user_id = v_uid and status in ('active', 'suspended');
  if not found then perform app.fail('NOT_FOUND', 'You are not a member of this club'); end if;
  perform app.write_audit('membership.left', 'club', p_club_id::text, p_club_id, 'A member left the club');
end;
$$;

-- Applications for reviewers, with the applicant details needed to decide.
create or replace function public.list_club_applications(p_club_id uuid, p_status text default 'pending')
returns table (
  id uuid, status text, submitted_at timestamptz, decided_at timestamptz, decision_remarks text,
  questions_snapshot jsonb, answers jsonb,
  applicant_id uuid, full_name text, email text, student_id text, department text, batch text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_club_permission(p_club_id, 'applications.review');
  return query
  select a.id, a.status, a.submitted_at, a.decided_at, a.decision_remarks, a.questions_snapshot, a.answers,
    p.user_id, p.full_name, p.email::text, p.student_id, p.department, p.batch
  from public.membership_applications a
  join public.profiles p on p.user_id = a.applicant_id
  where a.club_id = p_club_id and a.status = p_status
  order by a.submitted_at
  limit 200;
end;
$$;

-- Member directory with privacy rules:
-- managers see contact details; members see names only if the club allows it.
create or replace function public.get_member_directory(p_club_id uuid)
returns table (
  membership_id uuid, user_id uuid, full_name text, department text, batch text,
  email text, student_id text, status text, joined_at timestamptz, valid_until timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_full boolean;
begin
  perform app.require_active();
  v_full := app.is_platform_admin() or app.has_club_permission(p_club_id, 'members.view');
  if not v_full then
    if not (app.is_active_member(p_club_id) or app.has_any_club_role(p_club_id))
       or (select directory_visibility from public.club_settings where club_id = p_club_id) <> 'members' then
      perform app.fail('FORBIDDEN', 'The member directory is not visible to you');
    end if;
  end if;
  return query
  select m.id, m.user_id, p.full_name, p.department, p.batch,
    case when v_full then p.email::text end, case when v_full then p.student_id end,
    m.status, m.joined_at, m.valid_until
  from public.club_memberships m
  join public.profiles p on p.user_id = m.user_id
  where m.club_id = p_club_id
    and (m.status = 'active' or (v_full and m.status = 'suspended'))
  order by p.full_name;
end;
$$;

grant execute on function public.list_public_clubs() to anon, authenticated;
grant execute on function public.get_public_club(text) to anon, authenticated;
grant execute on function public.apply_to_club(uuid, jsonb) to authenticated;
grant execute on function public.withdraw_application(uuid) to authenticated;
grant execute on function public.decide_application(uuid, text, text) to authenticated;
grant execute on function public.set_membership_status(uuid, text, text) to authenticated;
grant execute on function public.leave_club(uuid) to authenticated;
grant execute on function public.list_club_applications(uuid, text) to authenticated;
grant execute on function public.get_member_directory(uuid) to authenticated;

-- Marks memberships past their term as expired. Called by the daily cleanup job.
create or replace function app.expire_memberships()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.club_memberships set status = 'expired', ended_at = now(), status_reason = 'Membership term ended'
  where status in ('active', 'suspended') and valid_until is not null and valid_until <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function app.expire_memberships() from anon, authenticated, public;
