-- Counts the seconds of sound Auri's live voice translator listens to each day, so the AI bill has a ceiling. No sound, words or people are stored.
create table if not exists public.auri_voice_usage (
  day date primary key,
  seconds integer not null default 0
);
alter table public.auri_voice_usage enable row level security;
revoke all on public.auri_voice_usage from anon, authenticated;
grant all on public.auri_voice_usage to service_role;

create or replace function public.auri_voice_claim(s integer, cap integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if s < 1 or s > cap then return false; end if;
  insert into public.auri_voice_usage as u (day, seconds) values ((now() at time zone 'utc')::date, s)
    on conflict (day) do update set seconds = u.seconds + s where u.seconds + s <= cap;
  return found;
end $$;
revoke all on function public.auri_voice_claim(integer, integer) from public, anon, authenticated;
grant execute on function public.auri_voice_claim(integer, integer) to service_role;
