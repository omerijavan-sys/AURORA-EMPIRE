-- Aurora AI: the Free plan gets 10 connected apps (was 2), and admins can reset a member's credits.
-- Builds on 20261222090000_aurora_ai_credits.sql, 20261222110000_aurora_ai_credits_admin.sql and
-- 20261223090000_aurora_ai_connectors.sql. Safe to run more than once.
--
--   Free (not an admin): at most 10 apps. Lite, Pro, Ultra, Max and admins: still no limit.
--   Someone whose paid plan ends keeps their links; chat uses the 10 they linked first until they upgrade again.
--
--   ai_admin_reset_credits: fills a member's plan credits back up now, without waiting for the reset.
--     Free: today's 50 daily credits are all back (the count used today goes to 0).
--     A paid plan: this period's credits go back to the plan's full monthly amount. The next monthly reset date stays.
--     Top-up credits are not touched. Logged in ai_credit_transactions (kind 'admin') and ai_admin_log ('credits_reset').

-- ---------------------------------------------------------------- the person's limit
create or replace function public._ai_connector_limit(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _a public.ai_accounts; _admin boolean; _limit int; _count int;
begin
  _a := public._ai_account(p_user);
  _admin := public._ai_credit_admin(p_user);
  _limit := case when _admin or _a.plan <> 'free' then null else 10 end;
  select count(*) into _count from public.ai_connector_accounts
    where user_id = p_user and (status in ('active', 'reconnect') or (status = 'pending' and started_at > now() - interval '15 minutes'));
  return jsonb_build_object('plan', _a.plan, 'admin', _admin, 'limit', _limit, 'count', _count);
end $$;
revoke all on function public._ai_connector_limit(uuid) from public, anon, authenticated;
grant execute on function public._ai_connector_limit(uuid) to service_role;

-- ---------------------------------------------------------------- admin: reset a member's credits
create or replace function public.ai_admin_reset_credits(p_user uuid, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _a public.ai_accounts; _p public.ai_credit_plans; _back int;
begin
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'No such member'; end if;
  _a := public._ai_account(p_user);   -- brings the account up to date (an ended plan is Free now) and locks it
  select * into _p from public.ai_credit_plans where plan = _a.plan;
  if _a.plan = 'free' then
    _back := _a.daily_credits_used;
    update public.ai_accounts set daily_credits_used = 0, updated_at = now() where user_id = p_user returning * into _a;
  else
    _back := greatest(_p.monthly_credits - _a.credits_balance, 0);
    update public.ai_accounts set credits_balance = greatest(credits_balance, _p.monthly_credits), updated_at = now()
      where user_id = p_user returning * into _a;
  end if;
  insert into public.ai_credit_transactions (user_id, kind, amount, from_plan, plan, balance_after, topup_after, note)
  values (p_user, 'admin', _back, _back, _a.plan, _a.credits_balance, _a.topup_credits,
    left('Credits reset by an admin. ' || coalesce(p_note, ''), 300));
  insert into public.ai_admin_log (admin_id, action, target, detail)
  values (_admin, 'credits_reset', p_user, jsonb_build_object('plan', _a.plan, 'credits', _back, 'note', left(coalesce(p_note, ''), 300)));
  return public._ai_account_json(_a) || jsonb_build_object('reset', _back);
end $$;
revoke all on function public.ai_admin_reset_credits(uuid, text) from public, anon;
grant execute on function public.ai_admin_reset_credits(uuid, text) to authenticated;
