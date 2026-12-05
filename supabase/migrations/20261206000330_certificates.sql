-- Event certificates: issue, revoke, reissue, public verification. Owner: Zaffar.

create sequence public.certificate_no_seq;

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  certificate_no text not null unique,
  verification_code text not null unique check (verification_code ~ '^[0-9a-f]{32}$'),
  event_id uuid not null references public.events (id) on delete restrict,
  user_id uuid not null references public.profiles (user_id) on delete restrict,
  attendance_id uuid not null references public.event_attendance (id) on delete restrict,
  status text not null default 'valid' check (status in ('valid', 'revoked', 'superseded')),
  recipient_name_snapshot text not null,
  event_title_snapshot text not null,
  club_name_snapshot text not null,
  event_date_snapshot date not null,
  issued_by uuid not null references public.profiles (user_id),
  issued_at timestamptz not null default now(),
  revoked_by uuid references public.profiles (user_id),
  revoked_at timestamptz,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) <= 500),
  replaces_certificate_id uuid unique references public.certificates (id),
  check ((status = 'revoked') = (revoked_at is not null))
);
create unique index certificates_one_valid on public.certificates (event_id, user_id) where status = 'valid';
create index certificates_user_idx on public.certificates (user_id, issued_at desc);
create index certificates_event_idx on public.certificates (event_id);

alter table public.certificates enable row level security;

create policy certificates_select on public.certificates
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (select 1 from public.events e where e.id = event_id and (app.is_platform_admin() or app.has_club_permission(e.club_id, 'certificates.manage')))
);
revoke insert, update, delete on public.certificates from anon, authenticated;
revoke all on sequence public.certificate_no_seq from anon, authenticated;

