-- Auri Micro Drama: what each person liked, saved, watched and follows; the shared list cache; the blocklist; reports.
-- People's rows hold only video ids. Titles and pictures come fresh from YouTube, whose terms don't allow keeping them for long.

create table if not exists public.auri_shorts_marks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  kind text not null check (kind in ('like', 'save')),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, video_id)
);
create table if not exists public.auri_shorts_history (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  position_seconds integer not null default 0 check (position_seconds >= 0),
  finished boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, video_id)
);
create index if not exists auri_shorts_history_recent on public.auri_shorts_history (user_id, updated_at desc);
create table if not exists public.auri_shorts_follows (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category text not null check (char_length(category) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (user_id, category)
);
alter table public.auri_shorts_marks enable row level security;
alter table public.auri_shorts_history enable row level security;
alter table public.auri_shorts_follows enable row level security;
create policy "own marks" on public.auri_shorts_marks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own history" on public.auri_shorts_history for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own follows" on public.auri_shorts_follows for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.auri_shorts_marks, public.auri_shorts_history, public.auri_shorts_follows from anon;
grant select, insert, update, delete on public.auri_shorts_marks, public.auri_shorts_history, public.auri_shorts_follows to authenticated;

-- Everything below is only for the drama-shorts function and the dashboard: row-level security is on with no policies.
create table if not exists public.auri_shorts_cache (
  key text primary key check (char_length(key) <= 200),
  videos jsonb not null default '[]'::jsonb,
  fetched_at timestamptz,
  claimed_at timestamptz
);
create table if not exists public.auri_shorts_usage (
  day date primary key,
  searches integer not null default 0
);
-- To remove a video or a whole channel from Micro Drama, add a row: its video id (11 characters) or channel id (starts with UC).
create table if not exists public.auri_shorts_blocklist (
  id text primary key check (id ~ '^([A-Za-z0-9_-]{11}|UC[A-Za-z0-9_-]{22})$'),
  reason text,
  created_at timestamptz not null default now()
);
create table if not exists public.auri_shorts_reports (
  id bigint generated always as identity primary key,
  video_id text not null,
  channel_id text,
  title text,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table public.auri_shorts_cache enable row level security;
alter table public.auri_shorts_usage enable row level security;
alter table public.auri_shorts_blocklist enable row level security;
alter table public.auri_shorts_reports enable row level security;
revoke all on public.auri_shorts_cache, public.auri_shorts_usage, public.auri_shorts_blocklist, public.auri_shorts_reports from anon, authenticated;
grant all on public.auri_shorts_cache, public.auri_shorts_usage, public.auri_shorts_blocklist, public.auri_shorts_reports to service_role;

-- Lets one visitor at a time fetch a list, and counts YouTube searches per day (YouTube's day starts at midnight Pacific time).
create or replace function public.auri_shorts_claim(k text, cap integer) returns text
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.auri_shorts_cache as c (key, claimed_at) values (k, now())
    on conflict (key) do update set claimed_at = now() where c.claimed_at is null or c.claimed_at < now() - interval '1 minute';
  if not found then return 'busy'; end if;
  insert into public.auri_shorts_usage as u (day, searches) values ((now() at time zone 'America/Los_Angeles')::date, 1)
    on conflict (day) do update set searches = u.searches + 1 where u.searches < cap;
  if not found then
    update public.auri_shorts_cache set claimed_at = null where key = k;
    return 'spent';
  end if;
  return 'yes';
end $$;
revoke all on function public.auri_shorts_claim(text, integer) from public, anon, authenticated;
grant execute on function public.auri_shorts_claim(text, integer) to service_role;
