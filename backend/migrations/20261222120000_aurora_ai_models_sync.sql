-- Aurora AI: every model the server's AI keys can reach, grouped by provider.
-- The edge function aurora-ai-models asks each provider (Anthropic, OpenAI, Google, xAI, OpenRouter, Nvidia, Groq,
-- DeepSeek) for its models with the key set on the server, and saves the chat models here with
-- _ai_models_sync_save. The hand-made catalog rows (source 'manual') are never changed by a sync, and a synced model
-- that a hand-made row already covers is skipped. A new synced model gets a starting plan and credits; an admin can
-- change them or switch it off, and later syncs keep that. A model its provider no longer lists is switched off.
-- ai_models_list hides models whose provider has no key on the server (once a sync has looked).

alter table public.ai_models add column if not exists source text not null default 'manual';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ai_models_source_check') then
    alter table public.ai_models add constraint ai_models_source_check check (source in ('manual','sync'));
  end if;
end $$;
alter table public.ai_models add column if not exists admin_off boolean not null default false;
alter table public.ai_models add column if not exists synced_at timestamptz;
create index if not exists ai_models_provider_model on public.ai_models (provider, provider_model);

-- What the last sync found at each provider (never the key itself).
create table if not exists public.ai_model_providers (
  provider text primary key,
  has_key boolean not null default false,
  ok boolean not null default false,
  models integer not null default 0,
  error text,
  synced_at timestamptz
);
alter table public.ai_model_providers enable row level security;
revoke all on public.ai_model_providers from public, anon, authenticated;

create table if not exists public.ai_model_sync_state (
  id int primary key default 1 check (id = 1),
  started_at timestamptz,
  finished_at timestamptz
);
insert into public.ai_model_sync_state (id) values (1) on conflict (id) do nothing;
alter table public.ai_model_sync_state enable row level security;
revoke all on public.ai_model_sync_state from public, anon, authenticated;

-- May a sync start now? Not while one started in the last 10 minutes (1 minute for an admin's refresh), and without
-- p_force only when the last one finished over 12 hours ago.
create or replace function public._ai_models_sync_claim(p_force boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare _ok boolean;
begin
  update public.ai_model_sync_state set started_at = now()
  where id = 1
    and (started_at is null or started_at < now() - case when p_force then interval '1 minute' else interval '10 minutes' end)
    and (p_force or finished_at is null or finished_at < now() - interval '12 hours')
  returning true into _ok;
  return coalesce(_ok, false);
end $$;
revoke all on function public._ai_models_sync_claim(boolean) from public, anon, authenticated;
grant execute on function public._ai_models_sync_claim(boolean) to service_role;

create or replace function public._ai_models_sync_done() returns void
language sql security definer set search_path = public as $$
  update public.ai_model_sync_state set finished_at = now() where id = 1;
$$;
revoke all on function public._ai_models_sync_done() from public, anon, authenticated;
grant execute on function public._ai_models_sync_done() to service_role;

-- Saves one provider's list. p_models: [{id, name, provider_model, min_plan, credits, tagline, sort}].
create or replace function public._ai_models_sync_save(p_provider text, p_has_key boolean, p_ok boolean, p_error text, p_models jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare _n int := 0; _off int := 0;
begin
  if p_provider not in ('groq','google','anthropic','openai','xai','deepseek','openrouter','nvidia') then raise exception 'Unknown provider'; end if;
  if p_ok then
    with x as (
      select distinct on (r.id) r.* from jsonb_to_recordset(coalesce(p_models, '[]'::jsonb))
        as r(id text, name text, provider_model text, min_plan text, credits int, tagline text, sort int)
      where r.id ~ '^[a-z0-9][a-z0-9-]{1,40}$' and coalesce(r.provider_model, '') <> '' and coalesce(r.name, '') <> ''
        and r.min_plan in (select plan from public.ai_credit_plans) and r.credits between 0 and 1000
      order by r.id
    ), ins as (
      insert into public.ai_models as m (id, name, provider, provider_model, kind, min_plan, credits, enabled, sort, tagline, source, synced_at)
      select x.id, left(x.name, 80), p_provider, x.provider_model, 'chat', x.min_plan, x.credits, true, coalesce(x.sort, 1000), left(coalesce(x.tagline, ''), 120), 'sync', now()
      from x
      where not exists (select 1 from public.ai_models h where h.provider = p_provider and h.provider_model = x.provider_model and h.source = 'manual')
      on conflict (id) do update set name = excluded.name, tagline = excluded.tagline, synced_at = now(), enabled = not m.admin_off
        where m.source = 'sync' and m.provider = excluded.provider and m.provider_model = excluded.provider_model
      returning 1
    )
    select count(*) into _n from ins;
    update public.ai_models m set enabled = false
    where m.source = 'sync' and m.provider = p_provider and m.enabled
      and not exists (select 1 from jsonb_to_recordset(coalesce(p_models, '[]'::jsonb)) as r(provider_model text) where r.provider_model = m.provider_model);
    get diagnostics _off = row_count;
  end if;
  insert into public.ai_model_providers (provider, has_key, ok, models, error, synced_at)
  values (p_provider, p_has_key, p_ok,
    case when p_ok then (select count(*) from public.ai_models where provider = p_provider and enabled) else 0 end,
    nullif(left(coalesce(p_error, ''), 200), ''), now())
  on conflict (provider) do update set has_key = excluded.has_key, ok = excluded.ok, error = excluded.error, synced_at = excluded.synced_at,
    models = case when excluded.ok then excluded.models else public.ai_model_providers.models end;
  return jsonb_build_object('saved', _n, 'switched_off', _off);
end $$;
revoke all on function public._ai_models_sync_save(text, boolean, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public._ai_models_sync_save(text, boolean, boolean, text, jsonb) to service_role;

-- The app's list: switched-on models whose provider has a key (Aurora's own always), with where each came from.
create or replace function public.ai_models_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'provider', m.provider, 'kind', m.kind,
    'min_plan', m.min_plan, 'credits', m.credits, 'tagline', m.tagline, 'source', m.source) order by m.source = 'sync', m.sort, m.name), '[]'::jsonb)
  from public.ai_models m left join public.ai_model_providers p on p.provider = m.provider
  where m.enabled and (m.provider in ('aurora','astria') or p.provider is null or p.has_key)
