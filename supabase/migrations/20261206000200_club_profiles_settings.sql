-- Club profile and settings (editable by the Club Head), logo storage, public directory.
-- Owner: Abdulla. Builds on Shamme's clubs and permission helpers.

create table public.club_profiles (
  club_id uuid primary key references public.clubs (id) on delete restrict,
  tagline text check (tagline is null or char_length(tagline) <= 160),
  description text check (description is null or char_length(description) <= 5000),
  mission text check (mission is null or char_length(mission) <= 2000),
  contact_email extensions.citext check (contact_email is null or contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  logo_path text check (logo_path is null or char_length(logo_path) <= 300),
  social_links jsonb not null default '[]'::jsonb check (jsonb_typeof(social_links) = 'array' and jsonb_array_length(social_links) <= 6),
  updated_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now()
);

create table public.club_settings (
  club_id uuid primary key references public.clubs (id) on delete restrict,
  membership_term_months smallint check (membership_term_months is null or membership_term_months between 1 and 60),
  recruitment_open boolean not null default true,
  recruitment_opens_at timestamptz,
  recruitment_closes_at timestamptz,
  application_questions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(application_questions) = 'array' and jsonb_array_length(application_questions) <= 10),
  directory_visibility text not null default 'members' check (directory_visibility in ('members', 'leadership')),
  updated_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default now(),
  check (recruitment_closes_at is null or recruitment_opens_at is null or recruitment_closes_at > recruitment_opens_at)
);

create trigger club_profiles_updated_at before update on public.club_profiles for each row execute function app.set_updated_at();
create trigger club_settings_updated_at before update on public.club_settings for each row execute function app.set_updated_at();

