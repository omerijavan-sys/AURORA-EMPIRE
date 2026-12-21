-- Aurora AI 4.0 credits, step 5: what the admin screen reads. Builds on 20261222090000_aurora_ai_credits.sql
-- (ai_accounts, ai_payments, ai_credit_transactions, ai_models) and 20261217150000_aurora_ai_admin.sql (ai_blocks,
-- ai_admin_log, _ai_admin). Every function here checks for a Primegram X admin itself, so the screen holds no power.
-- Safe to run more than once.

-- The plan someone is on right now (a paid plan that has ended counts as Free until maintenance moves them).
create or replace function public._ai_plan_now(a public.ai_accounts) returns text
language sql stable set search_path = public as $$
  select case when a.plan is null or a.plan = 'free' or a.subscription_end_date is null or a.subscription_end_date <= now()
    then 'free' else a.plan end
$$;
revoke all on function public._ai_plan_now(public.ai_accounts) from public, anon, authenticated;

-- Credits someone can spend right now, without touching their account.
create or replace function public._ai_available_now(a public.ai_accounts) returns integer
language sql stable set search_path = public as $$
  select case when public._ai_plan_now(a) = 'free'
    then greatest((select daily_credits from public.ai_credit_plans where plan = 'free')
      - case when a.daily_reset_date = (now() at time zone 'Africa/Nairobi')::date then a.daily_credits_used else 0 end, 0)
    else a.credits_balance end + a.topup_credits
$$;
revoke all on function public._ai_available_now(public.ai_accounts) from public, anon, authenticated;

-- ---------------------------------------------------------------- the overview
create or replace function public.ai_admin_credit_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _members int; _by_plan jsonb; _paid int;
begin
  perform public._ai_admin();
  select count(*) into _members from auth.users where coalesce(is_anonymous, false) = false;
  select coalesce(jsonb_object_agg(plan, n), '{}'::jsonb), coalesce(sum(n), 0) into _by_plan, _paid from (
    select public._ai_plan_now(a) as plan, count(*) n from public.ai_accounts a
    join auth.users u on u.id = a.user_id and coalesce(u.is_anonymous, false) = false
    where public._ai_plan_now(a) <> 'free' group by 1) x;
  return jsonb_build_object(
    'members', _members,
    'users_by_plan', _by_plan || jsonb_build_object('free', greatest(_members - _paid, 0)),
    'paid_members', _paid,
    'active_24h', (select count(distinct user_id) from public.ai_credit_transactions where kind = 'charge' and at > now() - interval '24 hours'),
    'messages_24h', (select count(*) from public.ai_credit_transactions where kind = 'charge' and not refunded and at > now() - interval '24 hours'),
    'credits_used_24h', (select coalesce(-sum(amount), 0) from public.ai_credit_transactions where kind in ('charge','refund') and at > now() - interval '24 hours'),
    'credits_used_30d', (select coalesce(-sum(amount), 0) from public.ai_credit_transactions where kind in ('charge','refund') and at > now() - interval '30 days'),
    'revenue_all', (select coalesce(sum(amount_kes), 0) from public.ai_payments where status = 'paid'),
    'revenue_30d', (select coalesce(sum(amount_kes), 0) from public.ai_payments where status = 'paid' and paid_at > now() - interval '30 days'),
    'revenue_plans_30d', (select coalesce(sum(amount_kes), 0) from public.ai_payments where status = 'paid' and kind = 'plan' and paid_at > now() - interval '30 days'),
    'revenue_topups_30d', (select coalesce(sum(amount_kes), 0) from public.ai_payments where status = 'paid' and kind = 'topup' and paid_at > now() - interval '30 days'),
    'revenue_by_plan_30d', (select coalesce(jsonb_object_agg(plan, kes), '{}'::jsonb) from (
      select plan, sum(amount_kes) kes from public.ai_payments where status = 'paid' and kind = 'plan' and paid_at > now() - interval '30 days' group by plan) x),
    'payments_30d', (select count(*) from public.ai_payments where status = 'paid' and paid_at > now() - interval '30 days'),
    'credits_by_model_30d', (select coalesce(jsonb_object_agg(model, used), '{}'::jsonb) from (
      select model, -sum(amount) used from public.ai_credit_transactions
      where kind in ('charge','refund') and model is not null and at > now() - interval '30 days' group by model) x),
    'messages_by_model_30d', (select coalesce(jsonb_object_agg(model, n), '{}'::jsonb) from (
      select model, count(*) n from public.ai_credit_transactions where kind = 'charge' and not refunded and at > now() - interval '30 days' group by model) x),
    'topup_credits_outstanding', (select coalesce(sum(topup_credits), 0) from public.ai_accounts),
    'blocked', (select count(*) from public.ai_blocks where until is null or until > now())
  );
