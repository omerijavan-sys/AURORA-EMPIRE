-- Aurora AI: people who aren't signed in get 2 questions every 3 hours (was the Free plan's 10).
-- Guests now have their own allowance; signed-in members on Free keep the ai_plans 'free' row (10 every 3 hours).
-- A network may still carry 40 guest questions in the window, so a whole school or office on one address isn't cut off.
create or replace function public.ai_free_turn(p_device text, p_net text) returns text
language plpgsql security definer set search_path = public as $$
declare _used int; _cap constant int := 2; _hours constant int := 3; _net_cap constant int := 40;
  _dev text := 'd:' || p_device; _net text := 'n:' || p_net;
begin
  if length(coalesce(p_device, '')) not between 16 and 128 or length(coalesce(p_net, '')) not between 16 and 128 then return 'day'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-free', 0));
  delete from public.ai_free_turns where at < clock_timestamp() - interval '24 hours';
  if (select count(*) from public.ai_free_turns where who = _dev and at > clock_timestamp() - interval '1 minute') >= 4 then return 'fast'; end if;
  select count(*) into _used from public.ai_free_turns where who = _dev and at > clock_timestamp() - make_interval(hours => _hours);
  if _used >= _cap then return 'day'; end if;
  if (select count(*) from public.ai_free_turns where who = _net and at > clock_timestamp() - make_interval(hours => _hours)) >= _net_cap then return 'day'; end if;
  if (select count(*) from public.ai_free_turns where who like 'd:%') >= 3000 then return 'busy'; end if;
  insert into public.ai_free_turns (who) values (_dev), (_net);
  return 'ok:' || (_cap - _used - 1);
end $$;
revoke all on function public.ai_free_turn(text, text) from public, anon, authenticated;
grant execute on function public.ai_free_turn(text, text) to service_role;

notify pgrst, 'reload schema';
