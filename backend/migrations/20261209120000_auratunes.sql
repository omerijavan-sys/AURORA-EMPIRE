-- AuraTunes: sign in with Primegram, the track catalogue, a library kept on the account, and play counts.
-- Written to run on top of 20261130150000, 20261130200000, 20261202090000 and 20261203210000. Safe to run twice.
-- Payments are not part of this: unlocks and tips stay on the device until the payments step.

-- ───────────── AuraTunes can sign in with Primegram ─────────────
-- The same function as 20261203210000, with 'auratunes' added to the list.
create or replace function public.connect_approve(p_app text, p_challenge text) returns text
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _code text;
begin
  if _uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in to your Primegram account first';
  end if;
  if p_app is null or p_app not in ('prime-store', 'aurora-studio', 'aurora-ai', 'aurora-chat', 'auratunes') then raise exception 'Unknown app'; end if;
  if p_challenge is null or p_challenge !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'This sign-in link is not complete. Start again from the app.'; end if;
  if public.connect_banned(_uid) then raise exception 'This account is suspended'; end if;
  if not exists (select 1 from public.profiles where user_id = _uid) then raise exception 'Finish setting up your profile first'; end if;
  perform pg_advisory_xact_lock(hashtextextended('connect:' || _uid::text, 0));
  delete from public.connect_codes where created_at < now() - interval '10 minutes';
  if (select count(*) from public.connect_codes where user_id = _uid) >= 10 then
    raise exception 'Too many tries. Wait a few minutes.';
  end if;
  _code := public.connect_b64(extensions.gen_random_bytes(32));
  insert into public.connect_codes (code_hash, user_id, app, challenge, expires_at)
    values (sha256(convert_to(_code, 'UTF8')), _uid, p_app, p_challenge, now() + interval '2 minutes');
  return _code;
end $$;

-- ───────────── The catalogue ─────────────
create table if not exists public.auratunes_tracks (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
  -- the artist's Primegram account, when they have one; their tracks disappear while the account is suspended
  artist_user uuid references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 80),
  artist text not null check (char_length(artist) between 1 and 60),
  verified boolean not null default false,
  genre text not null check (genre in ('Afrobeats', 'Bongo Flava', 'Trap', 'Drill', 'R&B', 'AI Experimental')),
  bpm integer not null check (bpm between 40 and 220),
  music_key text not null check (char_length(music_key) between 1 and 12),
  root smallint not null check (root between 24 and 96),
  mode text not null check (mode in ('min', 'maj')),
  duration_seconds integer not null check (duration_seconds between 10 and 1200),
  price_kes integer not null check (price_kes between 0 and 100000),
  is_ai boolean not null default false,
  featured boolean not null default false,
  blurb text not null default '' check (char_length(blurb) <= 300),
  palette text[] not null check (array_length(palette, 1) = 3
    and palette[1] ~ '^#[0-9A-Fa-f]{6}$' and palette[2] ~ '^#[0-9A-Fa-f]{6}$' and palette[3] ~ '^#[0-9A-Fa-f]{6}$'),
  art text not null check (art in ('rings', 'sun', 'grid', 'waves', 'orbs', 'neural')),
  seed integer not null default 1 check (seed between 1 and 100000),
  status text not null default 'published' check (status in ('draft', 'published', 'hidden')),
  plays bigint not null default 0 check (plays >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists auratunes_tracks_list_idx on public.auratunes_tracks (status, featured desc, created_at desc);

-- My Library: the tracks a person saved
create table if not exists public.auratunes_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null references public.auratunes_tracks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, track_id)
);

