-- Aurora AI 4.0: monthly plans paid in credits, plus top-ups.
--
--   free   KSh 0      50 credits a day (resets at midnight Nairobi time)
--   lite   KSh 299    3,000 credits a month
--   pro    KSh 799    10,000 credits a month, connectors (shown as Most Popular)
--   ultra  KSh 1,999  30,000 credits a month, connectors, priority queue
--   max    KSh 4,999  80,000 credits a month, every model, fastest queue, early features
--
-- A message costs the model's credits (ai_models.credits), twice that when the chat is over 8,000 tokens. Credits are
-- taken BEFORE the AI is called (ai_credit_charge) and given back if every provider fails (ai_credit_refund).
-- Plan credits are used first, then top-up credits. Top-ups (100 KES = 1,000 credits) never expire. Plan credits reset
-- every 30 days and do not roll over. A plan that isn't paid again falls back to Free.
--
-- Everything is keyed on Primegram X's auth.users, but kept in Aurora AI's own tables, so Primegram X's own tables are
-- untouched. The older plan tables (ai_plans, ai_subscriptions, ai_plan_payments) stay until the app and the server move
-- over to these; nobody has paid for one of the older plans.
--
-- Tables are closed to the API. The app reads its own rows through functions keyed on auth.uid(); only the server
-- (service role) charges, refunds and records payments.

-- ---------------------------------------------------------------- plans
create table if not exists public.ai_credit_plans (
  plan text primary key check (plan in ('free','lite','pro','ultra','max')),
  name text not null,
  price_kes integer not null check (price_kes >= 0),
  monthly_credits integer not null check (monthly_credits >= 0),
  daily_credits integer not null default 0 check (daily_credits >= 0),
  rank integer not null unique,
  features text[] not null default '{}',
  popular boolean not null default false
);
alter table public.ai_credit_plans enable row level security;
revoke all on public.ai_credit_plans from public, anon, authenticated;
insert into public.ai_credit_plans (plan, name, price_kes, monthly_credits, daily_credits, rank, features, popular) values
  ('free',  'Free',  0,    0,     50, 0, '{}', false),
  ('lite',  'Lite',  299,  3000,  0,  1, '{}', false),
  ('pro',   'Pro',   799,  10000, 0,  2, '{connectors}', true),
  ('ultra', 'Ultra', 1999, 30000, 0,  3, '{connectors,priority}', false),
  ('max',   'Max',   4999, 80000, 0,  4, '{connectors,priority,fastest,early}', false)
on conflict (plan) do update set name = excluded.name, price_kes = excluded.price_kes, monthly_credits = excluded.monthly_credits,
  daily_credits = excluded.daily_credits, rank = excluded.rank, features = excluded.features, popular = excluded.popular;

