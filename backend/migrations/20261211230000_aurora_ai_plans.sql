-- Aurora AI plans, paid through Primegram X's Paystack account and recorded in Primegram's receipts (public.transactions).
--
--   free     KSh 0      Aether-V1 only                               10 a 3-hour window
--   premium  KSh 500    Aether-V1, Krypton, Vortex-Coder             60 a 3-hour window
--   pro      KSh 2,000  all five models                              300 a 3-hour window (5x Premium)
--   ultra    KSh 5,000  all five models                              84,000 a week, no 3-hour window (5x Pro: Pro's 300
--                                                                    every 3 hours is at most 16,800 in a week)
-- Usage is counted in units: Aether-V1 and Krypton 1 a question, Vortex-Coder 2, Obsidian-1 3, Apex-1 5. Windows roll:
-- a question stops counting 3 hours (Ultra: 7 days) after it was asked. Each payment buys 30 days. Paying for the same
-- plan adds 30 days to what is left; switching plans turns the days left into days of the new plan at its price.
-- People without an account are on the free plan per device (ai_free_turn).

-- ---------------------------------------------------------------- plans
create table if not exists public.ai_plans (
  plan text primary key check (plan in ('free','premium','pro','ultra')),
  name text not null,
  price_kes integer not null check (price_kes >= 0),
  models text[] not null,
  window_hours integer not null check (window_hours > 0),
  window_units integer not null check (window_units > 0),
  sort integer not null
);
alter table public.ai_plans enable row level security;
revoke all on public.ai_plans from public, anon, authenticated;
insert into public.ai_plans (plan, name, price_kes, models, window_hours, window_units, sort) values
  ('free', 'Free', 0, '{aether}', 3, 10, 0),
  ('premium', 'Premium', 500, '{aether,krypton,vortex}', 3, 60, 1),
  ('pro', 'Pro', 2000, '{aether,krypton,vortex,obsidian,apex}', 3, 300, 2),
  ('ultra', 'Ultra', 5000, '{aether,krypton,vortex,obsidian,apex}', 168, 84000, 3)
on conflict (plan) do update set name = excluded.name, price_kes = excluded.price_kes, models = excluded.models,
  window_hours = excluded.window_hours, window_units = excluded.window_units, sort = excluded.sort;

create or replace function public.ai_model_units(p_model text) returns int language sql immutable as $$
  select case p_model when 'aether' then 1 when 'krypton' then 1 when 'vortex' then 2 when 'obsidian' then 3 when 'apex' then 5 end
$$;

-- The plans, for the app's plan picker. Anyone may read them.
create or replace function public.ai_plans_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('plan', plan, 'name', name, 'price_kes', price_kes, 'models', models,
    'window_hours', window_hours, 'window_units', window_units) order by sort), '[]'::jsonb) from public.ai_plans
$$;

-- ---------------------------------------------------------------- subscriptions and payments (server-written)
create table if not exists public.ai_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null references public.ai_plans(plan),
  until timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.ai_subscriptions enable row level security;
revoke all on public.ai_subscriptions from public, anon, authenticated;