$$;
revoke all on function public.ai_models_list() from public;
grant execute on function public.ai_models_list() to anon, authenticated;

-- Switching a model on or off by hand sticks: a sync won't switch it back on.
create or replace function public.ai_admin_set_model(p_model text, p_enabled boolean default null, p_credits int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _m public.ai_models;
begin
  if p_credits is not null and (p_credits < 0 or p_credits > 1000) then raise exception 'Choose 0 to 1000 credits'; end if;
  update public.ai_models set enabled = coalesce(p_enabled, enabled), credits = coalesce(p_credits, credits),
    admin_off = case when p_enabled is null then admin_off else not p_enabled end
  where id = p_model returning * into _m;
  if not found then raise exception 'No such model'; end if;
  insert into public.ai_admin_log (admin_id, action, detail)
  values (_admin, 'model_set', jsonb_build_object('model', p_model, 'enabled', _m.enabled, 'credits', _m.credits));
  return jsonb_build_object('id', _m.id, 'enabled', _m.enabled, 'credits', _m.credits, 'min_plan', _m.min_plan);
end $$;
revoke all on function public.ai_admin_set_model(text, boolean, int) from public, anon;
grant execute on function public.ai_admin_set_model(text, boolean, int) to authenticated;

-- Which plan a model needs.
create or replace function public.ai_admin_set_model_plan(p_model text, p_plan text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _m public.ai_models;
begin
  if not exists (select 1 from public.ai_credit_plans where plan = p_plan) then raise exception 'No such plan'; end if;
  update public.ai_models set min_plan = p_plan where id = p_model returning * into _m;
  if not found then raise exception 'No such model'; end if;
  insert into public.ai_admin_log (admin_id, action, detail)
  values (_admin, 'model_set', jsonb_build_object('model', p_model, 'min_plan', p_plan));
  return jsonb_build_object('id', _m.id, 'enabled', _m.enabled, 'credits', _m.credits, 'min_plan', _m.min_plan);
end $$;
revoke all on function public.ai_admin_set_model_plan(text, text) from public, anon;
grant execute on function public.ai_admin_set_model_plan(text, text) to authenticated;

-- Every model, for the admin panel, with where it came from and whether its provider has a key.
create or replace function public.ai_admin_models() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'provider', m.provider, 'kind', m.kind,
      'min_plan', m.min_plan, 'credits', m.credits, 'enabled', m.enabled, 'source', m.source,
      'has_key', m.provider in ('aurora','astria') or p.provider is null or p.has_key,
      'used_30d', coalesce(u.used, 0)) order by m.source = 'sync', m.sort, m.name)
    from public.ai_models m
    left join public.ai_model_providers p on p.provider = m.provider
    left join (select t.model, -sum(t.amount) as used from public.ai_credit_transactions t
      where t.kind in ('charge','refund') and t.at > now() - interval '30 days' group by t.model) u on u.model = m.id), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_models() from public, anon;
grant execute on function public.ai_admin_models() to authenticated;

-- What the last sync found at each provider, for the admin panel.
create or replace function public.ai_admin_model_providers() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return jsonb_build_object(
    'started_at', (select started_at from public.ai_model_sync_state where id = 1),
    'finished_at', (select finished_at from public.ai_model_sync_state where id = 1),
    'providers', coalesce((select jsonb_agg(jsonb_build_object('provider', provider, 'has_key', has_key, 'ok', ok, 'models', models,
      'error', error, 'synced_at', synced_at) order by provider) from public.ai_model_providers), '[]'::jsonb));
end $$;
revoke all on function public.ai_admin_model_providers() from public, anon;
grant execute on function public.ai_admin_model_providers() to authenticated;

notify pgrst, 'reload schema';
