-- Aurora AI admin tools: Primegram admins can give people a plan, take it away, block them from Aurora AI (only Aurora
-- AI: their Primegram X account is untouched), reset their usage, and see members, payments and stats. Every admin
-- action is logged. Everything here checks public.has_role(auth.uid(), 'admin') on the server.

-- ---------------------------------------------------------------- blocks and the log
create table if not exists public.ai_blocks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null default '' check (length(reason) <= 300),
  until timestamptz,                      -- null: until an admin unblocks them
  by_admin uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.ai_blocks enable row level security;
revoke all on public.ai_blocks from public, anon, authenticated;

create table if not exists public.ai_admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null,
  target uuid references auth.users(id) on delete set null,
  detail jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index if not exists ai_admin_log_at on public.ai_admin_log (at desc);
alter table public.ai_admin_log enable row level security;
revoke all on public.ai_admin_log from public, anon, authenticated;

create or replace function public.ai_blocked(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ai_blocks where user_id = p_uid and (until is null or until > now()))
$$;
revoke all on function public.ai_blocked(uuid) from public, anon, authenticated;

-- The signed-in admin, or an error.
create or replace function public._ai_admin() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := auth.uid();
begin
  if _uid is null or not public.has_role(_uid, 'admin') then raise exception 'Admins only' using errcode = '42501'; end if;
  return _uid;
end $$;
revoke all on function public._ai_admin() from public, anon, authenticated;

-- ---------------------------------------------------------------- blocked people can't ask (plan turn and my plan)
create or replace function public.ai_plan_turn(p_model text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := public.ai_my_uid();
  _units int := public.ai_model_units(p_model);
  _p public.ai_plans;
  _used int; _oldest timestamptz; _needs text; _per_min int; _block public.ai_blocks;
begin
  if _uid is null then return null; end if;
  select * into _block from public.ai_blocks where user_id = _uid and (until is null or until > now());
  if found then return jsonb_build_object('ok', false, 'reason', 'blocked', 'until', _block.until, 'note', _block.reason); end if;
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

create or replace function public.ai_my_plan() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _p public.ai_plans; _until timestamptz; _used int; _oldest timestamptz;
  _block public.ai_blocks;
begin
  if _uid is null then return null; end if;
  select * into _p from public.ai_plans where plan = public.ai_plan_of(_uid);
  select until into _until from public.ai_subscriptions where user_id = _uid and plan = _p.plan and until > now();
  select coalesce(sum(units), 0), min(at) into _used, _oldest from public.ai_model_turns
    where user_id = _uid and at > now() - make_interval(hours => _p.window_hours);
  select * into _block from public.ai_blocks where user_id = _uid and (until is null or until > now());
  return jsonb_build_object('plan', _p.plan, 'name', _p.name, 'price_kes', _p.price_kes, 'models', _p.models,
    'until', _until, 'admin', public.has_role(_uid, 'admin'), 'window_hours', _p.window_hours, 'limit', _p.window_units,
    'used', _used, 'left', greatest(_p.window_units - _used, 0),
    'resets_at', case when _oldest is null then null else _oldest + make_interval(hours => _p.window_hours) end,
    'blocked', _block.user_id is not null, 'blocked_until', _block.until, 'blocked_note', _block.reason);
end $$;
revoke all on function public.ai_my_plan() from public, anon;
grant execute on function public.ai_my_plan() to authenticated;

-- ---------------------------------------------------------------- what admins see
-- Members: everyone with a Primegram profile, newest activity first, filtered by name, username or email.
create or replace function public.ai_admin_users(p_query text default '', p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _q text := '%' || lower(trim(coalesce(p_query, ''))) || '%';
begin
  perform public._ai_admin();
  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.last_used desc nulls last, t.joined desc)
    from (
      select u.id as user_id, coalesce(p.display_name, '') as name, coalesce(p.username, '') as username,
        coalesce(u.email, '') as email, p.avatar_url as avatar, u.created_at as joined,
        public.has_role(u.id, 'admin') as admin,
        public.ai_plan_of(u.id) as plan,
        (select until from public.ai_subscriptions s where s.user_id = u.id and s.until > now()) as until,
        b.user_id is not null as blocked, b.until as blocked_until, b.reason as blocked_note,
        (select coalesce(sum(units), 0) from public.ai_model_turns m where m.user_id = u.id and m.at > now() - interval '24 hours') as used_24h,
        (select max(at) from public.ai_model_turns m where m.user_id = u.id) as last_used,
        (select coalesce(sum(amount_kes), 0) from public.ai_plan_payments pp where pp.user_id = u.id and pp.status = 'paid') as paid_kes
      from auth.users u
      left join public.profiles p on p.user_id = u.id
      left join public.ai_blocks b on b.user_id = u.id and (b.until is null or b.until > now())
      where coalesce(u.is_anonymous, false) = false
        and (_q = '%%' or lower(coalesce(p.display_name, '')) like _q or lower(coalesce(p.username, '')) like _q
             or lower(coalesce(u.email, '')) like _q or u.id::text = trim(p_query))
      order by (select max(at) from public.ai_model_turns m where m.user_id = u.id) desc nulls last, u.created_at desc
      limit least(greatest(coalesce(p_limit, 50), 1), 200)
    ) t), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_users(text, int) from public, anon;
