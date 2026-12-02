-- Checks the board's rules on a throwaway local database: psql -v ON_ERROR_STOP=1 -f supabase/test.sql
create role anon;
create role authenticated;
\ir kenya-board.sql
\set me '''00000000-0000-0000-0000-000000000001'''
set role anon;
select public.aurora_dare_report(:me, 'Amina', 5000, 12000, 3);
do $$ begin perform 1 from public.aurora_dare_board; raise exception 'anon could read the table'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.aurora_dare_report(gen_random_uuid(), '0712345678', 1, 1, 0); raise exception 'a phone number got in'; exception when raise_exception then if sqlerrm <> 'bad name' then raise; end if; end $$;
do $$ begin perform public.aurora_dare_report(gen_random_uuid(), 'Cheat', 1, 99999, 0); raise exception 'an impossible score got in'; exception when raise_exception then if sqlerrm <> 'bad score' then raise; end if; end $$;
do $$ declare s integer; begin
  select score into s from public.aurora_dare_top('bravest') where name = 'Amina';
  if s <> 600 then raise exception 'first report not capped: %', s; end if;
  -- A second report inside a minute changes nothing.
  perform public.aurora_dare_report('00000000-0000-0000-0000-000000000001', 'Amina', 5000, 12000, 3);
  select score into s from public.aurora_dare_top('bravest') where name = 'Amina';
  if s <> 600 then raise exception 'too fast was accepted: %', s; end if;
  select score into s from public.aurora_dare_top('refused') where name = 'Amina';
  if s <> 3 then raise exception 'refusals wrong: %', s; end if;
end $$;
reset role;
update public.aurora_dare_board set hidden = true;
set role anon;
do $$ begin if exists (select 1 from public.aurora_dare_top('bravest')) then raise exception 'hidden names still show'; end if; end $$;
reset role;
\echo ALL BOARD CHECKS PASSED
