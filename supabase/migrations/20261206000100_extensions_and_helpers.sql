-- CCMGS foundation: extensions, private schema and shared helpers.
-- Owner: Shamme. Applies first.

create schema if not exists extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Private schema for helper functions. It is NOT exposed through the Data API,
-- but RLS policies run as the calling role, so the roles need USAGE + EXECUTE.
create schema if not exists app;
grant usage on schema app to anon, authenticated, service_role;
alter default privileges in schema app grant execute on functions to anon, authenticated, service_role;

-- Functions are callable by RPC only when a migration grants it explicitly.
-- 1) Remove PostgreSQL's global default EXECUTE for PUBLIC on new functions.
alter default privileges revoke execute on functions from public;
-- 2) Remove Supabase's schema-level default grants on new functions in public.
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- Keeps updated_at current on every UPDATE.
create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Raise a stable error code that the app maps to a friendly message.
create or replace function app.fail(p_code text, p_detail text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_code using errcode = 'P0001', detail = coalesce(p_detail, '');
end;
$$;

-- Trims a text value and checks its length. Returns the trimmed value.
create or replace function app.clean_text(p_value text, p_field text, p_min int, p_max int)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v text := nullif(btrim(coalesce(p_value, '')), '');
begin
  if v is null then
    if p_min > 0 then
      perform app.fail('VALIDATION', p_field || ' is required');
    end if;
    return null;
  end if;
  if char_length(v) < p_min or char_length(v) > p_max then
    perform app.fail('VALIDATION', format('%s must be %s-%s characters', p_field, p_min, p_max));
  end if;
  return v;
end;
$$;
