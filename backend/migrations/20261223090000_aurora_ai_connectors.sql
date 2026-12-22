-- Aurora AI connectors: people link their own Gmail, Google Calendar, GitHub and other apps through Composio, and Aurora
-- can then read them in chat (and, after the person confirms, act in them).
--
-- Composio holds the tokens. These tables only keep which apps a person has linked (the Composio connected-account id and
-- its state), so the server can enforce the plan limit and give the chat the right tools without asking Composio first.
-- The Composio user id is the person's Supabase user id (auth.users.id), never their email.
--
--   Free (not an admin): at most 2 apps. Lite, Pro, Ultra, Max and admins: no limit.
--   Someone whose paid plan ends keeps their links, but chat only uses the 2 they linked first until they upgrade again.
--
-- Write actions (send an email, create an event or an issue, post a message) are never run from chat directly: the chat
-- saves a pending action here, the app shows the person exactly what will be sent, and it only runs when they confirm.
--
-- Everything is closed to the API: only the server (service role) reads or writes these tables.

create table if not exists public.ai_connector_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  toolkit text not null check (toolkit ~ '^[a-z0-9_]{2,40}$'),
  composio_account_id text,
  status text not null check (status in ('pending', 'active', 'reconnect')),
  started_at timestamptz not null default now(),       -- when Connect was pressed (pending rows expire after 15 minutes)
  connected_at timestamptz,                             -- when it first became active
  updated_at timestamptz not null default now(),
  last_error text,
  primary key (user_id, toolkit)
);
alter table public.ai_connector_accounts enable row level security;
revoke all on public.ai_connector_accounts from public, anon, authenticated;

create table if not exists public.ai_connector_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  toolkit text not null,
  tool text not null,
  arguments jsonb not null default '{}',
  summary text not null default '',
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed', 'cancelled', 'expired')),
  result text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists ai_connector_actions_user on public.ai_connector_actions (user_id, created_at desc);
alter table public.ai_connector_actions enable row level security;
revoke all on public.ai_connector_actions from public, anon, authenticated;

-- ---------------------------------------------------------------- the person's limit
-- {plan, admin, limit (null = no limit), count (active links plus Connects started in the last 15 minutes)}
create or replace function public._ai_connector_limit(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _a public.ai_accounts; _admin boolean; _limit int; _count int;
begin
  _a := public._ai_account(p_user);
  _admin := public._ai_credit_admin(p_user);
  _limit := case when _admin or _a.plan <> 'free' then null else 2 end;
  select count(*) into _count from public.ai_connector_accounts
    where user_id = p_user and (status in ('active', 'reconnect') or (status = 'pending' and started_at > now() - interval '15 minutes'));
  return jsonb_build_object('plan', _a.plan, 'admin', _admin, 'limit', _limit, 'count', _count);
end $$;
revoke all on function public._ai_connector_limit(uuid) from public, anon, authenticated;
grant execute on function public._ai_connector_limit(uuid) to service_role;

-- ---------------------------------------------------------------- Connect pressed
-- Checks the limit (one person at a time: the account row is locked by _ai_account) and records a pending link.
-- An app that is already linked, or waiting to be reconnected, doesn't count again.
-- Returns {ok: true} or {ok: false, reason: 'limit' | 'signin', plan, limit, count}.
create or replace function public._ai_connector_start(p_user uuid, p_toolkit text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _l jsonb; _mine public.ai_connector_accounts;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user and coalesce(is_anonymous, false) = false) then
    return jsonb_build_object('ok', false, 'reason', 'signin');
  end if;
  if p_toolkit !~ '^[a-z0-9_]{2,40}$' then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;
  _l := public._ai_connector_limit(p_user);   -- locks the person's account row
  select * into _mine from public.ai_connector_accounts where user_id = p_user and toolkit = p_toolkit for update;
  if (_l->>'limit') is not null
     and not (found and (_mine.status in ('active', 'reconnect') or _mine.started_at > now() - interval '15 minutes'))
     and (_l->>'count')::int >= (_l->>'limit')::int then
    return _l || jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  insert into public.ai_connector_accounts (user_id, toolkit, status) values (p_user, p_toolkit, 'pending')
  on conflict (user_id, toolkit) do update set
    status = case when ai_connector_accounts.status = 'active' then 'active' else 'pending' end,
    started_at = now(), updated_at = now();
  return _l || jsonb_build_object('ok', true);
end $$;
revoke all on function public._ai_connector_start(uuid, text) from public, anon, authenticated;
grant execute on function public._ai_connector_start(uuid, text) to service_role;

-- ---------------------------------------------------------------- what Composio says
-- p_items: [{toolkit, account_id, status}] for every app Composio lists for this person (status: active | pending | reconnect).
-- Apps Composio no longer lists are removed, except a Connect started in the last 15 minutes that Composio hasn't listed yet.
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
      connected_at = case when excluded.status = 'active' then coalesce(ai_connector_accounts.connected_at, now()) else ai_connector_accounts.connected_at end,
      last_error = case when excluded.status = 'active' then null else ai_connector_accounts.last_error end,
      updated_at = now();
  end loop;
  delete from public.ai_connector_accounts c
   where c.user_id = p_user
     and not exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x where x->>'toolkit' = c.toolkit)
     and not (c.status = 'pending' and c.started_at > now() - interval '15 minutes');