grant execute on function public.ai_admin_users(text, int) to authenticated;

-- Numbers for the overview.
create or replace function public.ai_admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return jsonb_build_object(
    'members', (select count(*) from auth.users where coalesce(is_anonymous, false) = false),
    'active_24h', (select count(distinct user_id) from public.ai_model_turns where at > now() - interval '24 hours'),
    'questions_24h', (select count(*) from public.ai_model_turns where at > now() - interval '24 hours'),
    'questions_7d', (select count(*) from public.ai_model_turns where at > now() - interval '7 days'),
    'by_model_7d', (select coalesce(jsonb_object_agg(model, n), '{}'::jsonb) from
      (select model, count(*) n from public.ai_model_turns where at > now() - interval '7 days' group by model) x),
    'plans', (select coalesce(jsonb_object_agg(plan, n), '{}'::jsonb) from
      (select plan, count(*) n from public.ai_subscriptions where until > now() group by plan) x),
    'revenue_30d', (select coalesce(sum(amount_kes), 0) from public.ai_plan_payments where status = 'paid' and paid_at > now() - interval '30 days'),
    'revenue_all', (select coalesce(sum(amount_kes), 0) from public.ai_plan_payments where status = 'paid'),
    'payments_30d', (select count(*) from public.ai_plan_payments where status = 'paid' and paid_at > now() - interval '30 days'),
    'blocked', (select count(*) from public.ai_blocks where until is null or until > now()),
    'guest_questions_24h', (select count(*) from public.ai_free_turns where who like 'd:%' and at > now() - interval '24 hours')
  );
end $$;
revoke all on function public.ai_admin_stats() from public, anon;
grant execute on function public.ai_admin_stats() to authenticated;