create table if not exists public.ai_plan_payments (
  reference text primary key check (reference ~ '^aai_[0-9a-f]{32}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null references public.ai_plans(plan),
  amount_kes integer not null,
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists ai_plan_payments_user on public.ai_plan_payments (user_id, created_at desc);
alter table public.ai_plan_payments enable row level security;
revoke all on public.ai_plan_payments from public, anon, authenticated;

-- What plan someone is on: Primegram admins get Ultra, then a paid plan that hasn't ended, else Free.
create or replace function public.ai_plan_of(p_uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.has_role(p_uid, 'admin') then 'ultra'
    else coalesce((select plan from public.ai_subscriptions where user_id = p_uid and until > now()), 'free')
  end
$$;
revoke all on function public.ai_plan_of(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- usage
alter table public.ai_model_turns add column if not exists units integer not null default 1;

-- One question on a model: checks the person's plan and their rolling window, and counts it.
-- Returns {ok, plan, limit, used, left, window_hours, resets_at} or {ok:false, reason: model|limit|fast|bad, ...};
-- null when not signed in (or anonymous, or banned).
create or replace function public.ai_plan_turn(p_model text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := public.ai_my_uid();
  _units int := public.ai_model_units(p_model);
  _p public.ai_plans;
  _used int; _oldest timestamptz; _needs text; _per_min int;
begin
  if _uid is null then return null; end if;
  if _units is null then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;
  select * into _p from public.ai_plans where plan = public.ai_plan_of(_uid);
  if not (p_model = any(_p.models)) then
    select plan into _needs from public.ai_plans where p_model = any(models) order by sort limit 1;
    return jsonb_build_object('ok', false, 'reason', 'model', 'plan', _p.plan, 'needs', _needs);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ai_plan:' || _uid::text, 0));
  delete from public.ai_model_turns where at < clock_timestamp() - interval '8 days';
  _per_min := case when _p.plan = 'ultra' then 20 else 10 end;
  if (select count(*) from public.ai_model_turns where user_id = _uid and at > clock_timestamp() - interval '1 minute') >= _per_min then
    return jsonb_build_object('ok', false, 'reason', 'fast', 'plan', _p.plan);
  end if;
  select coalesce(sum(units), 0), min(at) into _used, _oldest from public.ai_model_turns
    where user_id = _uid and at > clock_timestamp() - make_interval(hours => _p.window_hours);
  if _used + _units > _p.window_units then
    return jsonb_build_object('ok', false, 'reason', 'limit', 'plan', _p.plan, 'limit', _p.window_units, 'used', _used,
      'left', greatest(_p.window_units - _used, 0), 'window_hours', _p.window_hours,
      'resets_at', _oldest + make_interval(hours => _p.window_hours));
  end if;
  insert into public.ai_model_turns (user_id, model, units) values (_uid, p_model, _units);
  return jsonb_build_object('ok', true, 'plan', _p.plan, 'limit', _p.window_units, 'used', _used + _units,
    'left', _p.window_units - _used - _units, 'window_hours', _p.window_hours,
    'resets_at', coalesce(_oldest, clock_timestamp()) + make_interval(hours => _p.window_hours));
end $$;
revoke all on function public.ai_plan_turn(text) from public, anon;
grant execute on function public.ai_plan_turn(text) to authenticated;

-- The older per-model check (aurora-ai-chat version 5) now follows the plans.
create or replace function public.ai_my_model_turn(p_model text) returns text
language plpgsql security definer set search_path = public as $$
declare _r jsonb := public.ai_plan_turn(p_model);
begin
  if _r is null then return null; end if;
  if (_r ->> 'ok')::boolean then return 'ok:' || (_r ->> 'left'); end if;
  return case _r ->> 'reason' when 'fast' then 'fast' when 'bad' then 'bad' else 'day' end;
end $$;
revoke all on function public.ai_my_model_turn(text) from public, anon;
grant execute on function public.ai_my_model_turn(text) to authenticated;

-- Your plan and how much of it is left, for the app.
create or replace function public.ai_my_plan() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _p public.ai_plans; _until timestamptz; _used int; _oldest timestamptz;
begin
  if _uid is null then return null; end if;
  select * into _p from public.ai_plans where plan = public.ai_plan_of(_uid);
  select until into _until from public.ai_subscriptions where user_id = _uid and plan = _p.plan and until > now();
  select coalesce(sum(units), 0), min(at) into _used, _oldest from public.ai_model_turns
    where user_id = _uid and at > now() - make_interval(hours => _p.window_hours);
  return jsonb_build_object('plan', _p.plan, 'name', _p.name, 'price_kes', _p.price_kes, 'models', _p.models,
    'until', _until, 'admin', public.has_role(_uid, 'admin'), 'window_hours', _p.window_hours, 'limit', _p.window_units,
    'used', _used, 'left', greatest(_p.window_units - _used, 0),
    'resets_at', case when _oldest is null then null else _oldest + make_interval(hours => _p.window_hours) end);
end $$;
revoke all on function public.ai_my_plan() from public, anon;
grant execute on function public.ai_my_plan() to authenticated;

-- ---------------------------------------------------------------- paying
-- Called by aurora-ai-billing (service role) once Paystack confirms a payment. Runs once per reference.
create or replace function public._ai_plan_paid(p_reference text, p_gross numeric, p_channel text, p_fee numeric, p_raw jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare _pay public.ai_plan_payments; _p public.ai_plans; _old public.ai_plan_payments; _sub public.ai_subscriptions;
  _old_price int; _until timestamptz; _bonus interval := interval '0';
begin
  select * into _pay from public.ai_plan_payments where reference = p_reference for update;
  if not found then raise exception 'Unknown payment'; end if;
  if _pay.status = 'paid' then
    select * into _sub from public.ai_subscriptions where user_id = _pay.user_id;
    return jsonb_build_object('plan', _sub.plan, 'until', _sub.until, 'duplicate', true);
  end if;
  if p_gross + 0.01 < _pay.amount_kes then
    update public.ai_plan_payments set status = 'failed' where reference = p_reference;
    return jsonb_build_object('error', 'Paid less than the plan price');
  end if;
  select * into _p from public.ai_plans where plan = _pay.plan;
  select * into _sub from public.ai_subscriptions where user_id = _pay.user_id for update;
  if _sub.user_id is not null and _sub.until > now() and _sub.plan = _p.plan then
    _until := _sub.until + interval '30 days';
  else
    if _sub.user_id is not null and _sub.until > now() then
      -- switching: the days left on the old plan become days of the new one, at the new price
      select price_kes into _old_price from public.ai_plans where plan = _sub.plan;
      _bonus := (_sub.until - now()) * (_old_price::numeric / _p.price_kes);
    end if;
    _until := now() + interval '30 days' + _bonus;
  end if;
  insert into public.ai_subscriptions (user_id, plan, until, updated_at) values (_pay.user_id, _p.plan, _until, now())
    on conflict (user_id) do update set plan = excluded.plan, until = excluded.until, updated_at = now();
  update public.ai_plan_payments set status = 'paid', paid_at = now() where reference = p_reference;
  -- Primegram's receipts: all of it is Primegram's (no creator share).
  insert into public.transactions (reference, payment_type, buyer_id, gross_kes, platform_fee_kes, creator_net_kes,
    paystack_fee_kes, channel, status, item, raw)
  values (p_reference, 'premium', _pay.user_id, p_gross, p_gross, 0, coalesce(p_fee, 0), p_channel, 'success',
    'Aurora AI ' || _p.name, coalesce(p_raw, '{}'::jsonb) || jsonb_build_object('product', 'aurora_ai', 'plan', _p.plan))
  on conflict (reference) do nothing;
  return jsonb_build_object('plan', _p.plan, 'until', _until, 'duplicate', false);
end $$;
revoke all on function public._ai_plan_paid(text, numeric, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public._ai_plan_paid(text, numeric, text, numeric, jsonb) to service_role;

grant execute on function public.ai_plans_list() to anon, authenticated;
revoke all on function public.ai_model_units(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- free tier without an account: 10 every 3 hours
create or replace function public.ai_free_turn(p_device text, p_net text) returns text
language plpgsql security definer set search_path = public as $$
declare _used int; _cap int := coalesce((select window_units from public.ai_plans where plan = 'free'), 10);
  _hours int := coalesce((select window_hours from public.ai_plans where plan = 'free'), 3);
  _dev text := 'd:' || p_device; _net text := 'n:' || p_net;
begin
  if length(coalesce(p_device, '')) not between 16 and 128 or length(coalesce(p_net, '')) not between 16 and 128 then return 'day'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-free', 0));
  delete from public.ai_free_turns where at < clock_timestamp() - interval '24 hours';
  if (select count(*) from public.ai_free_turns where who = _dev and at > clock_timestamp() - interval '1 minute') >= 4 then return 'fast'; end if;
  select count(*) into _used from public.ai_free_turns where who = _dev and at > clock_timestamp() - make_interval(hours => _hours);
  if _used >= _cap then return 'day'; end if;
  if (select count(*) from public.ai_free_turns where who = _net and at > clock_timestamp() - make_interval(hours => _hours)) >= _cap * 4 then return 'day'; end if;
  if (select count(*) from public.ai_free_turns where who like 'd:%') >= 3000 then return 'busy'; end if;
  insert into public.ai_free_turns (who) values (_dev), (_net);
  return 'ok:' || (_cap - _used - 1);
end $$;
revoke all on function public.ai_free_turn(text, text) from public, anon, authenticated;
grant execute on function public.ai_free_turn(text, text) to service_role;

notify pgrst, 'reload schema';
