-- Moderator appointment and explicit, club-scoped permission grants. Owner: Abdulla.

create or replace function app.validate_delegable_codes(p_codes text[])
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_codes text[] := array(select distinct unnest(coalesce(p_codes, '{}'::text[])));
begin
  if cardinality(v_codes) = 0 then
    perform app.fail('VALIDATION', 'Choose at least one permission');
  end if;
  if exists (
    select 1 from unnest(v_codes) c
    where not exists (select 1 from public.permissions p where p.code = c and p.delegable)
  ) then
    perform app.fail('NON_DELEGABLE', 'One of the permissions cannot be given to a Moderator');
  end if;
  return v_codes;
end;
$$;

create or replace function public.appoint_moderator(p_club_id uuid, p_user_id uuid, p_codes text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codes text[];
  v_id uuid;
  v_name text;
begin
  perform app.require_club_permission(p_club_id, 'moderators.manage');
  v_codes := app.validate_delegable_codes(p_codes);
  if p_user_id = auth.uid() then perform app.fail('FORBIDDEN', 'You cannot appoint yourself'); end if;
  if not app.user_is_active_member(p_club_id, p_user_id) then
    perform app.fail('INVALID_STATE', 'Moderators must be active members of this club');
  end if;
  if exists (select 1 from public.club_role_assignments where club_id = p_club_id and user_id = p_user_id and role = 'head' and status <> 'ended') then
    perform app.fail('INVALID_STATE', 'The Club Head already has every permission');
  end if;
  begin
    insert into public.club_role_assignments (club_id, user_id, role, assigned_by)
    values (p_club_id, p_user_id, 'moderator', auth.uid()) returning id into v_id;
  exception when unique_violation then
    perform app.fail('DUPLICATE', 'This member is already a Moderator');
  end;
  insert into public.club_role_permissions (assignment_id, permission_code, granted_by)
  select v_id, c, auth.uid() from unnest(v_codes) c;
  select full_name into v_name from public.profiles where user_id = p_user_id;
  perform app.write_audit('moderator.appointed', 'club_role_assignment', v_id::text, p_club_id,
    format('%s appointed Moderator', v_name), null, jsonb_build_object('permissions', v_codes));
  perform app.notify(array[p_user_id], 'club.moderator_changed', 'You were appointed Moderator', null,
    '/clubs/' || p_club_id::text, 'club', p_club_id::text);
  return v_id;
end;
$$;

create or replace function public.set_moderator_permissions(p_assignment_id uuid, p_codes text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.club_role_assignments%rowtype;
  v_codes text[];
  v_before jsonb;
begin
  select * into v_row from public.club_role_assignments where id = p_assignment_id and role = 'moderator' for update;
  if not found or v_row.status = 'ended' then perform app.fail('NOT_FOUND', 'Moderator assignment not found'); end if;
  perform app.require_club_permission(v_row.club_id, 'moderators.manage');
  if v_row.user_id = auth.uid() then perform app.fail('FORBIDDEN', 'You cannot change your own permissions'); end if;
  v_codes := app.validate_delegable_codes(p_codes);
  select jsonb_agg(permission_code order by permission_code) into v_before from public.club_role_permissions where assignment_id = p_assignment_id;
  delete from public.club_role_permissions where assignment_id = p_assignment_id;
  insert into public.club_role_permissions (assignment_id, permission_code, granted_by)
  select p_assignment_id, c, auth.uid() from unnest(v_codes) c;
  perform app.write_audit('moderator.permissions_changed', 'club_role_assignment', p_assignment_id::text, v_row.club_id,
    'Moderator permissions changed', jsonb_build_object('permissions', v_before), jsonb_build_object('permissions', v_codes));
  perform app.notify(array[v_row.user_id], 'club.moderator_changed', 'Your Moderator permissions changed', null,
    '/clubs/' || v_row.club_id::text, 'club', v_row.club_id::text);
end;
$$;

create or replace function public.end_moderator(p_assignment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.club_role_assignments%rowtype;
  v_reason text := app.clean_text(p_reason, 'Reason', 3, 500);
begin
  select * into v_row from public.club_role_assignments where id = p_assignment_id and role = 'moderator' for update;
  if not found or v_row.status = 'ended' then perform app.fail('NOT_FOUND', 'Moderator assignment not found'); end if;
  perform app.require_club_permission(v_row.club_id, 'moderators.manage');
  update public.club_role_assignments set status = 'ended', ended_at = now(), ended_by = auth.uid(), end_reason = v_reason
  where id = p_assignment_id;
  perform app.write_audit('moderator.revoked', 'club_role_assignment', p_assignment_id::text, v_row.club_id,
    'Moderator role ended', null, jsonb_build_object('reason', v_reason));
  perform app.notify(array[v_row.user_id], 'club.moderator_changed', 'Your Moderator role ended', v_reason,
    '/my/clubs', 'club', v_row.club_id::text);
end;
$$;

-- Leadership list. Members see names and roles; managers also see permissions.
create or replace function public.list_club_roles(p_club_id uuid)
returns table (assignment_id uuid, user_id uuid, full_name text, role text, status text, assigned_at timestamptz, permissions text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_manager boolean;
begin
  perform app.require_active();
  v_manager := app.is_platform_admin() or app.has_club_permission(p_club_id, 'moderators.manage');
  if not (v_manager or app.is_active_member(p_club_id) or app.has_any_club_role(p_club_id)) then
    perform app.fail('FORBIDDEN');
  end if;
  return query
  select r.id, r.user_id, p.full_name, r.role, r.status, r.assigned_at,
    case when v_manager then array(select rp.permission_code from public.club_role_permissions rp where rp.assignment_id = r.id order by 1)
    else null end
  from public.club_role_assignments r
  join public.profiles p on p.user_id = r.user_id
  where r.club_id = p_club_id and r.status <> 'ended'
  order by case r.role when 'head' then 0 else 1 end, p.full_name;
end;
$$;

grant execute on function public.appoint_moderator(uuid, uuid, text[]) to authenticated;
grant execute on function public.set_moderator_permissions(uuid, text[]) to authenticated;
grant execute on function public.end_moderator(uuid, text) to authenticated;
grant execute on function public.list_club_roles(uuid) to authenticated;