create or replace function app.new_certificate(p_attendance_id uuid, p_replaces uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.certificates (certificate_no, verification_code, event_id, user_id, attendance_id,
    recipient_name_snapshot, event_title_snapshot, club_name_snapshot, event_date_snapshot, issued_by, replaces_certificate_id)
  select 'CCMGS-' || to_char(now() at time zone 'Asia/Dhaka', 'YYYY') || '-' || lpad(nextval('public.certificate_no_seq')::text, 6, '0'),
    encode(extensions.gen_random_bytes(16), 'hex'),
    a.event_id, a.user_id, a.id, coalesce(p.full_name, 'Student'), e.title, c.name::text,
    (e.starts_at at time zone 'Asia/Dhaka')::date, auth.uid(), p_replaces
  from public.event_attendance a
  join public.events e on e.id = a.event_id
  join public.clubs c on c.id = e.club_id
  join public.profiles p on p.user_id = a.user_id
  where a.id = p_attendance_id
  on conflict (event_id, user_id) where status = 'valid' do nothing
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function app.new_certificate(uuid, uuid) from anon, authenticated, public;

-- Issues certificates to every attendee who does not have a valid one yet.
-- Safe to run twice: the partial unique index makes it idempotent.
create or replace function public.issue_certificates(p_event_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.events%rowtype;
  v_att record;
  v_new uuid;
  v_count int := 0;
  v_recipients uuid[] := '{}';
begin
  select * into e from public.events where id = p_event_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  perform app.require_club_permission(e.club_id, 'certificates.manage');
  if e.status <> 'completed' then perform app.fail('INVALID_STATE', 'Complete the event before issuing certificates'); end if;
  if not e.certificates_enabled then perform app.fail('INVALID_STATE', 'Certificates are not enabled for this event'); end if;
  for v_att in
    select a.id, a.user_id from public.event_attendance a
    where a.event_id = p_event_id
      and not exists (select 1 from public.certificates c where c.event_id = p_event_id and c.user_id = a.user_id and c.status = 'valid')
  loop
    v_new := app.new_certificate(v_att.id, null);
    if v_new is not null then
      v_count := v_count + 1;
      v_recipients := v_recipients || v_att.user_id;
    end if;
  end loop;
  if v_count > 0 then
    perform app.write_audit('certificate.issued', 'event', p_event_id::text, e.club_id, format('Issued %s certificates for %s', v_count, left(e.title, 80)));
    perform app.notify(v_recipients, 'certificate.issued', 'Your certificate is ready: ' || left(e.title, 100), null,
      '/my/certificates', 'event', p_event_id::text);
  end if;
  return v_count;
end;
$$;

create or replace function app.require_certificate_manager(p_certificate_id uuid)
returns public.certificates
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.certificates%rowtype;
  v_club uuid;
begin
  select * into v from public.certificates where id = p_certificate_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  select club_id into v_club from public.events where id = v.event_id;
  if not (app.is_platform_admin() or app.has_club_permission(v_club, 'certificates.manage')) then perform app.fail('FORBIDDEN'); end if;
  if v.status <> 'valid' then perform app.fail('INVALID_STATE', 'Only valid certificates can be changed'); end if;
  return v;
end;
$$;
revoke execute on function app.require_certificate_manager(uuid) from anon, authenticated, public;

create or replace function public.revoke_certificate(p_certificate_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.certificates%rowtype := app.require_certificate_manager(p_certificate_id);
  v_reason text := app.clean_text(p_reason, 'Reason', 3, 500);
begin
  update public.certificates set status = 'revoked', revoked_at = now(), revoked_by = auth.uid(), revoke_reason = v_reason
  where id = p_certificate_id;
  perform app.write_audit('certificate.revoked', 'certificate', p_certificate_id::text,
    (select club_id from public.events where id = v.event_id), 'Revoked certificate ' || v.certificate_no, null, jsonb_build_object('reason', v_reason));
  perform app.notify(array[v.user_id], 'certificate.revoked', 'A certificate was revoked: ' || v.certificate_no, null,
    '/my/certificates', 'certificate', p_certificate_id::text);
end;
$$;

-- Replaces a certificate (e.g. after a name correction): old one becomes superseded.
create or replace function public.reissue_certificate(p_certificate_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.certificates%rowtype := app.require_certificate_manager(p_certificate_id);
  v_reason text := app.clean_text(p_reason, 'Reason', 3, 500);
  v_new uuid;
begin
  update public.certificates set status = 'superseded' where id = p_certificate_id;
  v_new := app.new_certificate(v.attendance_id, p_certificate_id);
  perform app.write_audit('certificate.reissued', 'certificate', v_new::text,
    (select club_id from public.events where id = v.event_id), 'Reissued certificate ' || v.certificate_no,
    jsonb_build_object('old_id', p_certificate_id), jsonb_build_object('reason', v_reason));
  perform app.notify(array[v.user_id], 'certificate.issued', 'Your certificate was reissued', null, '/my/certificates', 'certificate', v_new::text);
  return v_new;
end;
$$;

-- Public verification: anyone with the code sees only what proves the certificate.
create or replace function public.verify_certificate(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', c.status,
    'certificate_no', c.certificate_no,
    'recipient_name', c.recipient_name_snapshot,
    'event_title', c.event_title_snapshot,
    'club_name', c.club_name_snapshot,
    'event_date', c.event_date_snapshot,
    'issued_at', c.issued_at,
    'revoked_at', c.revoked_at
  )
  from public.certificates c
  where c.verification_code = lower(btrim(p_code)) and lower(btrim(p_code)) ~ '^[0-9a-f]{32}$';
$$;

-- Data for the PDF, for the holder or a certificate manager.
create or replace function public.get_certificate_document(p_certificate_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.certificates%rowtype;
  v_club uuid;
begin
  select * into v from public.certificates where id = p_certificate_id;
  if not found then perform app.fail('NOT_FOUND'); end if;
  select club_id into v_club from public.events where id = v.event_id;
  if not (v.user_id = auth.uid() or app.is_platform_admin() or app.has_club_permission(v_club, 'certificates.manage')) then
    perform app.fail('NOT_FOUND');
  end if;
  return jsonb_build_object(
    'certificate_no', v.certificate_no, 'verification_code', v.verification_code, 'status', v.status,
    'recipient_name', v.recipient_name_snapshot, 'event_title', v.event_title_snapshot,
    'club_name', v.club_name_snapshot, 'event_date', v.event_date_snapshot, 'issued_at', v.issued_at
  );
end;
$$;

grant execute on function public.issue_certificates(uuid) to authenticated;
grant execute on function public.revoke_certificate(uuid, text) to authenticated;
grant execute on function public.reissue_certificate(uuid, text) to authenticated;
grant execute on function public.verify_certificate(text) to anon, authenticated;
grant execute on function public.get_certificate_document(uuid) to authenticated;
