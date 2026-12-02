-- Aurora Cinema: per-user watchlist, playback progress and collections.

create table if not exists public.watchlist (
  user_id uuid not null references auth.users (id) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null,
  snapshot jsonb not null,
  added_at timestamptz not null default now(),
  primary key (user_id, media_type, tmdb_id)
);

create table if not exists public.watch_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null,
  snapshot jsonb not null,
  position_seconds integer not null default 0 check (position_seconds >= 0),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  label text,
  updated_at timestamptz not null default now(),
  primary key (user_id, media_type, tmdb_id)
);

create table if not exists public.collections (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists collections_user_idx on public.collections (user_id);
create index if not exists watch_progress_recent_idx on public.watch_progress (user_id, updated_at desc);

alter table public.watchlist enable row level security;
alter table public.watch_progress enable row level security;
alter table public.collections enable row level security;

create policy "own watchlist" on public.watchlist for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own progress" on public.watch_progress for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own collections" on public.collections for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
