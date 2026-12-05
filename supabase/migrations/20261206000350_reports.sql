-- Reports and KPIs computed from live data, plus permission-checked CSV exports. Owner: Zaffar.
-- Every number here is a query over real tables; nothing is stored or hardcoded.

create or replace function public.platform_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_admin();
  return jsonb_build_object(
    'accounts', (select coalesce(jsonb_object_agg(account_status, n), '{}') from (select account_status, count(*) n from public.profiles group by 1) x),
    'clubs', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.clubs group by 1) x),
    'active_memberships', (select count(*) from public.club_memberships where status = 'active'),
    'events', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.events group by 1) x),
    'registrations_confirmed', (select count(*) from public.event_registrations where status = 'confirmed'),
    'attendance', (select count(*) from public.event_attendance),
    'certificates_valid', (select count(*) from public.certificates where status = 'valid'),
    'certificates_revoked', (select count(*) from public.certificates where status = 'revoked'),
    'open_chat_reports', (select count(*) from public.chat_message_reports where status = 'open'),
    'email_pending', (select count(*) from public.email_outbox where status in ('pending', 'failed', 'sending')),
    'email_dead', (select count(*) from public.email_outbox where status = 'dead'),
    'clubs_table', (
      select coalesce(jsonb_agg(row_to_json(t) order by t.name), '[]') from (
        select c.id, c.name::text as name, c.status,
          (select count(*) from public.club_memberships m where m.club_id = c.id and m.status = 'active') as members,
          (select count(*) from public.events e where e.club_id = c.id and e.status in ('published', 'completed')) as events,
          (select count(*) from public.event_attendance a join public.events e on e.id = a.event_id where e.club_id = c.id) as attendance,
          (select count(*) from public.certificates ce join public.events e on e.id = ce.event_id where e.club_id = c.id and ce.status = 'valid') as certificates
        from public.clubs c
      ) t
    )
  );
end;
$$;

-- Club report with documented KPIs (see docs/metrics.md for the definitions).
create or replace function public.club_report(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_decided int;
  v_approved int;
  v_old_members int;
  v_old_retained int;
  v_capacity_sum numeric;
  v_confirmed_capped numeric;
  v_confirmed int;
  v_attended int;
  v_eligible int;
  v_issued int;
begin
  if not (app.is_platform_admin() or app.has_club_permission(p_club_id, 'reports.view')) then perform app.fail('FORBIDDEN'); end if;

  select count(*) filter (where status in ('approved', 'rejected')), count(*) filter (where status = 'approved')
  into v_decided, v_approved from public.membership_applications where club_id = p_club_id;

  select count(*), count(*) filter (where status = 'active')
  into v_old_members, v_old_retained from public.club_memberships where club_id = p_club_id and joined_at <= now() - interval '90 days';

  select coalesce(sum(e.capacity), 0), coalesce(sum(least(r.n, e.capacity)), 0)
  into v_capacity_sum, v_confirmed_capped
  from public.events e
  left join lateral (select count(*) n from public.event_registrations r where r.event_id = e.id and r.status = 'confirmed') r on true
  where e.club_id = p_club_id and e.status in ('published', 'completed') and e.capacity is not null;

  select count(*) into v_confirmed from public.event_registrations r join public.events e on e.id = r.event_id
  where e.club_id = p_club_id and e.status = 'completed' and r.status = 'confirmed';
  select count(*) into v_attended from public.event_attendance a join public.events e on e.id = a.event_id
  where e.club_id = p_club_id and e.status = 'completed';
  select count(*) into v_eligible from public.event_attendance a join public.events e on e.id = a.event_id
  where e.club_id = p_club_id and e.status = 'completed' and e.certificates_enabled;
  select count(*) into v_issued from public.certificates c join public.events e on e.id = c.event_id
  where e.club_id = p_club_id and c.status = 'valid';

  return jsonb_build_object(
    'members_active', (select count(*) from public.club_memberships where club_id = p_club_id and status = 'active'),
    'members_suspended', (select count(*) from public.club_memberships where club_id = p_club_id and status = 'suspended'),
    'members_joined_30d', (select count(*) from public.club_memberships where club_id = p_club_id and joined_at > now() - interval '30 days'),
    'applications', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.membership_applications where club_id = p_club_id group by 1) x),
    'events', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.events where club_id = p_club_id group by 1) x),
    'tasks', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.tasks where club_id = p_club_id group by 1) x),
    'meetings_completed', (select count(*) from public.club_meetings where club_id = p_club_id and status = 'completed'),
    'kpi', jsonb_build_object(
      'approval_rate', case when v_decided > 0 then round(100.0 * v_approved / v_decided, 1) end,
      'retention_90d', case when v_old_members > 0 then round(100.0 * v_old_retained / v_old_members, 1) end,
      'fill_rate', case when v_capacity_sum > 0 then round(100.0 * v_confirmed_capped / v_capacity_sum, 1) end,
      'attendance_rate', case when v_confirmed > 0 then round(100.0 * v_attended / v_confirmed, 1) end,
      'certificate_issue_rate', case when v_eligible > 0 then round(100.0 * v_issued / v_eligible, 1) end
    ),
    'events_table', (
      select coalesce(jsonb_agg(row_to_json(t) order by t.starts_at desc), '[]') from (
        select e.id, e.title, e.status, e.starts_at, e.capacity,
          (select count(*) from public.event_registrations r where r.event_id = e.id and r.status = 'confirmed') as confirmed,
          (select count(*) from public.event_registrations r where r.event_id = e.id and r.status = 'waitlisted') as waitlisted,
          (select count(*) from public.event_attendance a where a.event_id = e.id) as attended,
          (select round(avg(f.rating), 2) from public.event_feedback f where f.event_id = e.id) as avg_rating
        from public.events e where e.club_id = p_club_id
        order by e.starts_at desc limit 50
      ) t
    )
  );
