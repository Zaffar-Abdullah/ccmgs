-- Account lifecycle functions, settings, domains, Master Admin management, bootstrap.
-- Owner: Shamme. All callers are identified by auth.uid(); no role comes from the client.

-- Student completes or edits their profile; moves incomplete/rejected -> pending_approval.
create or replace function public.complete_profile(
  p_full_name text,
  p_student_id text,
  p_department text,
  p_batch text,
  p_accept_privacy boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_version text;
begin
  if v_uid is null then perform app.fail('UNAUTHENTICATED'); end if;
  select * into v_profile from public.profiles where user_id = v_uid for update;
  if not found then perform app.fail('NOT_FOUND', 'Profile not found'); end if;
  if v_profile.account_status not in ('incomplete', 'pending_approval', 'rejected') then
    perform app.fail('INVALID_STATE', 'Your profile can no longer be edited here. Contact a Master Admin.');
  end if;
  if not coalesce(p_accept_privacy, false) then
    perform app.fail('VALIDATION', 'You must accept the privacy notice');
  end if;
  if coalesce(btrim(p_student_id), '') !~ '^[A-Za-z0-9-]{3,30}$' then
    perform app.fail('VALIDATION', 'Student ID must be 3-30 letters, digits or dashes');
  end if;
  select privacy_notice_version into v_version from public.platform_settings where id = 1;

  begin
    update public.profiles set
      full_name = app.clean_text(p_full_name, 'Full name', 2, 100),
      student_id = btrim(p_student_id),
      department = app.clean_text(p_department, 'Department', 2, 100),
      batch = app.clean_text(p_batch, 'Batch', 1, 30),
      privacy_notice_version = v_version,
      privacy_accepted_at = now(),
      submitted_at = now(),
      account_status = 'pending_approval',
      status_reason = null
    where user_id = v_uid;
  exception when unique_violation then
    perform app.fail('DUPLICATE', 'This student ID is already registered. Contact a Master Admin if this is a mistake.');
  end;
end;
$$;

-- Master Admin approves or rejects a pending account.
create or replace function public.admin_decide_account(p_user_id uuid, p_decision text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_reason text := app.clean_text(p_reason, 'Reason', 0, 500);
begin
  perform app.require_admin();
  if p_decision not in ('approve', 'reject') then perform app.fail('VALIDATION', 'Unknown decision'); end if;
  select * into v_profile from public.profiles where user_id = p_user_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if v_profile.account_status <> 'pending_approval' then
    perform app.fail('INVALID_STATE', 'Only pending accounts can be decided');
  end if;
  if p_decision = 'reject' and v_reason is null then
    perform app.fail('VALIDATION', 'A reason is required when rejecting');
  end if;

  update public.profiles set
    account_status = case when p_decision = 'approve' then 'active' else 'rejected' end,
    status_reason = v_reason,
    approved_by = case when p_decision = 'approve' then auth.uid() end,
    approved_at = case when p_decision = 'approve' then now() end
  where user_id = p_user_id;

  perform app.write_audit(
    case when p_decision = 'approve' then 'account.approved' else 'account.rejected' end,
    'profile', p_user_id::text, null,
    format('%s %s (%s)', case when p_decision = 'approve' then 'Approved' else 'Rejected' end,
           v_profile.full_name, v_profile.student_id),
    jsonb_build_object('status', v_profile.account_status),
    jsonb_build_object('status', case when p_decision = 'approve' then 'active' else 'rejected' end, 'reason', v_reason)
  );

  if p_decision = 'approve' then
    perform app.notify(array[p_user_id], 'account.approved', 'Your CCMGS account is approved',
      'You can now browse and join clubs.', '/home', 'profile', p_user_id::text);
  else
    perform app.notify(array[p_user_id], 'account.rejected', 'Your CCMGS account request needs attention',
      'Open your account page to see the reason and update your details.', '/account', 'profile', p_user_id::text);
  end if;
end;
$$;

-- Master Admin suspends, reactivates or deactivates an existing account.
create or replace function public.admin_set_account_status(p_user_id uuid, p_status text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_reason text := app.clean_text(p_reason, 'Reason', 3, 500);
begin
  perform app.require_admin();
  if p_status not in ('active', 'suspended', 'deactivated') then
    perform app.fail('VALIDATION', 'Unknown status');
  end if;
  if p_user_id = auth.uid() then
    perform app.fail('FORBIDDEN', 'You cannot change your own account status');
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if v_profile.account_status not in ('active', 'suspended', 'deactivated') then
    perform app.fail('INVALID_STATE', 'Decide pending accounts from the approval queue');
  end if;
  if v_profile.account_status = p_status then
    perform app.fail('INVALID_STATE', 'The account already has this status');
  end if;

  update public.profiles set account_status = p_status, status_reason = v_reason where user_id = p_user_id;

  perform app.write_audit('account.status_changed', 'profile', p_user_id::text, null,
    format('%s: %s -> %s', v_profile.full_name, v_profile.account_status, p_status),
    jsonb_build_object('status', v_profile.account_status),
    jsonb_build_object('status', p_status, 'reason', v_reason));

  perform app.notify(array[p_user_id], 'account.status_changed', 'Your CCMGS account status changed',
    'Open your account page for details.', '/account', 'profile', p_user_id::text);
end;
$$;

create or replace function public.admin_grant_platform_admin(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  perform app.require_admin();
  select full_name into v_name from public.profiles where user_id = p_user_id and account_status = 'active';
  if not found then perform app.fail('INVALID_STATE', 'Only active accounts can become Master Admin'); end if;
  if exists (select 1 from public.platform_admins where user_id = p_user_id and revoked_at is null) then
    perform app.fail('DUPLICATE', 'Already a Master Admin');
  end if;
  insert into public.platform_admins (user_id, granted_by) values (p_user_id, auth.uid());
  perform app.write_audit('platform_admin.granted', 'profile', p_user_id::text, null,
    format('Granted Master Admin to %s', v_name));
end;
$$;

create or replace function public.admin_revoke_platform_admin(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_count int;
begin
  perform app.require_admin();
  perform 1 from public.platform_admins where revoked_at is null for update;
  select count(*) into v_active_count from public.platform_admins where revoked_at is null;
  if not exists (select 1 from public.platform_admins where user_id = p_user_id and revoked_at is null) then
    perform app.fail('NOT_FOUND', 'Not an active Master Admin');
  end if;
  if v_active_count <= 1 then
    perform app.fail('INVALID_STATE', 'The last Master Admin cannot be removed');
  end if;
  update public.platform_admins set revoked_at = now(), revoked_by = auth.uid()
  where user_id = p_user_id and revoked_at is null;
  perform app.write_audit('platform_admin.revoked', 'profile', p_user_id::text, null, 'Revoked Master Admin');
end;
$$;

create or replace function public.admin_update_settings(
  p_app_email_enabled boolean,
  p_email_daily_cap int,
  p_privacy_notice_version text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  perform app.require_admin();
  if p_email_daily_cap is null or p_email_daily_cap not between 0 and 100 then
    perform app.fail('VALIDATION', 'Daily email cap must be 0-100');
  end if;
  select to_jsonb(s) into v_before from public.platform_settings s where id = 1;
  update public.platform_settings set
    app_email_enabled = coalesce(p_app_email_enabled, true),
    email_daily_cap = p_email_daily_cap,
    privacy_notice_version = app.clean_text(p_privacy_notice_version, 'Privacy notice version', 1, 40),
    updated_by = auth.uid(),
    updated_at = now()
  where id = 1;
  perform app.write_audit('settings.updated', 'platform_settings', '1', null, 'Platform settings updated',
    v_before, (select to_jsonb(s) from public.platform_settings s where id = 1));
end;
$$;

create or replace function public.admin_upsert_domain(p_domain text, p_is_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain text := lower(btrim(coalesce(p_domain, '')));
begin
  perform app.require_admin();
  if v_domain !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then
    perform app.fail('VALIDATION', 'Enter a domain like university.edu');
  end if;
  insert into public.allowed_email_domains (domain, is_active, added_by)
  values (v_domain, coalesce(p_is_active, true), auth.uid())
  on conflict (domain) do update set is_active = excluded.is_active;
  perform app.write_audit('domain.updated', 'allowed_email_domain', v_domain, null,
    format('Domain %s set %s', v_domain, case when coalesce(p_is_active, true) then 'active' else 'inactive' end));
end;
$$;

-- One-time bootstrap. Runs only from the SQL Editor (no API role may execute it)
-- and only while no active Master Admin exists. No default password anywhere.
create or replace function app.bootstrap_master_admin(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  if exists (select 1 from public.platform_admins where revoked_at is null) then
    raise exception 'A Master Admin already exists. Use the app to add more.';
  end if;
  select user_id into v_uid from public.profiles where email = lower(btrim(p_email));
  if v_uid is null then
    raise exception 'No account with that email. Sign up and confirm the email first.';
  end if;
  update public.profiles set
    account_status = 'active',
    full_name = coalesce(full_name, 'Master Admin'),
    approved_at = now(),
    status_reason = 'Bootstrap Master Admin'
  where user_id = v_uid;
  insert into public.platform_admins (user_id, granted_by) values (v_uid, null);
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary)
  values (null, 'platform_admin.bootstrapped', 'profile', v_uid::text, 'First Master Admin created from SQL Editor');
  return 'Master Admin created for ' || lower(btrim(p_email));
end;
$$;

revoke execute on function app.bootstrap_master_admin(text) from anon, authenticated, public;

grant execute on function public.complete_profile(text, text, text, text, boolean) to authenticated;
grant execute on function public.admin_decide_account(uuid, text, text) to authenticated;
grant execute on function public.admin_set_account_status(uuid, text, text) to authenticated;
grant execute on function public.admin_grant_platform_admin(uuid) to authenticated;
grant execute on function public.admin_revoke_platform_admin(uuid) to authenticated;
grant execute on function public.admin_update_settings(boolean, int, text) to authenticated;
grant execute on function public.admin_upsert_domain(text, boolean) to authenticated;