-- Plays that were counted, kept for a day to stop one person inflating a count
create table if not exists public.auratunes_plays (
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null references public.auratunes_tracks(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists auratunes_plays_user_idx on public.auratunes_plays (user_id, at);

-- no policies: only the functions below can read or write these
alter table public.auratunes_tracks enable row level security;
alter table public.auratunes_saves enable row level security;
alter table public.auratunes_plays enable row level security;
revoke all on public.auratunes_tracks, public.auratunes_saves, public.auratunes_plays from public, anon, authenticated;

-- The first six tracks, the same as the app's built-in list
insert into public.auratunes_tracks
  (id, title, artist, verified, genre, bpm, music_key, root, mode, duration_seconds, price_kes, is_ai, featured, blurb, palette, art, seed, plays, created_at)
values
  ('midnight-matatu', 'Midnight Matatu', 'Zuri Kamau', true, 'Afrobeats', 104, 'F♯ min', 54, 'min', 188, 150, false, true,
   'Late-night Nairobi energy: rolling log-drum bounce, silky guitar licks and a hook that sticks.',
   array['#DC2626', '#F59E0B', '#FDE68A'], 'sun', 11, 248100, '2026-12-09 09:00+03'),
  ('pwani-sunset', 'Pwani Sunset', 'Baraka Jumaa', true, 'Bongo Flava', 96, 'A min', 57, 'min', 174, 120, false, false,
   'Coastal taarab strings meet a warm Bongo Flava groove.',
   array['#0EA5A4', '#F59E0B', '#FCD34D'], 'waves', 23, 92400, '2026-12-09 08:55+03'),
  ('chrome-mirage', 'Chrome Mirage', 'Kali.ai', false, 'Trap', 140, 'C min', 48, 'min', 161, 200, true, false,
   'AI-generated trap with glassy bells and a 808 that rattles the room.',
   array['#6D28D9', '#EF4444', '#F9A8D4'], 'grid', 37, 311000, '2026-12-09 08:50+03'),
  ('ngong-road-drill', 'Ngong Road Drill', 'OG Kijana', true, 'Drill', 144, 'G♯ min', 44, 'min', 153, 180, false, false,
   'Sliding 808s, ice-cold pads and a menacing bounce.',
   array['#1E293B', '#DC2626', '#FCA5A5'], 'rings', 49, 176800, '2026-12-09 08:45+03'),
  ('velvet-hours', 'Velvet Hours', 'Amara Sol', true, 'R&B', 82, 'D♭ maj', 49, 'maj', 206, 150, false, false,
   'Slow-burn neo-soul keys wrapped in warm tape saturation.',
   array['#BE185D', '#D97706', '#FDBA74'], 'orbs', 61, 64800, '2026-12-09 08:40+03'),
  ('neural-savannah', 'Neural Savannah', 'AURA-9', false, 'AI Experimental', 118, 'E min', 52, 'min', 225, 100, true, false,
   'A neural network dreams of the Mara: granular drums, shifting harmonics.',
   array['#047857', '#F59E0B', '#A7F3D0'], 'neural', 73, 53200, '2026-12-09 08:35+03')
on conflict (id) do nothing;

-- ───────────── Functions ─────────────
-- The person an AuraTunes key belongs to, or null. For the functions below only.
create or replace function public.auratunes_user(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare _uid uuid;
begin
  if p_token is null or length(p_token) > 100 then return null; end if;
  update public.connect_sessions set last_used_at = now()
    where token_hash = sha256(convert_to(p_token, 'UTF8')) and app = 'auratunes' and expires_at > now()
    returning user_id into _uid;
  if _uid is null or public.connect_banned(_uid) then return null; end if;
  return _uid;
end $$;

create or replace function public.auratunes_card(_t public.auratunes_tracks) returns jsonb
language sql immutable as $$
  select jsonb_build_object('id', _t.id, 'title', _t.title, 'artist', _t.artist, 'verified', _t.verified, 'genre', _t.genre,
    'bpm', _t.bpm, 'key', _t.music_key, 'root', _t.root, 'mode', _t.mode, 'duration', _t.duration_seconds,
    'plays', _t.plays, 'priceKes', _t.price_kes, 'isAi', _t.is_ai, 'featured', _t.featured, 'blurb', _t.blurb,
    'palette', to_jsonb(_t.palette), 'art', _t.art, 'seed', _t.seed)
$$;

-- What anyone can browse, signed in or not: published tracks by artists in good standing.
-- p_sort: 'new' (the featured track first, then newest) or 'trending' (most played). 60 at a time.
create or replace function public.auratunes_catalog(p_search text default null, p_genre text default null,
  p_sort text default 'new', p_offset integer default 0) returns jsonb
language sql stable security definer set search_path = public as $$
  with q as (
    select '%' || replace(replace(replace(left(btrim(coalesce(p_search, '')), 60), '\', '\\'), '%', '\%'), '_', '\_') || '%' as like_text
  )
  select coalesce(jsonb_agg(public.auratunes_card(t) order by
      case when p_sort = 'trending' then null else t.featured end desc nulls last,
      case when p_sort = 'trending' then t.plays end desc nulls last,
      t.created_at desc, t.id), '[]'::jsonb)
  from (
    select t.* from public.auratunes_tracks t cross join q
    where t.status = 'published'
      and (t.artist_user is null or not public.connect_banned(t.artist_user))
      and (p_genre is null or t.genre = p_genre)
      and (t.title ilike q.like_text or t.artist ilike q.like_text or t.genre ilike q.like_text)
    order by
      case when p_sort = 'trending' then null else t.featured end desc nulls last,
      case when p_sort = 'trending' then t.plays end desc nulls last,
      t.created_at desc, t.id
    limit 60 offset least(greatest(coalesce(p_offset, 0), 0), 3000)
  ) t
$$;

-- The signed-in person's card and the ids in their library, or null when the key is not working.
create or replace function public.auratunes_me(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.auratunes_user(p_token);
begin
  if _uid is null then return null; end if;
  return (public.connect_card(_uid) - 'developer') || jsonb_build_object('saved', coalesce(
    (select jsonb_agg(s.track_id order by s.created_at desc) from public.auratunes_saves s
      join public.auratunes_tracks t on t.id = s.track_id and t.status = 'published'
      where s.user_id = _uid), '[]'::jsonb));
end $$;

-- Saves a track to the library, or takes it out. Returns whether it is saved now, or null when the key is not working.
create or replace function public.auratunes_save(p_token text, p_track text, p_saved boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.auratunes_user(p_token);
begin
  if _uid is null or p_saved is null then return null; end if;
  if not p_saved then
    delete from public.auratunes_saves where user_id = _uid and track_id = p_track;
    return false;
  end if;
  if not exists (select 1 from public.auratunes_tracks where id = p_track and status = 'published') then
    raise exception 'This track is no longer available';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('auratunes-save:' || _uid::text, 0));
  if not exists (select 1 from public.auratunes_saves where user_id = _uid and track_id = p_track)
     and (select count(*) from public.auratunes_saves where user_id = _uid) >= 2000 then
    raise exception 'Your library is full. Remove a few tracks first.';
  end if;
  insert into public.auratunes_saves (user_id, track_id) values (_uid, p_track) on conflict do nothing;
  return true;
end $$;

-- Counts a play by a signed-in person: once per track every 30 minutes, at most 120 counted plays an hour.
-- Returns the track's play count, or null when the key is not working or the track is not available.
create or replace function public.auratunes_play(p_token text, p_track text) returns bigint
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.auratunes_user(p_token); _plays bigint;
begin
  if _uid is null then return null; end if;
  select plays into _plays from public.auratunes_tracks where id = p_track and status = 'published';
  if _plays is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('auratunes-play:' || _uid::text, 0));
  delete from public.auratunes_plays where user_id = _uid and at < clock_timestamp() - interval '24 hours';
  if exists (select 1 from public.auratunes_plays where user_id = _uid and track_id = p_track and at > clock_timestamp() - interval '30 minutes')
     or (select count(*) from public.auratunes_plays where user_id = _uid and at > clock_timestamp() - interval '1 hour') >= 120 then
    return _plays;
  end if;
  insert into public.auratunes_plays (user_id, track_id, at) values (_uid, p_track, clock_timestamp());
  update public.auratunes_tracks set plays = plays + 1 where id = p_track returning plays into _plays;
  return _plays;
end $$;

create or replace function public.auratunes_sign_out(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from public.connect_sessions where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and app = 'auratunes'
$$;

-- ───────────── Who may call what ─────────────
revoke all on function
  public.auratunes_user(text), public.auratunes_card(public.auratunes_tracks),
  public.auratunes_catalog(text, text, text, integer), public.auratunes_me(text),
  public.auratunes_save(text, text, boolean), public.auratunes_play(text, text), public.auratunes_sign_out(text)
from public, anon, authenticated;
-- AuraTunes has no Primegram session: it sends the key from connect_exchange, or nothing
grant execute on function
  public.auratunes_catalog(text, text, text, integer), public.auratunes_me(text),
  public.auratunes_save(text, text, boolean), public.auratunes_play(text, text), public.auratunes_sign_out(text)
to anon, authenticated;
