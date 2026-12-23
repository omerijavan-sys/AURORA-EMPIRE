-- Aurora AI: Maximus Code, a coding tool on Maximus Engine LTE500, at the owner's ask (Dec 23, 2026).
-- Three hand-made Aurora models, one per plan. aurora-ai-chat sees the maximus- ids and lets the engine
-- (backend/functions/_shared/maximus-engine.ts) pick the models for each request by the part of the job and their health:
--   maximus-free  Maximus Code Free  Free plan  2 credits   only Free-plan models
--   maximus-lite  Maximus Code Lite  Lite plan  5 credits   Free and Lite models, a planning stage for big builds
--   maximus-pro   Maximus Code Pro   Pro plan   15 credits  Free, Lite and Pro models, strongest coders first
-- A message costs the same whichever models answer (twice that for a chat over 8,000 tokens, as for every model); the
-- planning stage is included. They go into the model picker right after Aurora Code (places 11 to 13); the picks after
-- it move down three places. Running it again changes nothing.

do $$
begin
  if not exists (select 1 from public.ai_models where id = 'maximus-free') then
    update public.ai_models set featured = featured + 3 where featured > 10;
  end if;
end $$;

insert into public.ai_models (id, name, provider, provider_model, kind, min_plan, credits, enabled, sort, tagline, source, featured) values
  ('maximus-free', 'Maximus Code Free', 'aurora', '', 'chat', 'free', 2,  true, 141, 'Auto-switching coder, free models', 'manual', 11),
  ('maximus-lite', 'Maximus Code Lite', 'aurora', '', 'chat', 'lite', 5,  true, 142, 'Auto-switching coder that plans first', 'manual', 12),
  ('maximus-pro',  'Maximus Code Pro',  'aurora', '', 'chat', 'pro',  15, true, 143, 'Auto-switching coder, strongest models', 'manual', 13)
on conflict (id) do nothing;