end $$;
revoke all on function public.ai_admin_credit_stats() from public, anon;
grant execute on function public.ai_admin_credit_stats() to authenticated;

-- ---------------------------------------------------------------- members
-- Everyone (not guests) with their plan, credits, block, use and what they paid. p_plan picks one plan (as it is
-- now); p_query matches a name, username, email or an exact id. Most recently active first.
create or replace function public.ai_admin_credit_users(p_plan text default null, p_query text default '', p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _q text := lower(trim(coalesce(p_query, '')));
begin
  perform public._ai_admin();
  perform public.ai_credits_maintenance();
  return coalesce((select jsonb_agg(row_to_json(t)::jsonb) from (
    select u.id as user_id, coalesce(p.display_name, '') as name, coalesce(p.username, '') as username, coalesce(u.email, '') as email,
      p.avatar_url as avatar, u.created_at as joined, public.has_role(u.id, 'admin') as admin,
      case when a.user_id is null then 'free' else public._ai_plan_now(a) end as plan,
      coalesce(a.subscription_status, 'none') as subscription_status, a.subscription_end_date, a.next_credit_reset,
      coalesce(a.credits_balance, 0) as credits_balance, coalesce(a.topup_credits, 0) as topup_credits,
      case when a.user_id is null then (select daily_credits from public.ai_credit_plans where plan = 'free') else public._ai_available_now(a) end as available,
      b.user_id is not null as blocked, b.until as blocked_until, nullif(b.reason, '') as blocked_note,
      (select coalesce(-sum(amount), 0) from public.ai_credit_transactions t where t.user_id = u.id and t.kind in ('charge','refund') and t.at > now() - interval '30 days') as used_30d,
      (select max(at) from public.ai_credit_transactions t where t.user_id = u.id and t.kind = 'charge') as last_used,
      (select coalesce(sum(amount_kes), 0) from public.ai_payments pp where pp.user_id = u.id and pp.status = 'paid') as paid_kes
    from auth.users u
    left join public.ai_accounts a on a.user_id = u.id
    left join public.profiles p on p.user_id = u.id
    left join public.ai_blocks b on b.user_id = u.id and (b.until is null or b.until > now())
    where coalesce(u.is_anonymous, false) = false
      and (p_plan is null or (case when a.user_id is null then 'free' else public._ai_plan_now(a) end) = p_plan)
      and (_q = '' or lower(coalesce(p.display_name, '')) like '%' || _q || '%' or lower(coalesce(p.username, '')) like '%' || _q || '%'
        or lower(coalesce(u.email, '')) like '%' || _q || '%' or u.id::text = _q)
    order by (select max(at) from public.ai_credit_transactions t where t.user_id = u.id and t.kind = 'charge') desc nulls last, u.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200)) t), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_credit_users(text, text, int) from public, anon;
grant execute on function public.ai_admin_credit_users(text, text, int) to authenticated;

-- One member's credit history, newest first.
create or replace function public.ai_admin_credit_history(p_user uuid, p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'model', model, 'amount', amount, 'long', long,
      'plan', plan, 'refunded', refunded, 'note', note, 'at', at) order by at desc)
    from (select * from public.ai_credit_transactions where user_id = p_user order by at desc
      limit least(greatest(coalesce(p_limit, 50), 1), 200)) x), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_credit_history(uuid, int) from public, anon;
grant execute on function public.ai_admin_credit_history(uuid, int) to authenticated;

-- ---------------------------------------------------------------- payments (plans and top-ups)
create or replace function public.ai_admin_credit_payments(p_limit int default 50, p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return coalesce((select jsonb_agg(row_to_json(t)::jsonb order by t.created_at desc) from (
    select pp.reference, pp.user_id, coalesce(p.display_name, p.username, u.email, '') as name, pp.kind, pp.plan, pp.credits,
      pp.amount_kes, pp.status, pp.channel, pp.created_at, pp.paid_at
    from public.ai_payments pp
    left join public.profiles p on p.user_id = pp.user_id
    left join auth.users u on u.id = pp.user_id
    where p_status is null or pp.status = p_status
    order by pp.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) t), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_credit_payments(int, text) from public, anon;
grant execute on function public.ai_admin_credit_payments(int, text) to authenticated;

-- ---------------------------------------------------------------- models, switched on or off
create or replace function public.ai_admin_models() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'provider', m.provider, 'kind', m.kind,
      'min_plan', m.min_plan, 'credits', m.credits, 'enabled', m.enabled,
      'used_30d', (select coalesce(-sum(amount), 0) from public.ai_credit_transactions t
        where t.model = m.id and t.kind in ('charge','refund') and t.at > now() - interval '30 days')) order by m.sort)
    from public.ai_models m), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_models() from public, anon;
grant execute on function public.ai_admin_models() to authenticated;

notify pgrst, 'reload schema';