-- ---------------------------------------------------------------- models
-- Which plan each model needs and what a message costs. provider_model is the provider's own name for it, read by the
-- server (aurora-ai-chat); the API keys never leave the server. A model stays switched off (enabled = false) until its
-- provider's key is set on the server and an admin turns it on.
create table if not exists public.ai_models (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  name text not null,
  provider text not null check (provider in ('aurora','groq','google','anthropic','openai','xai','deepseek','openrouter','nvidia','astria')),
  provider_model text not null default '',
  kind text not null default 'chat' check (kind in ('chat','image')),
  min_plan text not null references public.ai_credit_plans(plan),
  credits integer not null check (credits >= 0),
  enabled boolean not null default false,
  sort integer not null default 0,
  tagline text not null default ''
);
alter table public.ai_models enable row level security;
revoke all on public.ai_models from public, anon, authenticated;
-- Inserted once; later edits (prices, switching a model on) are kept when this migration runs again.
insert into public.ai_models (id, name, provider, provider_model, kind, min_plan, credits, enabled, sort, tagline) values
  -- Free
  ('aether',          'Aether-V1',          'aurora',     '',                                 'chat',  'free',  1,  true,  10,  'Aurora''s everyday model'),
  ('groq',            'Groq Llama',         'groq',       'llama-3.3-70b-versatile',          'chat',  'free',  1,  true,  20,  'Very fast answers'),
  ('gemini-flash',    'Gemini Flash',       'google',     'gemini-flash-latest',              'chat',  'free',  1,  true,  30,  'Google''s fast model'),
  ('haiku',           'Claude Haiku 5.5',   'anthropic',  'claude-haiku-5-5',                 'chat',  'free',  1,  false, 40,  'Anthropic''s fast model'),
  ('deepseek-free',   'DeepSeek Free',      'openrouter', 'deepseek/deepseek-chat-v3-0324:free', 'chat', 'free', 1, false, 50,  'DeepSeek through OpenRouter'),
  ('openrouter-free', 'OpenRouter Free',    'openrouter', 'openrouter/free',                  'chat',  'free',  1,  false, 60,  'Free models through OpenRouter'),
  ('aurora-image',    'Aurora Image',       'aurora',     '',                                 'image', 'free',  30, true,  70,  'Make a picture'),
  -- Lite
  ('krypton',         'Krypton',            'aurora',     '',                                 'chat',  'lite',  1,  true,  110, 'Crisp logic and code'),
  ('gpt-4o-mini',     'GPT-4o mini',        'openai',     'gpt-4o-mini',                      'chat',  'lite',  1,  false, 120, 'OpenAI''s small model'),
  ('grok-mini',       'Grok mini',          'xai',        'grok-3-mini',                      'chat',  'lite',  1,  false, 130, 'xAI''s small model'),
  ('vortex',          'Vortex-Coder',       'aurora',     '',                                 'chat',  'lite',  5,  true,  140, 'Rapid software generation'),
  ('gemini-pro',      'Gemini Pro',         'google',     'gemini-pro-latest',                'chat',  'lite',  5,  true,  150, 'Google''s strong model'),
  ('sonnet',          'Claude Sonnet 5.6',  'anthropic',  'claude-sonnet-5-6',                'chat',  'lite',  5,  false, 160, 'Anthropic''s balanced model'),
  -- Pro
  ('obsidian',        'Obsidian-1',         'aurora',     '',                                 'chat',  'pro',   5,  true,  210, 'Deep reasoning'),
  ('apex',            'Apex-1',             'aurora',     '',                                 'chat',  'pro',   5,  true,  220, 'Aurora''s most capable'),
  ('deepseek-r1',     'DeepSeek R1',        'deepseek',   'deepseek-reasoner',                'chat',  'pro',   5,  false, 230, 'Step-by-step reasoning'),
  ('opus',            'Claude Opus 5.6',    'anthropic',  'claude-opus-5-6',                  'chat',  'pro',   20, false, 240, 'Anthropic''s most capable'),
  ('gpt-5',           'GPT-5',              'openai',     'gpt-5',                            'chat',  'pro',   20, false, 250, 'OpenAI''s flagship'),
  ('gemini-ultra',    'Gemini Ultra',       'google',     '',                                 'chat',  'pro',   20, false, 260, 'Google''s largest model'),
  -- Ultra
  ('fable',           'Claude Fable 5.2',   'anthropic',  'claude-fable-5-2',                 'chat',  'ultra', 50, false, 310, 'Anthropic''s newest frontier model'),
  ('astria',          'Astria Images',      'astria',     '',                                 'image', 'ultra', 30, false, 320, 'Studio-quality pictures')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- accounts (one row a person, made on first use)
create table if not exists public.ai_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' references public.ai_credit_plans(plan),
  subscription_status text not null default 'none' check (subscription_status in ('none','active','expired')),
  subscription_end_date timestamptz,
  next_credit_reset timestamptz,          -- when a paid plan's credits next refill (every 30 days while it lasts)
  credits_balance integer not null default 0 check (credits_balance >= 0),   -- this period's plan credits
  topup_credits integer not null default 0 check (topup_credits >= 0),       -- bought separately, never expire
  daily_credits_used integer not null default 0 check (daily_credits_used >= 0),  -- Free's 50 a day
  daily_reset_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_accounts_plan on public.ai_accounts (plan, subscription_end_date);
alter table public.ai_accounts enable row level security;
revoke all on public.ai_accounts from public, anon, authenticated;

-- ---------------------------------------------------------------- payments (plans and top-ups)
-- References start with aai_ so Primegram's own paystack-webhook leaves them to Aurora AI.
create table if not exists public.ai_payments (
  reference text primary key check (reference ~ '^aai_[0-9a-f]{32}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('plan','topup')),
  plan text references public.ai_credit_plans(plan),
  credits integer not null default 0 check (credits >= 0),
  amount_kes integer not null check (amount_kes > 0),
  status text not null default 'pending' check (status in ('pending','paid','failed','abandoned')),
  channel text,
  note text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  check ((kind = 'plan' and plan is not null and plan <> 'free') or (kind = 'topup' and plan is null and credits > 0))
);
create index if not exists ai_payments_user on public.ai_payments (user_id, created_at desc);
create index if not exists ai_payments_paid on public.ai_payments (status, paid_at desc);
alter table public.ai_payments enable row level security;
revoke all on public.ai_payments from public, anon, authenticated;

-- ---------------------------------------------------------------- every credit in or out
create table if not exists public.ai_credit_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('charge','refund','plan','reset','expire','topup','admin')),
  model text,
  amount integer not null,                     -- change in credits: negative when spent
  from_plan integer not null default 0,        -- the part from plan (or Free's daily) credits
  from_topup integer not null default 0,       -- the part from top-up credits
  long boolean not null default false,         -- charged double for a long chat
  plan text,                                   -- the plan at the time
  balance_after integer,
  topup_after integer,
  reference text,
  note text,
  refunded boolean not null default false,
  refund_of bigint references public.ai_credit_transactions(id),
  at timestamptz not null default now()
);
create index if not exists ai_credit_tx_user on public.ai_credit_transactions (user_id, at desc);
create index if not exists ai_credit_tx_kind on public.ai_credit_transactions (kind, at desc);
create unique index if not exists ai_credit_tx_one_refund on public.ai_credit_transactions (refund_of) where refund_of is not null;
alter table public.ai_credit_transactions enable row level security;
revoke all on public.ai_credit_transactions from public, anon, authenticated;

