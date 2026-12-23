-- Aurora AI: the 25 models chosen for the model picker, in order, and a health check for them.
-- `featured` is a model's place in the picker (1 first); every other switched-on model stays in Settings, All models.
-- A featured model read from a provider's list becomes a hand-made row (source 'manual'), so its name, plan and credits
-- are kept when the lists are read again. ai_models_list also says who makes each model (`maker`, for its logo) and
-- whether its last test failed (`down`). ai_model_health keeps the last test of each model (aurora-ai-chat, action
-- "health", started by aurora-ai-models).

alter table public.ai_models add column if not exists featured integer;
create index if not exists ai_models_featured on public.ai_models (featured) where featured is not null;

create table if not exists public.ai_model_health (
  model_id text primary key references public.ai_models(id) on delete cascade,
  ok boolean not null,
  ms integer,
  error text,
  tested_at timestamptz not null default now()
);
alter table public.ai_model_health enable row level security;
revoke all on public.ai_model_health from public, anon, authenticated;

alter table public.ai_model_sync_state add column if not exists health_at timestamptz;

-- May a health check start now? At most every 6 hours, or every minute for an admin's test.
create or replace function public._ai_model_health_claim(p_force boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare _ok boolean;
begin
  update public.ai_model_sync_state set health_at = now()
  where id = 1 and (health_at is null or health_at < now() - case when p_force then interval '1 minute' else interval '6 hours' end)
  returning true into _ok;
  return coalesce(_ok, false);
end $$;
revoke all on function public._ai_model_health_claim(boolean) from public, anon, authenticated;
grant execute on function public._ai_model_health_claim(boolean) to service_role;

-- Saves test results: [{id, ok, ms, error}].
create or replace function public._ai_model_health_save(p_results jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare _n int;
begin
  insert into public.ai_model_health (model_id, ok, ms, error, tested_at)
  select r.id, coalesce(r.ok, false), r.ms, nullif(left(coalesce(r.error, ''), 200), ''), now()
  from jsonb_to_recordset(coalesce(p_results, '[]'::jsonb)) as r(id text, ok boolean, ms int, error text)
  where exists (select 1 from public.ai_models m where m.id = r.id)
  on conflict (model_id) do update set ok = excluded.ok, ms = excluded.ms, error = excluded.error, tested_at = excluded.tested_at;
  get diagnostics _n = row_count;
  return _n;
end $$;
revoke all on function public._ai_model_health_save(jsonb) from public, anon, authenticated;
grant execute on function public._ai_model_health_save(jsonb) to service_role;

-- Who makes a model, for its logo: the provider, or on OpenRouter and Nvidia the part before the slash.
create or replace function public._ai_model_maker(p_provider text, p_model text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_provider in ('aurora','anthropic','google','xai','openai','deepseek','groq','astria') then p_provider
    else lower(split_part(ltrim(coalesce(p_model, ''), '~'), '/', 1)) end
$$;

-- The app's list: featured models first, in order, then the rest as before.
create or replace function public.ai_models_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'provider', m.provider, 'kind', m.kind,
    'min_plan', m.min_plan, 'credits', m.credits, 'tagline', m.tagline, 'source', m.source, 'featured', m.featured,
    'maker', public._ai_model_maker(m.provider, m.provider_model),
    'down', coalesce(h.tested_at > now() - interval '1 day' and not h.ok, false))
    order by m.featured nulls last, m.source = 'sync', m.sort, m.name), '[]'::jsonb)
  from public.ai_models m
  left join public.ai_model_providers p on p.provider = m.provider
  left join public.ai_model_health h on h.model_id = m.id
  where m.enabled and (m.provider in ('aurora','astria') or p.provider is null or p.has_key)
$$;
revoke all on function public.ai_models_list() from public;
grant execute on function public.ai_models_list() to anon, authenticated;