-- Every club gets a profile and settings row automatically.
create or replace function app.create_club_profile_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.club_profiles (club_id) values (new.id) on conflict do nothing;
  insert into public.club_settings (club_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger clubs_create_profile_rows after insert on public.clubs
for each row execute function app.create_club_profile_rows();

insert into public.club_profiles (club_id) select id from public.clubs on conflict do nothing;
insert into public.club_settings (club_id) select id from public.clubs on conflict do nothing;

alter table public.club_profiles enable row level security;
alter table public.club_settings enable row level security;

create policy club_profiles_select on public.club_profiles
for select to authenticated
using (exists (select 1 from public.clubs c where c.id = club_id));  -- clubs RLS decides visibility

create policy club_settings_select on public.club_settings
for select to authenticated
using (app.is_platform_admin() or app.has_any_club_role(club_id));

revoke insert, update, delete on public.club_profiles, public.club_settings from anon, authenticated;

-- ---------- functions ----------

create or replace function public.update_club_profile(
  p_club_id uuid,
  p_tagline text,
  p_description text,
  p_mission text,
  p_contact_email text,
  p_social_links jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link jsonb;
begin
  perform app.require_club_permission(p_club_id, 'club.profile.edit');
  if p_social_links is null or jsonb_typeof(p_social_links) <> 'array' or jsonb_array_length(p_social_links) > 6 then
    perform app.fail('VALIDATION', 'Up to 6 links are allowed');
  end if;
  for v_link in select * from jsonb_array_elements(p_social_links) loop
    if coalesce(v_link ->> 'url', '') !~ '^https://[^\s]{3,300}$' or char_length(coalesce(v_link ->> 'label', '')) not between 1 and 40 then
      perform app.fail('VALIDATION', 'Each link needs a label and an https:// address');
    end if;
  end loop;
  if nullif(btrim(p_contact_email), '') is not null and btrim(p_contact_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform app.fail('VALIDATION', 'Contact email is not valid');
  end if;
  update public.club_profiles set
    tagline = app.clean_text(p_tagline, 'Tagline', 0, 160),
    description = app.clean_text(p_description, 'Description', 0, 5000),
    mission = app.clean_text(p_mission, 'Mission', 0, 2000),
    contact_email = nullif(lower(btrim(p_contact_email)), ''),
    social_links = p_social_links,
    updated_by = auth.uid()
  where club_id = p_club_id;
  perform app.write_audit('club.profile_updated', 'club', p_club_id::text, p_club_id, 'Club profile updated');
end;
$$;

create or replace function public.set_club_logo(p_club_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_club_permission(p_club_id, 'club.profile.edit');
  if p_path is not null and split_part(p_path, '/', 1) <> p_club_id::text then
    perform app.fail('VALIDATION', 'Logo must be stored in the club folder');
  end if;
  update public.club_profiles set logo_path = p_path, updated_by = auth.uid() where club_id = p_club_id;
end;
$$;

create or replace function public.update_club_settings(
  p_club_id uuid,
  p_membership_term_months int,
  p_recruitment_open boolean,
  p_recruitment_opens_at timestamptz,
  p_recruitment_closes_at timestamptz,
  p_application_questions jsonb,
  p_directory_visibility text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q jsonb;
  v_ids text[] := '{}';
begin
  perform app.require_club_permission(p_club_id, 'club.profile.edit');
  if p_application_questions is null or jsonb_typeof(p_application_questions) <> 'array'
     or jsonb_array_length(p_application_questions) > 10 then
    perform app.fail('VALIDATION', 'Up to 10 application questions are allowed');
  end if;
  for v_q in select * from jsonb_array_elements(p_application_questions) loop
    if coalesce(v_q ->> 'id', '') !~ '^[a-z0-9_]{1,30}$'
       or char_length(coalesce(v_q ->> 'label', '')) not between 3 and 200
       or coalesce(v_q ->> 'type', '') not in ('short_text', 'long_text')
       or jsonb_typeof(v_q -> 'required') is distinct from 'boolean' then
      perform app.fail('VALIDATION', 'Each question needs an id, a label (3-200 chars), a type and a required flag');
    end if;
    if (v_q ->> 'id') = any (v_ids) then
      perform app.fail('VALIDATION', 'Question ids must be unique');
    end if;
    v_ids := v_ids || (v_q ->> 'id');
  end loop;
  if p_directory_visibility not in ('members', 'leadership') then
    perform app.fail('VALIDATION', 'Unknown directory visibility');
  end if;
  if p_recruitment_opens_at is not null and p_recruitment_closes_at is not null
     and p_recruitment_closes_at <= p_recruitment_opens_at then
    perform app.fail('VALIDATION', 'Recruitment must close after it opens');
  end if;
  if p_membership_term_months is not null and p_membership_term_months not between 1 and 60 then
    perform app.fail('VALIDATION', 'Membership term must be 1-60 months');
  end if;
  update public.club_settings set
    membership_term_months = p_membership_term_months,
    recruitment_open = coalesce(p_recruitment_open, true),
    recruitment_opens_at = p_recruitment_opens_at,
    recruitment_closes_at = p_recruitment_closes_at,
    application_questions = p_application_questions,
    directory_visibility = p_directory_visibility,
    updated_by = auth.uid()
  where club_id = p_club_id;
  perform app.write_audit('club.settings_updated', 'club', p_club_id::text, p_club_id, 'Club settings updated');
end;
$$;

create or replace function app.recruitment_is_open(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.club_settings s join public.clubs c on c.id = s.club_id
    where s.club_id = p_club_id and c.status = 'active' and s.recruitment_open
      and (s.recruitment_opens_at is null or now() >= s.recruitment_opens_at)
      and (s.recruitment_closes_at is null or now() < s.recruitment_closes_at)
  );
$$;

grant execute on function public.update_club_profile(uuid, text, text, text, text, jsonb) to authenticated;
grant execute on function public.set_club_logo(uuid, text) to authenticated;
grant execute on function public.update_club_settings(uuid, int, boolean, timestamptz, timestamptz, jsonb, text) to authenticated;

-- ---------- logo storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('club-logos', 'club-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy club_logos_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'club-logos'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and app.has_club_permission(((storage.foldername(name))[1])::uuid, 'club.profile.edit')
);

create policy club_logos_update on storage.objects
for update to authenticated
using (
  bucket_id = 'club-logos'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and app.has_club_permission(((storage.foldername(name))[1])::uuid, 'club.profile.edit')
);

create policy club_logos_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'club-logos'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and app.has_club_permission(((storage.foldername(name))[1])::uuid, 'club.profile.edit')
);
