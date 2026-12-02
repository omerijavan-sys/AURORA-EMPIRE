create schema auth; create schema extensions; create extension pgcrypto schema extensions;
create table auth.users (id uuid primary key, is_anonymous boolean not null default false);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema public, auth, extensions to anon, authenticated;
-- Supabase's defaults: new tables and functions are open to the API roles unless locked down
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create type public.app_role as enum ('admin','moderator','user');
create table public.user_roles (user_id uuid, role public.app_role, unique (user_id, role));
alter table public.user_roles enable row level security;
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;
create table public.profiles (user_id uuid primary key references auth.users(id) on delete cascade, display_name text, username text, avatar_url text, is_verified boolean default false);
alter table public.profiles enable row level security;
create table public.user_bans (user_id uuid primary key references auth.users(id) on delete cascade, expires_at timestamptz);
alter table public.user_bans enable row level security;
create table public.security_audit_log (id serial, user_id uuid, category text, event text, details jsonb);
alter table public.security_audit_log enable row level security;
create table public.music_tracks (id uuid primary key default gen_random_uuid(), user_id uuid not null, title text not null, artist text, audio_url text not null, cover_url text, duration int, plays int not null default 0, created_at timestamptz not null default now());
alter table public.music_tracks enable row level security;
create policy "read" on public.music_tracks for select using (true);
create policy "add own" on public.music_tracks for insert to authenticated with check (user_id = auth.uid());
create policy "delete own" on public.music_tracks for delete to authenticated using (user_id = auth.uid());
create function public.music_play(_id uuid) returns void language sql security definer set search_path = public as $$ update music_tracks set plays = plays + 1 where id = _id $$;
