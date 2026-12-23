-- Translated dialogue for Auri's voice dubbing of public-domain films, so each film is translated once per language, not once per viewer.
-- Only the film-dub function (service role) reads or writes it: row-level security is on with no policies.
create table if not exists public.auri_film_dub (
  item text not null,
  file text not null,
  lang text not null,
  part int not null,
  parts int not null,
  lines jsonb not null,
  made_at timestamptz not null default now(),
  primary key (item, file, lang, part)
);
create index if not exists auri_film_dub_made_at on public.auri_film_dub (made_at);
alter table public.auri_film_dub enable row level security;
revoke all on public.auri_film_dub from anon, authenticated;