-- ---------------------------------------------------------------- the account, brought up to date
-- Makes the row if needed and locks it. Ends a paid plan whose time is up (back to Free; its credits go), refills a paid
-- plan's credits every 30 days, and resets Free's daily count at midnight Nairobi time.
create or replace function public._ai_account(p_uid uuid) returns public.ai_accounts
language plpgsql security definer set search_path = public as $$
declare _a public.ai_accounts; _p public.ai_credit_plans; _today date := (now() at time zone 'Africa/Nairobi')::date;
begin
  insert into public.ai_accounts (user_id) values (p_uid) on conflict (user_id) do nothing;
  select * into _a from public.ai_accounts where user_id = p_uid for update;
  if _a.plan <> 'free' and (_a.subscription_end_date is null or _a.subscription_end_date <= now()) then
    if _a.credits_balance > 0 then
      insert into public.ai_credit_transactions (user_id, kind, amount, from_plan, plan, balance_after, topup_after, note)
      values (p_uid, 'expire', -_a.credits_balance, -_a.credits_balance, _a.plan, 0, _a.topup_credits, 'Plan ended');
    end if;
    update public.ai_accounts set plan = 'free', subscription_status = 'expired', credits_balance = 0, next_credit_reset = null,
      updated_at = now() where user_id = p_uid returning * into _a;
  end if;
  if _a.plan <> 'free' and _a.next_credit_reset is not null and _a.next_credit_reset <= now() then
    select * into _p from public.ai_credit_plans where plan = _a.plan;
    -- refill for each 30 days that have started (only the latest refill counts: credits don't roll over)
    while _a.next_credit_reset <= now() loop _a.next_credit_reset := _a.next_credit_reset + interval '30 days'; end loop;
    insert into public.ai_credit_transactions (user_id, kind, amount, from_plan, plan, balance_after, topup_after, note)
    values (p_uid, 'reset', _p.monthly_credits - _a.credits_balance, _p.monthly_credits - _a.credits_balance, _a.plan,
      _p.monthly_credits, _a.topup_credits, 'Monthly credits');
    update public.ai_accounts set credits_balance = _p.monthly_credits, next_credit_reset = _a.next_credit_reset, updated_at = now()
      where user_id = p_uid returning * into _a;
  end if;
  if _a.daily_reset_date < _today then
    update public.ai_accounts set daily_credits_used = 0, daily_reset_date = _today, updated_at = now()
      where user_id = p_uid returning * into _a;
  end if;
  return _a;
end $$;
revoke all on function public._ai_account(uuid) from public, anon, authenticated;

-- Primegram admins use every model without spending credits (their messages are still logged).
create or replace function public._ai_credit_admin(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.has_role(p_uid, 'admin') $$;
revoke all on function public._ai_credit_admin(uuid) from public, anon, authenticated;

-- Someone's credits, plan and allowances as one object (the account must be up to date).
create or replace function public._ai_account_json(_a public.ai_accounts) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _p public.ai_credit_plans; _admin boolean := public._ai_credit_admin(_a.user_id); _plan_left int;
begin
  select * into _p from public.ai_credit_plans where plan = case when _admin then 'max' else _a.plan end;
  _plan_left := case when _a.plan = 'free' then greatest(_p.daily_credits - _a.daily_credits_used, 0) else _a.credits_balance end;
  return jsonb_build_object(
    'plan', _p.plan, 'name', _p.name, 'price_kes', _p.price_kes, 'features', _p.features, 'admin', _admin,
    'subscription_status', _a.subscription_status, 'subscription_end_date', _a.subscription_end_date,
    'next_credit_reset', _a.next_credit_reset,
    'credits_balance', _a.credits_balance, 'topup_credits', _a.topup_credits,
    'daily_credits', _p.daily_credits, 'daily_credits_used', _a.daily_credits_used, 'daily_reset_date', _a.daily_reset_date,
    -- for the usage bar: what this period gives and what is left of it
    'period_credits', case when _a.plan = 'free' then _p.daily_credits else _p.monthly_credits end,
    'plan_left', _plan_left,
    'available', _plan_left + _a.topup_credits);
end $$;
revoke all on function public._ai_account_json(public.ai_accounts) from public, anon, authenticated;

-- ---------------------------------------------------------------- charging (server only)
-- One message on a model, before the AI is called. p_long: the chat with its history is over 8,000 tokens (costs double).
-- Returns {ok: true, tx, cost, ...account} or {ok: false, reason: signin|blocked|bad|model|fast|credits, ...}.
create or replace function public.ai_credit_charge(p_user uuid, p_model text, p_long boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _a public.ai_accounts; _m public.ai_models; _p public.ai_credit_plans; _need public.ai_credit_plans;
  _admin boolean; _cost int; _plan_left int; _fp int; _ft int; _tx bigint; _b public.ai_blocks; _per_min int;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user and coalesce(is_anonymous, false) = false)
     or public.connect_banned(p_user) then
    return jsonb_build_object('ok', false, 'reason', 'signin');
  end if;
  select * into _b from public.ai_blocks where user_id = p_user and (until is null or until > now());
  if found then return jsonb_build_object('ok', false, 'reason', 'blocked', 'until', _b.until, 'note', nullif(_b.reason, '')); end if;
  select * into _m from public.ai_models where id = p_model and enabled;
  if not found then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;

  _a := public._ai_account(p_user);   -- locks the row: charges for one person happen one at a time
  _admin := public._ai_credit_admin(p_user);
  select * into _p from public.ai_credit_plans where plan = case when _admin then 'max' else _a.plan end;
  select * into _need from public.ai_credit_plans where plan = _m.min_plan;
  if _need.rank > _p.rank then
    return jsonb_build_object('ok', false, 'reason', 'model', 'plan', _p.plan, 'needs', _need.plan, 'needs_name', _need.name,
      'model', _m.id, 'model_name', _m.name);
  end if;
  _per_min := case when _p.rank >= 3 then 20 else 10 end;
  if (select count(*) from public.ai_credit_transactions where user_id = p_user and kind = 'charge' and at > clock_timestamp() - interval '1 minute') >= _per_min then
    return jsonb_build_object('ok', false, 'reason', 'fast', 'plan', _p.plan);
  end if;

  _cost := _m.credits * case when coalesce(p_long, false) then 2 else 1 end;
  if _admin then
    _fp := 0; _ft := 0;
  else
    _plan_left := case when _a.plan = 'free' then greatest(_p.daily_credits - _a.daily_credits_used, 0) else _a.credits_balance end;
    if _plan_left + _a.topup_credits < _cost then
      return jsonb_build_object('ok', false, 'reason', 'credits', 'cost', _cost, 'model', _m.id) || public._ai_account_json(_a);
    end if;
    _fp := least(_plan_left, _cost); _ft := _cost - _fp;
    if _a.plan = 'free' then
      update public.ai_accounts set daily_credits_used = daily_credits_used + _fp, topup_credits = topup_credits - _ft, updated_at = now()
        where user_id = p_user returning * into _a;
    else
      update public.ai_accounts set credits_balance = credits_balance - _fp, topup_credits = topup_credits - _ft, updated_at = now()
        where user_id = p_user returning * into _a;
    end if;
  end if;
  insert into public.ai_credit_transactions (user_id, kind, model, amount, from_plan, from_topup, long, plan, balance_after, topup_after, note)
  values (p_user, 'charge', _m.id, -(_fp + _ft), -_fp, -_ft, coalesce(p_long, false), _p.plan, _a.credits_balance, _a.topup_credits,
    case when _admin then 'admin: not charged' end)
  returning id into _tx;
  return jsonb_build_object('ok', true, 'tx', _tx, 'cost', _fp + _ft, 'model', _m.id, 'model_name', _m.name, 'provider', _m.provider,
    'provider_model', _m.provider_model, 'kind', _m.kind) || public._ai_account_json(_a);
end $$;
revoke all on function public.ai_credit_charge(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.ai_credit_charge(uuid, text, boolean) to service_role;

-- Gives a charge back when the AI failed. Once per charge, within a day of it.
create or replace function public.ai_credit_refund(p_tx bigint, p_note text default 'AI failed') returns jsonb
language plpgsql security definer set search_path = public as $$
declare _t public.ai_credit_transactions; _a public.ai_accounts; _fp int; _ft int;
begin
  select * into _t from public.ai_credit_transactions where id = p_tx and kind = 'charge' for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown'); end if;
  if _t.refunded then return jsonb_build_object('ok', true, 'duplicate', true); end if;
  if _t.at < now() - interval '1 day' then return jsonb_build_object('ok', false, 'reason', 'old'); end if;
  _a := public._ai_account(_t.user_id);
  _ft := -_t.from_topup;
  -- plan credits come back only while the same plan period is running (a reset or a new plan already gave a fresh amount)
  _fp := case
    when _t.plan = 'free' and _a.plan = 'free' and _a.daily_reset_date = (_t.at at time zone 'Africa/Nairobi')::date then least(-_t.from_plan, _a.daily_credits_used)
    when _t.plan = _a.plan and _a.plan <> 'free' and (_a.next_credit_reset is null or _t.at > _a.next_credit_reset - interval '30 days') then -_t.from_plan
    else 0 end;
  if _a.plan = 'free' then
    update public.ai_accounts set daily_credits_used = daily_credits_used - _fp, topup_credits = topup_credits + _ft, updated_at = now()
      where user_id = _t.user_id returning * into _a;
  else
    update public.ai_accounts set credits_balance = credits_balance + _fp, topup_credits = topup_credits + _ft, updated_at = now()
      where user_id = _t.user_id returning * into _a;
  end if;
  update public.ai_credit_transactions set refunded = true where id = p_tx;
  insert into public.ai_credit_transactions (user_id, kind, model, amount, from_plan, from_topup, plan, balance_after, topup_after, refund_of, note)
  values (_t.user_id, 'refund', _t.model, _fp + _ft, _fp, _ft, _a.plan, _a.credits_balance, _a.topup_credits, p_tx, left(coalesce(p_note, ''), 200));
  return jsonb_build_object('ok', true, 'refunded', _fp + _ft) || public._ai_account_json(_a);
end $$;
revoke all on function public.ai_credit_refund(bigint, text) from public, anon, authenticated;
grant execute on function public.ai_credit_refund(bigint, text) to service_role;

-- ---------------------------------------------------------------- paying (server only)
-- Starts a payment: a plan at its price, or a top-up (KSh 100 or more, in whole hundreds: 100 KES = 1,000 credits).
create or replace function public.ai_payment_create(p_user uuid, p_kind text, p_plan text default null, p_kes integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare _p public.ai_credit_plans; _ref text := 'aai_' || replace(gen_random_uuid()::text, '-', ''); _kes int; _credits int := 0;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user and coalesce(is_anonymous, false) = false) then
    raise exception 'Sign in first';
  end if;
  if (select count(*) from public.ai_payments where user_id = p_user and status = 'pending' and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many payments started. Finish or wait for the ones you started.';
  end if;
  if p_kind = 'plan' then
    select * into _p from public.ai_credit_plans where plan = p_plan and plan <> 'free';
    if not found then raise exception 'Choose a paid plan'; end if;
    _kes := _p.price_kes;
  elsif p_kind = 'topup' then
    if p_kes is null or p_kes < 100 or p_kes > 50000 or p_kes % 100 <> 0 then raise exception 'Top up between KSh 100 and KSh 50,000, in hundreds'; end if;
    _kes := p_kes; _credits := p_kes * 10;
  else
    raise exception 'Unknown payment';
  end if;
  insert into public.ai_payments (reference, user_id, kind, plan, credits, amount_kes)
  values (_ref, p_user, p_kind, case when p_kind = 'plan' then p_plan end, _credits, _kes);
  return jsonb_build_object('reference', _ref, 'kind', p_kind, 'plan', case when p_kind = 'plan' then p_plan end, 'credits', _credits, 'amount_kes', _kes);
end $$;
revoke all on function public.ai_payment_create(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.ai_payment_create(uuid, text, text, integer) to service_role;

-- Once Paystack confirms a payment (the webhook, or a check when the person comes back). Runs once per reference.
-- A plan: the same plan still running gets 30 more days (its credits refill when each 30 days start); otherwise the plan
-- starts now with a fresh 30 days and its full credits (what was left of the old plan's credits goes). A top-up adds credits.
create or replace function public._ai_payment_paid(p_reference text, p_gross numeric, p_channel text, p_fee numeric, p_raw jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare _pay public.ai_payments; _p public.ai_credit_plans; _a public.ai_accounts; _old int;
begin
  select * into _pay from public.ai_payments where reference = p_reference for update;
  if not found then raise exception 'Unknown payment'; end if;
  if _pay.status = 'paid' then
    _a := public._ai_account(_pay.user_id);
    return jsonb_build_object('status', 'success', 'duplicate', true, 'kind', _pay.kind, 'plan', _a.plan);
  end if;
  if p_gross + 0.01 < _pay.amount_kes then
    update public.ai_payments set status = 'failed', note = 'Paid less than the price' where reference = p_reference;
    return jsonb_build_object('status', 'failed', 'error', 'Paid less than the price');
  end if;
  _a := public._ai_account(_pay.user_id);
  if _pay.kind = 'plan' then
    select * into _p from public.ai_credit_plans where plan = _pay.plan;
    if _a.plan = _p.plan and _a.subscription_status = 'active' and _a.subscription_end_date > now() then
      update public.ai_accounts set subscription_end_date = subscription_end_date + interval '30 days', updated_at = now()
        where user_id = _pay.user_id returning * into _a;
      insert into public.ai_credit_transactions (user_id, kind, amount, plan, balance_after, topup_after, reference, note)
      values (_pay.user_id, 'plan', 0, _p.plan, _a.credits_balance, _a.topup_credits, p_reference, _p.name || ': 30 more days');
    else
      _old := case when _a.plan = 'free' then 0 else _a.credits_balance end;
      update public.ai_accounts set plan = _p.plan, subscription_status = 'active', subscription_end_date = now() + interval '30 days',
        next_credit_reset = now() + interval '30 days', credits_balance = _p.monthly_credits, updated_at = now()
        where user_id = _pay.user_id returning * into _a;
      insert into public.ai_credit_transactions (user_id, kind, amount, from_plan, plan, balance_after, topup_after, reference, note)
      values (_pay.user_id, 'plan', _p.monthly_credits - _old, _p.monthly_credits - _old, _p.plan, _a.credits_balance, _a.topup_credits,
        p_reference, _p.name || ' plan started');
    end if;
  else
    update public.ai_accounts set topup_credits = topup_credits + _pay.credits, updated_at = now()
      where user_id = _pay.user_id returning * into _a;
    insert into public.ai_credit_transactions (user_id, kind, amount, from_topup, plan, balance_after, topup_after, reference, note)
    values (_pay.user_id, 'topup', _pay.credits, _pay.credits, _a.plan, _a.credits_balance, _a.topup_credits, p_reference,
      'Top-up KSh ' || _pay.amount_kes);
  end if;
  update public.ai_payments set status = 'paid', paid_at = now(), channel = left(p_channel, 40) where reference = p_reference;
  -- Primegram's receipts, as for the older Aurora AI plans (all of it is Primegram's, no creator share)
  insert into public.transactions (reference, payment_type, buyer_id, gross_kes, platform_fee_kes, creator_net_kes,
    paystack_fee_kes, channel, status, item, raw)
  values (p_reference, 'premium', _pay.user_id, p_gross, p_gross, 0, coalesce(p_fee, 0), p_channel, 'success',
    case when _pay.kind = 'plan' then 'Aurora AI ' || _p.name else 'Aurora AI credits (' || _pay.credits || ')' end,
    coalesce(p_raw, '{}'::jsonb) || jsonb_build_object('product', 'aurora_ai', 'kind', _pay.kind, 'plan', _pay.plan, 'credits', _pay.credits))
  on conflict (reference) do nothing;
  return jsonb_build_object('status', 'success', 'duplicate', false, 'kind', _pay.kind, 'plan', _a.plan, 'credits', _pay.credits)
    || public._ai_account_json(_a);
end $$;
revoke all on function public._ai_payment_paid(text, numeric, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public._ai_payment_paid(text, numeric, text, numeric, jsonb) to service_role;

-- Paystack says it failed (or it was never finished).
create or replace function public._ai_payment_failed(p_reference text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.ai_payments set status = 'failed', note = left(coalesce(p_note, ''), 200) where reference = p_reference and status = 'pending';
  return jsonb_build_object('status', coalesce((select status from public.ai_payments where reference = p_reference), 'unknown'));
end $$;
revoke all on function public._ai_payment_failed(text, text) from public, anon, authenticated;
grant execute on function public._ai_payment_failed(text, text) to service_role;

-- Tidies up: plans whose time is up go back to Free, and payments left unfinished for a day are marked abandoned.
-- Accounts are also brought up to date whenever they are used, so this only keeps the numbers right for admins.
create or replace function public.ai_credits_maintenance() returns jsonb
language plpgsql security definer set search_path = public as $$
declare _u uuid; _n int := 0; _old int;
begin
  for _u in select user_id from public.ai_accounts where plan <> 'free' and (subscription_end_date is null or subscription_end_date <= now()
      or next_credit_reset <= now()) limit 1000 loop
    perform public._ai_account(_u); _n := _n + 1;
  end loop;
  update public.ai_payments set status = 'abandoned' where status = 'pending' and created_at < now() - interval '1 day';
  get diagnostics _old = row_count;
  return jsonb_build_object('accounts', _n, 'abandoned', _old);
end $$;
revoke all on function public.ai_credits_maintenance() from public, anon, authenticated;
grant execute on function public.ai_credits_maintenance() to service_role;

-- ---------------------------------------------------------------- for the app
create or replace function public.ai_credit_plans_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('plan', plan, 'name', name, 'price_kes', price_kes, 'monthly_credits', monthly_credits,
    'daily_credits', daily_credits, 'rank', rank, 'features', features, 'popular', popular) order by rank), '[]'::jsonb)
  from public.ai_credit_plans
$$;
revoke all on function public.ai_credit_plans_list() from public;
grant execute on function public.ai_credit_plans_list() to anon, authenticated;

-- Switched-on models (without the providers' own model names, which stay on the server).
create or replace function public.ai_models_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'provider', m.provider, 'kind', m.kind,
    'min_plan', m.min_plan, 'credits', m.credits, 'tagline', m.tagline) order by m.sort), '[]'::jsonb)
  from public.ai_models m where m.enabled
$$;
revoke all on function public.ai_models_list() from public;
grant execute on function public.ai_models_list() to anon, authenticated;

-- Your plan and credits. Null when not signed in (or anonymous, or banned).
create or replace function public.ai_my_account() returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _a public.ai_accounts; _b public.ai_blocks;
begin
  if _uid is null then return null; end if;
  _a := public._ai_account(_uid);
  select * into _b from public.ai_blocks where user_id = _uid and (until is null or until > now());
  return public._ai_account_json(_a) || jsonb_build_object('blocked', _b.user_id is not null, 'blocked_until', _b.until,
    'blocked_note', nullif(_b.reason, ''));
end $$;
revoke all on function public.ai_my_account() from public, anon;
grant execute on function public.ai_my_account() to authenticated;

create or replace function public.ai_my_payments(p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('reference', reference, 'kind', kind, 'plan', plan, 'credits', credits,
      'amount_kes', amount_kes, 'status', status, 'channel', channel, 'created_at', created_at, 'paid_at', paid_at) order by created_at desc)
    from (select * from public.ai_payments where user_id = _uid order by created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) x), '[]'::jsonb);
end $$;
revoke all on function public.ai_my_payments(int) from public, anon;
grant execute on function public.ai_my_payments(int) to authenticated;

create or replace function public.ai_my_credit_history(p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'model', model, 'amount', amount, 'long', long,
      'plan', plan, 'refunded', refunded, 'note', note, 'at', at) order by at desc)
    from (select * from public.ai_credit_transactions where user_id = _uid order by at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) x), '[]'::jsonb);
