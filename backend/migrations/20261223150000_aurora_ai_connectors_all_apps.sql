-- Aurora AI connectors: every Composio app, not only the first seven.
--
-- Each linked app now keeps its own name and logo (from Composio's catalog when Connect was pressed), so chat and the
-- Connectors page can name any app without a list in the code. Apps that need no sign-in (no_auth) are switched on
-- straight away: there is no Composio account behind them, so a sync with Composio never removes them.
-- They count toward the Free plan's 2 apps like any other.

alter table public.ai_connector_accounts add column if not exists app_name text check (app_name is null or length(app_name) <= 80);
alter table public.ai_connector_accounts add column if not exists app_logo text check (app_logo is null or (app_logo ~ '^https://' and length(app_logo) <= 300));
alter table public.ai_connector_accounts add column if not exists no_auth boolean not null default false;

-- ---------------------------------------------------------------- Connect pressed
-- As before, plus the app's name and logo, and no_auth apps become active at once.
drop function if exists public._ai_connector_start(uuid, text);
create or replace function public._ai_connector_start(p_user uuid, p_toolkit text, p_name text default null, p_logo text default null, p_no_auth boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _l jsonb; _mine public.ai_connector_accounts; _name text; _logo text;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user and coalesce(is_anonymous, false) = false) then
    return jsonb_build_object('ok', false, 'reason', 'signin');
  end if;
  if p_toolkit !~ '^[a-z0-9_]{2,40}$' then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;
  _name := nullif(left(btrim(coalesce(p_name, '')), 80), '');
  _logo := case when p_logo ~ '^https://[^\s"''<>]+$' and length(p_logo) <= 300 then p_logo end;
  _l := public._ai_connector_limit(p_user);   -- locks the person's account row
  select * into _mine from public.ai_connector_accounts where user_id = p_user and toolkit = p_toolkit for update;
  if (_l->>'limit') is not null
     and not (found and (_mine.status in ('active', 'reconnect') or _mine.started_at > now() - interval '15 minutes'))
     and (_l->>'count')::int >= (_l->>'limit')::int then
    return _l || jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  insert into public.ai_connector_accounts (user_id, toolkit, status, app_name, app_logo, no_auth, connected_at)
  values (p_user, p_toolkit, case when coalesce(p_no_auth, false) then 'active' else 'pending' end, _name, _logo, coalesce(p_no_auth, false),
          case when coalesce(p_no_auth, false) then now() end)
  on conflict (user_id, toolkit) do update set
    status = case when ai_connector_accounts.status = 'active' or excluded.no_auth then 'active' else 'pending' end,
    connected_at = case when excluded.no_auth then coalesce(ai_connector_accounts.connected_at, now()) else ai_connector_accounts.connected_at end,
    app_name = coalesce(excluded.app_name, ai_connector_accounts.app_name),
    app_logo = coalesce(excluded.app_logo, ai_connector_accounts.app_logo),
    no_auth = excluded.no_auth,
    started_at = now(), updated_at = now();
  return _l || jsonb_build_object('ok', true);
end $$;
revoke all on function public._ai_connector_start(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public._ai_connector_start(uuid, text, text, text, boolean) to service_role;

-- ---------------------------------------------------------------- what Composio says
-- As before, but apps with no sign-in (no Composio account) are never removed by a sync.
create or replace function public._ai_connector_sync(p_user uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare _i jsonb;
begin
  perform public._ai_account(p_user);   -- one person at a time
  for _i in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    continue when (_i->>'toolkit') !~ '^[a-z0-9_]{2,40}$' or (_i->>'status') not in ('active', 'pending', 'reconnect');
    insert into public.ai_connector_accounts (user_id, toolkit, composio_account_id, status, connected_at, last_error)
    values (p_user, _i->>'toolkit', _i->>'account_id', _i->>'status', case when _i->>'status' = 'active' then now() end, null)
    on conflict (user_id, toolkit) do update set
      composio_account_id = excluded.composio_account_id,
      status = excluded.status,
      no_auth = false,
      connected_at = case when excluded.status = 'active' then coalesce(ai_connector_accounts.connected_at, now()) else ai_connector_accounts.connected_at end,
      last_error = case when excluded.status = 'active' then null else ai_connector_accounts.last_error end,
      updated_at = now();
  end loop;
  delete from public.ai_connector_accounts c
   where c.user_id = p_user
     and not c.no_auth
     and not exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x where x->>'toolkit' = c.toolkit)
     and not (c.status = 'pending' and c.started_at > now() - interval '15 minutes');
end $$;
revoke all on function public._ai_connector_sync(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._ai_connector_sync(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------- what chat may use
-- As before, with each app's name, logo and whether it needs a sign-in.
create or replace function public._ai_connectors_of(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _l jsonb; _out jsonb;
begin
  _l := public._ai_connector_limit(p_user);
  select coalesce(jsonb_agg(jsonb_build_object(
      'toolkit', toolkit, 'status', status, 'account_id', composio_account_id, 'connected_at', connected_at,
      'name', app_name, 'logo', app_logo, 'no_auth', no_auth,
      'usable', status = 'active' and ((_l->>'limit') is null or n <= (_l->>'limit')::int)) order by n nulls last, toolkit), '[]'::jsonb)
    into _out
    from (select *, case when status <> 'pending' then row_number() over (partition by status = 'pending' order by coalesce(connected_at, started_at), toolkit) end as n
            from public.ai_connector_accounts
           where user_id = p_user and (status in ('active', 'reconnect') or (status = 'pending' and started_at > now() - interval '15 minutes'))) x;
  return _l || jsonb_build_object('apps', _out);
end $$;
revoke all on function public._ai_connectors_of(uuid) from public, anon, authenticated;
grant execute on function public._ai_connectors_of(uuid) to service_role;
