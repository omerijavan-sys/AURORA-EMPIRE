-- A stand-in for the parts of Supabase and Primegram X that Aurora AI's migrations use, so they can be tested on plain Postgres.
create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, raw_user_meta_data jsonb default '{}'::jsonb);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
grant usage on schema public, auth, storage to anon, authenticated, service_role;
create table if not exists public.user_roles (user_id uuid, role text);
create or replace function public.has_role(p_uid uuid, p_role text) returns boolean language sql stable as $$ select exists (select 1 from public.user_roles where user_id = p_uid and role = p_role) $$;
create table if not exists public.bans (user_id uuid primary key);
create or replace function public.connect_banned(p_uid uuid) returns boolean language sql stable as $$ select exists (select 1 from public.bans where user_id = p_uid) $$;
create table if not exists public.profiles (id uuid primary key, username text, display_name text, avatar_url text);