end $$;
revoke all on function public._ai_connector_sync(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._ai_connector_sync(uuid, jsonb) to service_role;

-- A tool call found the link expired or revoked: show Reconnect until the person links it again.
create or replace function public._ai_connector_mark(p_user uuid, p_toolkit text, p_status text, p_error text default null) returns void
language sql security definer set search_path = public as $$
  update public.ai_connector_accounts set status = p_status, last_error = left(p_error, 300), updated_at = now()
   where user_id = p_user and toolkit = p_toolkit and p_status in ('active', 'reconnect');
$$;
revoke all on function public._ai_connector_mark(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public._ai_connector_mark(uuid, text, text, text) to service_role;

-- Disconnect: removes the person's own row for that app only.
create or replace function public._ai_connector_remove(p_user uuid, p_toolkit text) returns void
language sql security definer set search_path = public as $$
  delete from public.ai_connector_accounts where user_id = p_user and toolkit = p_toolkit;
$$;
revoke all on function public._ai_connector_remove(uuid, text) from public, anon, authenticated;
grant execute on function public._ai_connector_remove(uuid, text) to service_role;

-- ---------------------------------------------------------------- what chat may use
-- Every linked app with its state (and Connects started in the last 15 minutes), oldest first, and whether chat may use it
-- now (active, and within Free's 2 by the order they were linked).
create or replace function public._ai_connectors_of(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _l jsonb; _out jsonb;
begin
  _l := public._ai_connector_limit(p_user);
  select coalesce(jsonb_agg(jsonb_build_object(
      'toolkit', toolkit, 'status', status, 'account_id', composio_account_id, 'connected_at', connected_at,
      'usable', status = 'active' and ((_l->>'limit') is null or n <= (_l->>'limit')::int)) order by n nulls last, toolkit), '[]'::jsonb)
    into _out
    from (select *, case when status <> 'pending' then row_number() over (partition by status = 'pending' order by coalesce(connected_at, started_at), toolkit) end as n
            from public.ai_connector_accounts
           where user_id = p_user and (status in ('active', 'reconnect') or (status = 'pending' and started_at > now() - interval '15 minutes'))) x;
  return _l || jsonb_build_object('apps', _out);
end $$;
revoke all on function public._ai_connectors_of(uuid) from public, anon, authenticated;
grant execute on function public._ai_connectors_of(uuid) to service_role;

-- ---------------------------------------------------------------- write actions wait for the person
create or replace function public._ai_connector_action_new(p_user uuid, p_toolkit text, p_tool text, p_args jsonb, p_summary text)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  -- at most 20 waiting at a time; older ones lapse
  update public.ai_connector_actions set status = 'expired' where user_id = p_user and status = 'pending' and created_at < now() - interval '30 minutes';
  if (select count(*) from public.ai_connector_actions where user_id = p_user and status = 'pending') >= 20 then
    raise exception 'Too many actions waiting' using errcode = '54000';
  end if;
  insert into public.ai_connector_actions (user_id, toolkit, tool, arguments, summary)
  values (p_user, p_toolkit, p_tool, coalesce(p_args, '{}'::jsonb), left(coalesce(p_summary, ''), 500)) returning id into _id;
  return _id;
end $$;
revoke all on function public._ai_connector_action_new(uuid, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public._ai_connector_action_new(uuid, text, text, jsonb, text) to service_role;

-- Confirm: takes a pending action of this person's (at most 30 minutes old) and marks it running, once.
-- Returns the action, or null when it isn't theirs, isn't waiting any more, or has lapsed.
create or replace function public._ai_connector_action_claim(p_user uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _r public.ai_connector_actions;
begin
  update public.ai_connector_actions set status = 'running', decided_at = now()
   where id = p_id and user_id = p_user and status = 'pending' and created_at > now() - interval '30 minutes'
  returning * into _r;
  if not found then return null; end if;
  return to_jsonb(_r);
end $$;
revoke all on function public._ai_connector_action_claim(uuid, uuid) from public, anon, authenticated;
grant execute on function public._ai_connector_action_claim(uuid, uuid) to service_role;

create or replace function public._ai_connector_action_finish(p_user uuid, p_id uuid, p_status text, p_result text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _r public.ai_connector_actions;
begin
  if p_status not in ('done', 'failed', 'cancelled') then raise exception 'bad status'; end if;
  update public.ai_connector_actions set status = p_status, result = left(p_result, 2000), decided_at = coalesce(decided_at, now())
   where id = p_id and user_id = p_user
     and ((p_status = 'cancelled' and status = 'pending') or (p_status <> 'cancelled' and status = 'running'))
  returning * into _r;
  if not found then return null; end if;
  return to_jsonb(_r);
end $$;
revoke all on function public._ai_connector_action_finish(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public._ai_connector_action_finish(uuid, uuid, text, text) to service_role;
