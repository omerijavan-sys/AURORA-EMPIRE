-- Just enough of Supabase and Primegram for the store's two migrations' publishing parts.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.user_roles (user_id uuid, role text);
create function public.has_role(u uuid, r text) returns boolean language sql stable security definer as $$ select exists(select 1 from public.user_roles where user_id=u and role=r) $$;
create function public.connect_user(t text) returns uuid language sql stable as $$ select nullif(t, '')::uuid $$;
create schema storage;
create table storage.objects (bucket_id text, name text, metadata jsonb);
create table public.store_developers (user_id uuid primary key, developer_name text, contact_email text, website text, status text);
create table if not exists public.store_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  app_name text not null check (char_length(app_name) between 2 and 40),
  summary text not null check (char_length(summary) between 10 and 100),
  about text not null check (char_length(about) between 40 and 1500),
  category text not null check (category in ('Games', 'Social', 'Photo and video', 'Productivity', 'Utilities', 'Music', 'Education', 'Personalisation', 'Sports', 'Other')),
  version text not null check (version ~ '^[0-9]{1,4}(\.[0-9]{1,4}){0,3}$'),
  package_name text check (package_name ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$' and char_length(package_name) <= 150),
  privacy_url text not null check (char_length(privacy_url) <= 200),
  data_note text not null check (char_length(data_note) between 10 and 500),
  file_path text not null,
  file_bytes bigint,
  claimed_sha256 text check (claimed_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected', 'withdrawn')),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  agreed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists store_submissions_user_idx on public.store_submissions (user_id, created_at desc);
alter table public.store_submissions enable row level security;
revoke all on public.store_submissions from public, anon, authenticated;