-- The last test of each featured model, for the admin panel.
create or replace function public.ai_admin_model_health() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return jsonb_build_object('tested_at', (select health_at from public.ai_model_sync_state where id = 1),
    'models', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'featured', m.featured, 'min_plan', m.min_plan,
      'credits', m.credits, 'ok', h.ok, 'ms', h.ms, 'error', h.error, 'tested_at', h.tested_at) order by m.featured)
      from public.ai_models m left join public.ai_model_health h on h.model_id = m.id where m.featured is not null), '[]'::jsonb));
end $$;
revoke all on function public.ai_admin_model_health() from public, anon;
grant execute on function public.ai_admin_model_health() to authenticated;

-- ---------------------------------------------------------------- the picker's models, in the order asked for (Dec 23)
-- Free models cost 1 credit, Lite 5, Pro 20; GPT Pro 50 (it costs more to run than Opus).
update public.ai_models set featured = null where featured is not null;
with pick(id, pos, name, plan, credits, tagline) as (values
  ('krypton',                                   1, 'Aurora Fast',    'free', 1,  'Aurora''s quick model'),
  ('nv-nvidia-nemotron-3-nano-omni-30b-c2a31d', 2, 'Nemotron Nano',  'free', 1,  'Nvidia''s small reasoning model'),
  ('or-meta-llama-llama-4-maverick',            3, 'Llama',          'free', 1,  'Meta''s open model'),
  ('deepseek-free',                             4, 'DeepSeek V',     'free', 1,  'DeepSeek''s everyday model'),
  ('or-meta-muse-ember-1-1',                    5, 'Muse Ember',     'free', 1,  'Meta''s quick Muse model'),
  ('oa-gpt-5-4-mini',                           6, 'GPT Mini',       'free', 1,  'OpenAI''s small model'),
  ('gemini-flash',                              7, 'Gemini Flash',   'free', 1,  'Google''s fast model'),
  ('haiku',                                     8, 'Claude Haiku',   'free', 1,  'Anthropic''s fast model'),
  ('aether',                                    9, 'Aurora Auto',    'free', 1,  'Aurora''s everyday model'),
  ('vortex',                                   10, 'Aurora Code',    'lite', 5,  'Aurora''s coding model'),
  ('nv-nvidia-nemotron-3-5-super-vl-120b-a12b',11, 'Nemotron Super', 'lite', 5,  'Nvidia''s strong model, reads photos'),
  ('or-mistralai-mistral-large-4-0',           12, 'Mistral Large',  'lite', 5,  'Mistral''s largest model'),
  ('nv-moonshotai-kimi-k3-1-pro',              13, 'Kimi',           'lite', 5,  'Moonshot''s model'),
  ('or-qwen-qwen4-max',                        14, 'Qwen Max',       'lite', 5,  'Alibaba''s largest Qwen'),
  ('deepseek-r1',                              15, 'DeepSeek R',     'lite', 5,  'Step-by-step reasoning'),
  ('or-x-ai-grok-4-7',                         16, 'Grok',           'lite', 5,  'xAI''s model'),
  ('gemini-pro',                               17, 'Gemini Pro',     'lite', 5,  'Google''s strong model'),
  ('or-meta-muse-spark-1-3',                   18, 'Muse Spark',     'lite', 5,  'Meta''s strong Muse model'),
  ('oa-gpt-5-5',                               19, 'GPT',            'lite', 5,  'OpenAI''s flagship'),
  ('sonnet',                                   20, 'Claude Sonnet',  'lite', 5,  'Anthropic''s balanced model'),
  ('nv-nvidia-nemotron-3-ultra-550b-a55b',     21, 'Nemotron Ultra', 'pro',  20, 'Nvidia''s largest model'),
  ('or-openai-gpt-5-5-pro',                    23, 'GPT Pro',        'pro',  50, 'OpenAI''s deepest thinker'),
  ('opus',                                     24, 'Claude Opus',    'pro',  20, 'Anthropic''s most capable')
)
update public.ai_models m set featured = p.pos, name = p.name, min_plan = p.plan, credits = p.credits, tagline = p.tagline,
  source = 'manual', enabled = true, admin_off = false
from pick p where m.id = p.id;

notify pgrst, 'reload schema';