end;
$$;

-- CSV export rows. Each export is permission-checked and audited.
create or replace function public.export_rows(p_kind text, p_id uuid)
returns setof jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club uuid;
begin
  perform app.require_active();
  if p_kind in ('club_members', 'club_events') then
    v_club := p_id;
    if not (app.is_platform_admin() or app.has_club_permission(v_club, 'reports.view')) then perform app.fail('FORBIDDEN'); end if;
  elsif p_kind in ('event_participants', 'event_certificates') then
    select club_id into v_club from public.events where id = p_id;
    if v_club is null or not (app.is_platform_admin() or app.has_club_permission(v_club, 'reports.view')) then perform app.fail('FORBIDDEN'); end if;
  else
    perform app.fail('VALIDATION', 'Unknown export');
  end if;
  perform app.write_audit('report.exported', 'export', p_kind, v_club, 'Exported ' || p_kind);

  if p_kind = 'club_members' then
    return query select jsonb_build_object('name', p.full_name, 'student_id', p.student_id, 'department', p.department, 'batch', p.batch,
      'status', m.status, 'joined_at', m.joined_at, 'valid_until', m.valid_until)
    from public.club_memberships m join public.profiles p on p.user_id = m.user_id
    where m.club_id = p_id and m.status in ('active', 'suspended') order by p.full_name;
  elsif p_kind = 'club_events' then
    return query select jsonb_build_object('title', e.title, 'status', e.status, 'starts_at', e.starts_at, 'capacity', e.capacity,
      'confirmed', (select count(*) from public.event_registrations r where r.event_id = e.id and r.status = 'confirmed'),
      'attended', (select count(*) from public.event_attendance a where a.event_id = e.id))
    from public.events e where e.club_id = p_id order by e.starts_at desc;
  elsif p_kind = 'event_participants' then
    return query select jsonb_build_object('name', p.full_name, 'student_id', p.student_id, 'status', r.status,
      'registered_at', r.registered_at, 'checked_in_at', a.checked_in_at, 'check_in_method', a.method)
    from public.event_registrations r join public.profiles p on p.user_id = r.user_id
    left join public.event_attendance a on a.registration_id = r.id
    where r.event_id = p_id order by r.registered_at;
  else
    return query select jsonb_build_object('certificate_no', c.certificate_no, 'name', c.recipient_name_snapshot, 'status', c.status,
      'issued_at', c.issued_at, 'revoked_at', c.revoked_at)
    from public.certificates c where c.event_id = p_id order by c.certificate_no;
  end if;
end;
$$;

grant execute on function public.platform_report() to authenticated;
grant execute on function public.club_report(uuid) to authenticated;
grant execute on function public.export_rows(text, uuid) to authenticated;