end $$;
revoke all on function public.ai_my_credit_history(int) from public, anon;
grant execute on function public.ai_my_credit_history(int) to authenticated;

-- ---------------------------------------------------------------- for admins (Primegram admins only, checked here)
create or replace function public.ai_admin_credit_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return jsonb_build_object(
    'users_by_plan', (select coalesce(jsonb_object_agg(plan, n), '{}'::jsonb) from (
      select case when plan <> 'free' and subscription_end_date > now() then plan else 'free' end as plan, count(*) n
      from public.ai_accounts group by 1) x),
    'members', (select count(*) from auth.users where coalesce(is_anonymous, false) = false),
    'revenue_all', (select coalesce(sum(amount_kes), 0) from public.ai_payments where status = 'paid'),
    'revenue_30d', (select coalesce(sum(amount_kes), 0) from public.ai_payments where status = 'paid' and paid_at > now() - interval '30 days'),
    'revenue_plans_30d', (select coalesce(sum(amount_kes), 0) from public.ai_payments where status = 'paid' and kind = 'plan' and paid_at > now() - interval '30 days'),
    'revenue_topups_30d', (select coalesce(sum(amount_kes), 0) from public.ai_payments where status = 'paid' and kind = 'topup' and paid_at > now() - interval '30 days'),
    'payments_30d', (select count(*) from public.ai_payments where status = 'paid' and paid_at > now() - interval '30 days'),
    'credits_by_model_30d', (select coalesce(jsonb_object_agg(model, used), '{}'::jsonb) from (
      select model, -sum(amount) used from public.ai_credit_transactions
      where kind in ('charge','refund') and model is not null and at > now() - interval '30 days' group by model) x),
    'messages_by_model_30d', (select coalesce(jsonb_object_agg(model, n), '{}'::jsonb) from (
      select model, count(*) n from public.ai_credit_transactions where kind = 'charge' and not refunded and at > now() - interval '30 days' group by model) x),
    'credits_used_24h', (select coalesce(-sum(amount), 0) from public.ai_credit_transactions where kind in ('charge','refund') and at > now() - interval '24 hours'),
    'topup_credits_outstanding', (select coalesce(sum(topup_credits), 0) from public.ai_accounts)
  );
