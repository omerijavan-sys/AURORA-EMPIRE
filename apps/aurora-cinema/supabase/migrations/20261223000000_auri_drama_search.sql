-- Remembers official YouTube episode searches for Auri's Drama section, so each episode is searched once, not once per viewer.
-- Only the drama-search function (service role) reads or writes it: row-level security is on with no policies.
create table if not exists public.auri_drama_search (
  query text primary key check (char_length(query) between 3 and 150),
  videos jsonb not null default '[]'::jsonb,
  fetched_at timestamptz not null default now()
);
alter table public.auri_drama_search enable row level security;
revoke all on public.auri_drama_search from anon, authenticated;
