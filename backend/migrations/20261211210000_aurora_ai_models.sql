-- Aurora AI models (Aether-V1, Krypton, Vortex-Coder, Obsidian-1, Apex-1).
-- Signed-in people who pick a model other than Aether-V1 are answered by aurora-ai-chat, which asks this function first.
-- Each model has its own daily allowance a person (the heavier the model, the smaller), and 10 questions a minute in all.
-- Rows hold only the person's id, the model and the time, and are deleted after 24 hours.

create table if not exists public.ai_model_turns (
  user_id uuid not null,
  model text not null,
  at timestamptz not null default clock_timestamp()
);
create index if not exists ai_model_turns_user_at on public.ai_model_turns (user_id, at);
create index if not exists ai_model_turns_at on public.ai_model_turns (at);
alter table public.ai_model_turns enable row level security;
revoke all on public.ai_model_turns from public, anon, authenticated;

-- 'ok:<left today>', 'fast' (too many this minute), 'day' (today's allowance for that model is used), 'bad' (no such model),
-- or null (not signed in, anonymous or banned).
create or replace function public.ai_my_model_turn(p_model text) returns text
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := public.ai_my_uid();
  _cap int;
  _used int;
begin
  if _uid is null then return null; end if;
  _cap := case p_model when 'aether' then 300 when 'krypton' then 200 when 'vortex' then 150 when 'obsidian' then 60 when 'apex' then 40 else null end;
  if _cap is null then return 'bad'; end if;
  delete from public.ai_model_turns where at < clock_timestamp() - interval '24 hours';
  if (select count(*) from public.ai_model_turns where user_id = _uid and at > clock_timestamp() - interval '1 minute') >= 10 then return 'fast'; end if;
  select count(*) into _used from public.ai_model_turns where user_id = _uid and model = p_model;
  if _used >= _cap then return 'day'; end if;
  insert into public.ai_model_turns (user_id, model) values (_uid, p_model);
  return 'ok:' || (_cap - _used - 1);
end $$;

revoke all on function public.ai_my_model_turn(text) from public, anon;
grant execute on function public.ai_my_model_turn(text) to authenticated;