end $$;
revoke all on function public.ai_admin_credit_stats() from public, anon;
grant execute on function public.ai_admin_credit_stats() to authenticated;

-- People with their plan and credits, optionally only one plan or matching a name, username or email.
create or replace function public.ai_admin_credit_users(p_plan text default null, p_query text default '', p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _q text := lower(trim(coalesce(p_query, '')));
begin
  perform public._ai_admin();
  perform public.ai_credits_maintenance();
  return coalesce((select jsonb_agg(row_to_json(t)::jsonb) from (
    select u.id as user_id, coalesce(p.display_name, p.username, u.email, '') as name, p.username, u.email,
      coalesce(a.plan, 'free') as plan, a.subscription_status, a.subscription_end_date,
      coalesce(a.credits_balance, 0) as credits_balance, coalesce(a.topup_credits, 0) as topup_credits,
      coalesce(a.daily_credits_used, 0) as daily_credits_used
    from auth.users u
    left join public.ai_accounts a on a.user_id = u.id
    left join public.profiles p on p.user_id = u.id
    where coalesce(u.is_anonymous, false) = false
      and (p_plan is null or coalesce(a.plan, 'free') = p_plan)
      and (_q = '' or lower(coalesce(p.display_name, '')) like '%' || _q || '%' or lower(coalesce(p.username, '')) like '%' || _q || '%'
        or lower(coalesce(u.email, '')) like '%' || _q || '%')
    order by a.updated_at desc nulls last
    limit least(greatest(coalesce(p_limit, 50), 1), 200)) t), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_credit_users(text, text, int) from public, anon;
grant execute on function public.ai_admin_credit_users(text, text, int) to authenticated;

-- Adds top-up credits to someone (they never expire), or takes some away with a negative number.
create or replace function public.ai_admin_add_credits(p_user uuid, p_credits int, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _a public.ai_accounts; _change int;
begin
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'No such member'; end if;
  if p_credits is null or p_credits = 0 or abs(p_credits) > 1000000 then raise exception 'Choose up to 1,000,000 credits'; end if;
  _a := public._ai_account(p_user);
  _change := greatest(p_credits, -_a.topup_credits);
  update public.ai_accounts set topup_credits = topup_credits + _change, updated_at = now() where user_id = p_user returning * into _a;
  insert into public.ai_credit_transactions (user_id, kind, amount, from_topup, plan, balance_after, topup_after, note)
  values (p_user, 'admin', _change, _change, _a.plan, _a.credits_balance, _a.topup_credits, left(coalesce(p_note, ''), 300));
  insert into public.ai_admin_log (admin_id, action, target, detail)
  values (_admin, 'credits_added', p_user, jsonb_build_object('credits', _change, 'note', left(coalesce(p_note, ''), 300)));
  return public._ai_account_json(_a);
end $$;
revoke all on function public.ai_admin_add_credits(uuid, int, text) from public, anon;
grant execute on function public.ai_admin_add_credits(uuid, int, text) to authenticated;

-- Gives someone a plan for p_days days with its full credits, or puts them back on Free with p_plan = 'free'.
create or replace function public.ai_admin_set_credit_plan(p_user uuid, p_plan text, p_days int default 30, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _a public.ai_accounts; _p public.ai_credit_plans;
begin
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'No such member'; end if;
  select * into _p from public.ai_credit_plans where plan = p_plan;
  if not found then raise exception 'No such plan'; end if;
  _a := public._ai_account(p_user);
  if p_plan = 'free' then
    if _a.credits_balance > 0 then
      insert into public.ai_credit_transactions (user_id, kind, amount, from_plan, plan, balance_after, topup_after, note)
      values (p_user, 'expire', -_a.credits_balance, -_a.credits_balance, _a.plan, 0, _a.topup_credits, 'Plan removed by an admin');
    end if;
    update public.ai_accounts set plan = 'free', subscription_status = 'none', subscription_end_date = null, next_credit_reset = null,
      credits_balance = 0, updated_at = now() where user_id = p_user returning * into _a;
  else
    if p_days is null or p_days < 1 or p_days > 3660 then raise exception 'Choose between 1 and 3660 days'; end if;
    update public.ai_accounts set plan = p_plan, subscription_status = 'active', subscription_end_date = now() + make_interval(days => p_days),
      next_credit_reset = now() + interval '30 days', credits_balance = _p.monthly_credits, updated_at = now()
      where user_id = p_user returning * into _a;
    insert into public.ai_credit_transactions (user_id, kind, amount, from_plan, plan, balance_after, topup_after, note)
    values (p_user, 'admin', _p.monthly_credits, _p.monthly_credits, p_plan, _a.credits_balance, _a.topup_credits,
      left('Plan given by an admin. ' || coalesce(p_note, ''), 300));
  end if;
  insert into public.ai_admin_log (admin_id, action, target, detail)
  values (_admin, 'credit_plan_set', p_user, jsonb_build_object('plan', p_plan, 'days', p_days, 'note', left(coalesce(p_note, ''), 300)));
  return public._ai_account_json(_a);
end $$;
revoke all on function public.ai_admin_set_credit_plan(uuid, text, int, text) from public, anon;
grant execute on function public.ai_admin_set_credit_plan(uuid, text, int, text) to authenticated;

-- Switches a model on or off, or changes its price (for when a provider's key is added on the server).
create or replace function public.ai_admin_set_model(p_model text, p_enabled boolean default null, p_credits int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _m public.ai_models;
begin
  if p_credits is not null and (p_credits < 0 or p_credits > 1000) then raise exception 'Choose 0 to 1000 credits'; end if;
  update public.ai_models set enabled = coalesce(p_enabled, enabled), credits = coalesce(p_credits, credits) where id = p_model returning * into _m;
  if not found then raise exception 'No such model'; end if;
  insert into public.ai_admin_log (admin_id, action, detail)
  values (_admin, 'model_set', jsonb_build_object('model', p_model, 'enabled', _m.enabled, 'credits', _m.credits));
  return jsonb_build_object('id', _m.id, 'enabled', _m.enabled, 'credits', _m.credits);
end $$;
revoke all on function public.ai_admin_set_model(text, boolean, int) from public, anon;
grant execute on function public.ai_admin_set_model(text, boolean, int) to authenticated;

notify pgrst, 'reload schema';