-- Recent plan payments.
create or replace function public.ai_admin_payments(p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return coalesce((select jsonb_agg(row_to_json(t)::jsonb order by t.created_at desc) from (
    select pp.reference, pp.user_id, coalesce(p.display_name, p.username, u.email, '') as name, pp.plan, pp.amount_kes,
      pp.status, pp.created_at, pp.paid_at
    from public.ai_plan_payments pp
    left join public.profiles p on p.user_id = pp.user_id
    left join auth.users u on u.id = pp.user_id
    order by pp.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) t), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_payments(int) from public, anon;
grant execute on function public.ai_admin_payments(int) to authenticated;

-- What admins have done.
create or replace function public.ai_admin_activity(p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return coalesce((select jsonb_agg(row_to_json(t)::jsonb order by t.at desc) from (
    select l.id, l.action, l.detail, l.at, l.target,
      coalesce(pa.display_name, pa.username, '') as admin_name,
      coalesce(pt.display_name, pt.username, ut.email, '') as target_name
    from public.ai_admin_log l
    left join public.profiles pa on pa.user_id = l.admin_id
    left join public.profiles pt on pt.user_id = l.target
    left join auth.users ut on ut.id = l.target
    order by l.at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) t), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_activity(int) from public, anon;
grant execute on function public.ai_admin_activity(int) to authenticated;

-- ---------------------------------------------------------------- what admins can do
-- Give someone a plan for p_days days (from now, or added to the same plan they already have), or take it away
-- with p_plan = 'free'.
create or replace function public.ai_admin_set_plan(p_user uuid, p_plan text, p_days int default 30, p_note text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _sub public.ai_subscriptions; _until timestamptz;
begin
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'No such member'; end if;
  if p_plan = 'free' then
    delete from public.ai_subscriptions where user_id = p_user;
    insert into public.ai_admin_log (admin_id, action, target, detail) values (_admin, 'plan_removed', p_user, jsonb_build_object('note', left(coalesce(p_note, ''), 300)));
    return jsonb_build_object('plan', 'free', 'until', null);
  end if;
  if not exists (select 1 from public.ai_plans where plan = p_plan) then raise exception 'No such plan'; end if;
  if p_days is null or p_days < 1 or p_days > 3660 then raise exception 'Choose between 1 and 3660 days'; end if;
  select * into _sub from public.ai_subscriptions where user_id = p_user for update;
  _until := case when _sub.user_id is not null and _sub.plan = p_plan and _sub.until > now() then _sub.until else now() end
    + make_interval(days => p_days);
  insert into public.ai_subscriptions (user_id, plan, until, updated_at) values (p_user, p_plan, _until, now())
    on conflict (user_id) do update set plan = excluded.plan, until = excluded.until, updated_at = now();
  insert into public.ai_admin_log (admin_id, action, target, detail)
    values (_admin, 'plan_given', p_user, jsonb_build_object('plan', p_plan, 'days', p_days, 'until', _until, 'note', left(coalesce(p_note, ''), 300)));
  return jsonb_build_object('plan', p_plan, 'until', _until);
end $$;
revoke all on function public.ai_admin_set_plan(uuid, text, int, text) from public, anon;
grant execute on function public.ai_admin_set_plan(uuid, text, int, text) to authenticated;

-- Block someone from Aurora AI for p_days days (null: until unblocked). Admins can't be blocked.
create or replace function public.ai_admin_block(p_user uuid, p_reason text default '', p_days int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _until timestamptz;
begin
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'No such member'; end if;
  if public.has_role(p_user, 'admin') then raise exception 'Admins can''t be blocked'; end if;
  if p_days is not null and (p_days < 1 or p_days > 3660) then raise exception 'Choose between 1 and 3660 days'; end if;
  _until := case when p_days is null then null else now() + make_interval(days => p_days) end;
  insert into public.ai_blocks (user_id, reason, until, by_admin, created_at) values (p_user, left(coalesce(p_reason, ''), 300), _until, _admin, now())
    on conflict (user_id) do update set reason = excluded.reason, until = excluded.until, by_admin = excluded.by_admin, created_at = now();
  insert into public.ai_admin_log (admin_id, action, target, detail)
    values (_admin, 'blocked', p_user, jsonb_build_object('reason', left(coalesce(p_reason, ''), 300), 'until', _until));
  return jsonb_build_object('blocked', true, 'until', _until);
end $$;
revoke all on function public.ai_admin_block(uuid, text, int) from public, anon;
grant execute on function public.ai_admin_block(uuid, text, int) to authenticated;

create or replace function public.ai_admin_unblock(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin();
begin
  delete from public.ai_blocks where user_id = p_user;
  insert into public.ai_admin_log (admin_id, action, target) values (_admin, 'unblocked', p_user);
  return jsonb_build_object('blocked', false);
end $$;
revoke all on function public.ai_admin_unblock(uuid) from public, anon;
grant execute on function public.ai_admin_unblock(uuid) to authenticated;

-- Give someone their full allowance back now.
create or replace function public.ai_admin_reset_usage(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _n int;
begin
  delete from public.ai_model_turns where user_id = p_user;
  get diagnostics _n = row_count;
  insert into public.ai_admin_log (admin_id, action, target, detail) values (_admin, 'usage_reset', p_user, jsonb_build_object('questions', _n));
  return jsonb_build_object('cleared', _n);
end $$;
revoke all on function public.ai_admin_reset_usage(uuid) from public, anon;
grant execute on function public.ai_admin_reset_usage(uuid) to authenticated;
