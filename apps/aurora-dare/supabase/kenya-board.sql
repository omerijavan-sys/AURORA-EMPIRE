-- Aurora Dare: the Kenya-wide board.
-- NOT applied anywhere yet. Run it once in the Supabase SQL editor, then set
-- NEXT_PUBLIC_KENYA_BOARD=on and build the game again.
--
-- Phones can only call the two functions below. They cannot read or write the table itself.

create table if not exists public.aurora_dare_board (
  device uuid primary key,
  name text not null check (char_length(name) between 1 and 14),
  dares integer not null default 0 check (dares between 0 and 100000),
  points integer not null default 0 check (points between 0 and 300000),
  refused integer not null default 0 check (refused between 0 and 100000),
  hidden boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.aurora_dare_board enable row level security;
revoke all on public.aurora_dare_board from anon, authenticated;

create index if not exists aurora_dare_board_points on public.aurora_dare_board (points desc) where not hidden;
create index if not exists aurora_dare_board_dares on public.aurora_dare_board (dares desc) where not hidden;
create index if not exists aurora_dare_board_refused on public.aurora_dare_board (refused desc) where not hidden;

-- One row a phone. Scores only go up, and not faster than a real night of play could manage.
-- To take a name off the board: update public.aurora_dare_board set hidden = true where name = '...';
create or replace function public.aurora_dare_report(p_device uuid, p_name text, p_dares integer, p_points integer, p_refused integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]<>]', '', 'g'));
  old public.aurora_dare_board%rowtype;
begin
  if p_device is null or char_length(clean) not between 1 and 14 or clean ~ '[0-9]{6,}' then
    raise exception 'bad name';
  end if;
  if p_dares is null or p_points is null or p_refused is null or least(p_dares, p_points, p_refused) < 0 or p_points > p_dares * 3 + 2000 then
    raise exception 'bad score';
  end if;
  select * into old from public.aurora_dare_board where device = p_device for update;
  if not found then
    insert into public.aurora_dare_board (device, name, dares, points, refused)
    values (p_device, clean, least(p_dares, 200), least(p_points, 600), least(p_refused, 200));
  elsif old.updated_at < now() - interval '1 minute' then
    update public.aurora_dare_board set
      name = clean,
      dares = greatest(old.dares, least(p_dares, old.dares + 100)),
      points = greatest(old.points, least(p_points, old.points + 300)),
      refused = greatest(old.refused, least(p_refused, old.refused + 100)),
      updated_at = now()
    where device = p_device;
  end if;
end;
$$;

create or replace function public.aurora_dare_top(p_board text)
returns table (name text, score integer)
language sql
security definer
stable
set search_path = ''
as $$
  select b.name,
         case p_board when 'dares' then b.dares when 'refused' then b.refused else b.points end as score
  from public.aurora_dare_board b
  where not b.hidden
    and case p_board when 'dares' then b.dares when 'refused' then b.refused else b.points end > 0
  order by score desc, b.updated_at
  limit 20;
$$;

revoke all on function public.aurora_dare_report(uuid, text, integer, integer, integer) from public;
revoke all on function public.aurora_dare_top(text) from public;
grant execute on function public.aurora_dare_report(uuid, text, integer, integer, integer) to anon, authenticated;
grant execute on function public.aurora_dare_top(text) to anon, authenticated;
