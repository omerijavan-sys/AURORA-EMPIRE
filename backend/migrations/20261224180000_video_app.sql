-- BlockTown Stories (the video app): accounts, daily limits, payments and admin, on Primegram X's own database.
--
-- Additive only: no Primegram table, function or trigger is changed. People are Primegram's people (auth.users, profiles),
-- the admin is Primegram's admin (user_roles, role 'admin'), and sessions are the ones every Aurora page uses (ai_user).
-- Every function here is for the server only (service_role); the app reaches them through the video-app edge function.
-- Running this file twice is safe.

-- ---------------------------------------------------------------- tables

-- What each plan may do. Null = no limit.
create table if not exists public.video_plan_limits (
  plan text primary key check (plan in ('free', 'creator', 'studio', 'admin')),
  videos_per_day int, stories_per_day int,
  width int not null check (width in (720, 1080)),
  watermark boolean not null, series boolean not null, all_places boolean not null,
  -- A story starts at once unless this many were started by everybody in the last minute: the queue. Null = never waits.
  queue_after int
);
insert into public.video_plan_limits values
  ('free', 2, 10, 720, true, false, false, 3),
  ('creator', 30, 90, 1080, false, true, true, 6),
  ('studio', 100, 300, 1080, false, true, true, 12),
  ('admin', null, null, 1080, false, true, true, null)
on conflict (plan) do nothing;

-- What can be bought. To change a price, change it here and set paystack_plan_code to null for new customers.
create table if not exists public.video_plans (
  id text primary key, plan text not null references public.video_plan_limits(plan),
  period text not null check (period in ('week', 'month')), price_kes int not null check (price_kes > 0),
  paystack_plan_code text unique
);
insert into public.video_plans (id, plan, period, price_kes) values
  ('creator_week', 'creator', 'week', 299), ('creator_month', 'creator', 'month', 799), ('studio_month', 'studio', 'month', 1499)
on conflict (id) do nothing;

create table if not exists public.video_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'creator', 'studio')),
  plan_expires_at timestamptz,
  daily_count int not null default 0 check (daily_count >= 0),
  daily_reset_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  daily_stories int not null default 0, daily_refunds int not null default 0,
  -- 'video_app' for people who joined Primegram through this app, 'primegram' for those who had an account before.
  source text not null default 'video_app' check (source in ('video_app', 'primegram')),
  banned_at timestamptz, ban_reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.video_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '', series_id text, part int,
  status text not null default 'started' check (status in ('started', 'done', 'failed')),
  plan text not null, day date not null, refunded boolean not null default false, runs int not null default 1,
  error text, content_hash text not null, receipt_hash bytea, device_hash text, net_hash text,
  created_at timestamptz not null default now(), finished_at timestamptz
);
create index if not exists video_generations_user on public.video_generations (user_id, created_at desc);
create index if not exists video_generations_day on public.video_generations (day, status);
create index if not exists video_generations_device on public.video_generations (day, device_hash);
create index if not exists video_generations_net on public.video_generations (day, net_hash);

create table if not exists public.video_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  paystack_reference text not null unique, amount int not null, plan text not null references public.video_plans(id),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled')),
  auto_renew boolean not null default false, customer_code text, channel text, card_last4 text, note text,
  created_at timestamptz not null default now(), paid_at timestamptz
);
create index if not exists video_payments_user on public.video_payments (user_id, created_at desc);
create index if not exists video_payments_customer on public.video_payments (customer_code);

-- Card subscriptions at Paystack (M-Pesa cannot renew by itself). email_token is what cancels one, so nobody may read this.
create table if not exists public.video_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null references public.video_plans(id), subscription_code text not null unique, email_token text,
  status text not null check (status in ('active', 'cancelled', 'past_due')), card_last4 text, next_payment_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Stories written lately, for the queue and the daily share of free users.
create table if not exists public.video_stories (id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade, free boolean not null, at timestamptz not null default now());
create index if not exists video_stories_at on public.video_stories (at);

create table if not exists public.video_admin_log (id bigint generated always as identity primary key, admin_id uuid not null, action text not null, target uuid, detail jsonb not null default '{}'::jsonb, at timestamptz not null default now());

-- ---------------------------------------------------------------- who may read what
-- Nobody writes through the API. Signed-in people read their own rows, Primegram's admin reads all of them.
do $$ declare t text; begin
  foreach t in array array['video_plan_limits', 'video_plans', 'video_profiles', 'video_generations', 'video_payments', 'video_subscriptions', 'video_stories', 'video_admin_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.video_plan_limits to anon, authenticated;
grant select (id, plan, period, price_kes) on public.video_plans to anon, authenticated;
grant select (user_id, plan, plan_expires_at, daily_count, daily_reset_date, source, created_at) on public.video_profiles to authenticated;
grant select (id, user_id, title, series_id, part, status, plan, day, refunded, created_at, finished_at) on public.video_generations to authenticated;
grant select (id, user_id, paystack_reference, amount, plan, status, auto_renew, channel, created_at, paid_at) on public.video_payments to authenticated;

drop policy if exists "read" on public.video_plan_limits;
create policy "read" on public.video_plan_limits for select using (true);
drop policy if exists "read" on public.video_plans;
create policy "read" on public.video_plans for select using (true);
do $$ declare t text; begin
  foreach t in array array['video_profiles', 'video_generations', 'video_payments'] loop
    execute format('drop policy if exists "own rows, admin all" on public.%I', t);
    execute format('create policy "own rows, admin all" on public.%I for select to authenticated using (user_id = (select auth.uid()) or public.has_role((select auth.uid()), ''admin''))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers

create or replace function public._video_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'Africa/Nairobi')::date $$;

-- Primegram's admin, or a confirmed address from the server's own ADMIN_EMAILS.
create or replace function public._video_is_admin(p_user uuid, p_admins text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_user, 'admin') or exists (
    select 1 from auth.users where id = p_user and email_confirmed_at is not null and lower(email) = any (coalesce(p_admins, '{}')))
$$;

-- Somebody's row, made on their first visit, with a new day started and an ended plan taken away.
create or replace function public._video_profile(p_user uuid) returns public.video_profiles
language plpgsql security definer set search_path = public as $$
declare _p public.video_profiles;
begin
  insert into public.video_profiles (user_id, source)
    select id, case when created_at > now() - interval '1 hour' then 'video_app' else 'primegram' end from auth.users where id = p_user
    on conflict (user_id) do nothing;
  select * into _p from public.video_profiles where user_id = p_user for update;
  if _p.daily_reset_date <> public._video_today() then
    update public.video_profiles set daily_count = 0, daily_stories = 0, daily_refunds = 0, daily_reset_date = public._video_today(), updated_at = now()
      where user_id = p_user returning * into _p;
  end if;
  if _p.plan <> 'free' and _p.plan_expires_at is not null and _p.plan_expires_at <= now() then
    update public.video_profiles set plan = 'free', updated_at = now() where user_id = p_user returning * into _p;
  end if;
  return _p;
end $$;

-- What the app shows about somebody.
create or replace function public._video_account(p_user uuid, p_admins text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _p public.video_profiles := public._video_profile(p_user); _admin boolean := public._video_is_admin(p_user, p_admins); _l public.video_plan_limits;
begin
  select * into _l from public.video_plan_limits where plan = case when _admin then 'admin' else _p.plan end;
  return jsonb_build_object(
    'plan', _l.plan, 'admin', _admin, 'expires_at', case when _admin then null else _p.plan_expires_at end,
    'limit', _l.videos_per_day, 'used', _p.daily_count, 'left', greatest(0, _l.videos_per_day - _p.daily_count),
    'width', _l.width, 'watermark', _l.watermark, 'series', _l.series, 'all_places', _l.all_places,
    'resets_at', ((public._video_today() + 1)::timestamp at time zone 'Africa/Nairobi'),
    'banned', _p.banned_at is not null and not _admin,
    'profile', (select jsonb_build_object('name', coalesce(display_name, username, 'Creator'), 'username', username, 'avatar', avatar_url) from public.profiles where user_id = p_user),
    'subscription', (select jsonb_build_object('plan', plan, 'status', status, 'card', card_last4, 'next_payment_at', next_payment_at) from public.video_subscriptions where user_id = p_user));
end $$;

create or replace function public._video_no(p_code text, p_error text, p_user uuid default null, p_admins text[] default null) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object('code', p_code, 'error', p_error) || case when p_user is null then '{}'::jsonb else jsonb_build_object('account', public._video_account(p_user, p_admins)) end
$$;

-- ---------------------------------------------------------------- the app

create or replace function public.video_me(p_token text, p_admins text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_user(p_token);
begin
  if _uid is null then return public._video_no('signin', 'Sign in to go on.'); end if;
  return jsonb_build_object('account', public._video_account(_uid, p_admins));
end $$;

create or replace function public.video_whoami(p_token text) returns uuid
language sql security definer set search_path = public as $$ select public.ai_user(p_token) $$;

create or replace function public.video_history(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_user(p_token);
begin
  if _uid is null then return public._video_no('signin', 'Sign in to go on.'); end if;
  update public.video_payments set status = 'cancelled', note = coalesce(note, 'Never finished') where user_id = _uid and status = 'pending' and created_at < now() - interval '1 day';
  return jsonb_build_object(
    'videos', (select coalesce(jsonb_agg(v), '[]') from (select title, part, status, refunded, created_at from public.video_generations where user_id = _uid order by created_at desc limit 30) v),
    'payments', (select coalesce(jsonb_agg(v), '[]') from (select paystack_reference as reference, amount, plan, status, channel, auto_renew, created_at from public.video_payments where user_id = _uid order by created_at desc limit 30) v));
end $$;

-- May this person have a story written now? p_later: part 2 or later of a series. p_free_share: stories a day for all free users together.
create or replace function public.video_story(p_token text, p_admins text[], p_later boolean, p_free_share int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_user(p_token); _p public.video_profiles; _admin boolean; _l public.video_plan_limits; _wait int;
begin
  if _uid is null then return public._video_no('signin', 'Sign in to write a story.'); end if;
  _p := public._video_profile(_uid); _admin := public._video_is_admin(_uid, p_admins);
  select * into _l from public.video_plan_limits where plan = case when _admin then 'admin' else _p.plan end;
  if not _admin then
    if _p.banned_at is not null then return public._video_no('banned', 'This account cannot make videos. Write to support@auroraprime.co.ke.'); end if;
    if p_later and not _l.series then return public._video_no('plan', 'Part 2 and later come with the Creator plan.', _uid, p_admins); end if;
    if _p.daily_count >= _l.videos_per_day then return public._video_no('limit', 'You have used all your videos for today.', _uid, p_admins); end if;
    if _p.daily_stories >= _l.stories_per_day then return public._video_no('stories', 'That is enough new scripts for today. You can still edit this one and make the video.', _uid, p_admins); end if;
    perform pg_advisory_xact_lock(hashtextextended('video-stories', 0));
    if _p.plan = 'free' and (select count(*) from public.video_stories where free and at >= (public._video_today()::timestamp at time zone 'Africa/Nairobi')) >= p_free_share then
      return public._video_no('busy', 'All free scripts for today are taken. Paste your own script, come back tomorrow, or go on with Creator.', _uid, p_admins);
    end if;
    if (select count(*) from public.video_stories where at > now() - interval '1 minute') >= _l.queue_after then
      select greatest(3, ceil(60 - extract(epoch from now() - min(at)))::int) into _wait from (select at from public.video_stories where at > now() - interval '1 minute' order by at desc limit _l.queue_after) s;
      return public._video_no('queue', 'Many people are writing right now.') || jsonb_build_object('wait', _wait);
    end if;
  end if;
  delete from public.video_stories where at < now() - interval '2 days';
  insert into public.video_stories (user_id, free) values (_uid, not _admin and _p.plan = 'free');
  update public.video_profiles set daily_stories = daily_stories + 1, updated_at = now() where user_id = _uid;
  return jsonb_build_object('user', _uid, 'admin', _admin, 'all_places', _l.all_places);
end $$;

-- Starts one video: this is where it counts. The same script on the same day is the same video, so making it again costs nothing.
-- The receipt goes to the website's server only, never to the app: with it the server gives the video back when our side fails.
create or replace function public.video_start(p_token text, p_admins text[], p_hash text, p_title text, p_series text, p_part int, p_device text, p_net text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_user(p_token); _p public.video_profiles; _admin boolean; _l public.video_plan_limits; _g public.video_generations; _receipt text; _day date := public._video_today();
begin
  if _uid is null then return public._video_no('signin', 'Sign in to make a video.'); end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return public._video_no('bad', 'Something is missing. Try again.'); end if;
  _p := public._video_profile(_uid); _admin := public._video_is_admin(_uid, p_admins); -- the row is locked from here on: two clicks cannot both take the last video
  select * into _l from public.video_plan_limits where plan = case when _admin then 'admin' else _p.plan end;
  if not _admin then
    if _p.banned_at is not null then return public._video_no('banned', 'This account cannot make videos. Write to support@auroraprime.co.ke.'); end if;
    if (select count(*) from public.video_generations where user_id = _uid and created_at > now() - interval '1 minute') >= 8 then return public._video_no('slow', 'One moment: that was very fast. Try again in a minute.'); end if;
  end if;
  select * into _g from public.video_generations where user_id = _uid and day = _day and content_hash = p_hash and not refunded order by created_at desc limit 1;
  if found and (_admin or _g.runs < 12) then
    update public.video_generations set runs = runs + 1, status = 'started', finished_at = null, error = null where id = _g.id;
    return jsonb_build_object('id', _g.id, 'again', true, 'width', _l.width, 'watermark', _l.watermark, 'admin', _admin, 'account', public._video_account(_uid, p_admins));
  end if;
  if not _admin then
    if _p.daily_count >= _l.videos_per_day then return public._video_no('limit', 'You have used all your videos for today.', _uid, p_admins); end if;
    if _p.plan = 'free' then
      -- Several free accounts on one phone share twice the daily limit (this person's own count comes from the profile, so an admin can reset it). A whole network gets far more, because phone companies put many people behind one address.
      perform pg_advisory_xact_lock(hashtextextended('video:' || coalesce(p_device, p_net, ''), 0));
      if (p_device is not null and (select count(*) from public.video_generations where day = _day and device_hash = p_device and user_id <> _uid and plan = 'free' and not refunded) + _p.daily_count >= _l.videos_per_day * 2)
        or (p_net is not null and (select count(*) from public.video_generations where day = _day and net_hash = p_net and user_id <> _uid and plan = 'free' and not refunded) + _p.daily_count >= 40) then
        return public._video_no('limit', 'The free videos for this phone or network are used up for today.', _uid, p_admins);
      end if;
    end if;
  end if;
  -- What tells phones and networks apart is only needed today.
  update public.video_generations set device_hash = null, net_hash = null where day < _day - 1 and (device_hash is not null or net_hash is not null);
  _receipt := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.video_generations (user_id, title, series_id, part, plan, day, content_hash, receipt_hash, device_hash, net_hash)
    values (_uid, left(coalesce(p_title, ''), 120), left(p_series, 60), p_part, _l.plan, _day, p_hash, sha256(convert_to(_receipt, 'UTF8')), left(p_device, 64), left(p_net, 64))
    returning * into _g;
  update public.video_profiles set daily_count = daily_count + 1, updated_at = now() where user_id = _uid;
  return jsonb_build_object('id', _g.id, 'receipt', _receipt, 'again', false, 'width', _l.width, 'watermark', _l.watermark, 'admin', _admin, 'account', public._video_account(_uid, p_admins));
end $$;

create or replace function public._video_give_back(p_id uuid, p_error text) returns boolean
language plpgsql security definer set search_path = public as $$
declare _g public.video_generations;
begin
  update public.video_generations set status = 'failed', refunded = true, error = left(p_error, 300), finished_at = now() where id = p_id and not refunded and status <> 'done' returning * into _g;
  if not found then return false; end if;
  update public.video_profiles set daily_count = greatest(0, daily_count - 1), updated_at = now() where user_id = _g.user_id and daily_reset_date = _g.day;
  return true;
end $$;

-- Our side failed (the voice did not answer): the website's server gives the video back.
create or replace function public.video_refund(p_receipt text, p_error text) returns boolean
language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  -- runs = 1: once the same video was started again, its voice may have been made, so this receipt is worth nothing.
  select id into _id from public.video_generations where receipt_hash = sha256(convert_to(coalesce(p_receipt, ''), 'UTF8')) and runs = 1;
  return _id is not null and public._video_give_back(_id, p_error);
end $$;

-- The app says how the export ended. A failed one is given back, at most twice a day, because only the app saw it happen.
create or replace function public.video_report(p_token text, p_admins text[], p_id uuid, p_ok boolean, p_error text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_user(p_token); _p public.video_profiles; _back boolean := false;
begin
  if _uid is null then return public._video_no('signin', 'Sign in to go on.'); end if;
  _p := public._video_profile(_uid);
  if not exists (select 1 from public.video_generations where id = p_id and user_id = _uid) then return public._video_no('bad', 'No such video.'); end if;
  if p_ok then
    update public.video_generations set status = 'done', finished_at = now(), error = null where id = p_id and not refunded;
  elsif _p.daily_refunds < 2 then
    _back := public._video_give_back(p_id, p_error);
    if _back then update public.video_profiles set daily_refunds = daily_refunds + 1 where user_id = _uid; end if;
  else
    update public.video_generations set status = 'failed', error = left(p_error, 300), finished_at = now() where id = p_id and status = 'started';
  end if;
  return jsonb_build_object('refunded', _back, 'account', public._video_account(_uid, p_admins));
end $$;

-- ---------------------------------------------------------------- payments
-- Nothing here takes anybody's word: video-app asks Paystack about each payment first, then calls these.

create or replace function public.video_checkout(p_token text, p_admins text[], p_plan text, p_auto boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_user(p_token); _v public.video_plans; _ref text := 'vid_' || replace(gen_random_uuid()::text, '-', ''); _p public.video_profiles;
begin
  if _uid is null then return public._video_no('signin', 'Sign in to choose a plan.'); end if;
  _p := public._video_profile(_uid);
  if public._video_is_admin(_uid, p_admins) then return public._video_no('admin', 'You are an admin: everything is already yours, for free.'); end if;
  if _p.banned_at is not null then return public._video_no('banned', 'This account cannot buy a plan. Write to support@auroraprime.co.ke.'); end if;
  select * into _v from public.video_plans where id = p_plan;
  if not found then return public._video_no('bad', 'Choose a plan.'); end if;
  if p_auto and exists (select 1 from public.video_subscriptions where user_id = _uid and status = 'active' and plan = p_plan) then return public._video_no('bad', 'Your card already renews this plan.'); end if;
  if (select count(*) from public.video_payments where user_id = _uid and status = 'pending' and created_at > now() - interval '1 hour') >= 6 then return public._video_no('slow', 'You have a few payments waiting. Finish one, or try again in an hour.'); end if;
  insert into public.video_payments (user_id, paystack_reference, amount, plan, auto_renew) values (_uid, _ref, _v.price_kes, _v.id, p_auto);
  return jsonb_build_object('user', _uid, 'reference', _ref, 'amount', _v.price_kes, 'plan', _v.plan, 'period', _v.period, 'plan_code', _v.paystack_plan_code,
    'email', (select email from auth.users where id = _uid));
end $$;

-- Adds what was paid for. Time left on the same plan is kept; time left on another plan is turned into time on the new one, by price.
create or replace function public._video_apply(p_user uuid, p_plan text, p_auto boolean) returns void
language plpgsql security definer set search_path = public as $$
declare _v public.video_plans; _p public.video_profiles := public._video_profile(p_user); _from timestamptz := now(); _extra interval := '0'; _until timestamptz;
begin
  select * into _v from public.video_plans where id = p_plan;
  if _p.plan = _v.plan and _p.plan_expires_at > now() then _from := _p.plan_expires_at;
  else
    -- A card is charged again on the day the time is up, so there is a day to spare.
    if p_auto then _extra := '1 day'; end if;
    if _p.plan <> 'free' and _p.plan_expires_at > now() then
      _extra := _extra + (_p.plan_expires_at - now()) * ((select price_kes from public.video_plans where plan = _p.plan and period = 'month')::float8 / (select price_kes from public.video_plans where plan = _v.plan and period = 'month'));
    end if;
  end if;
  _until := _from + case _v.period when 'week' then interval '7 days' else interval '1 month' end + _extra;
  update public.video_profiles set plan = _v.plan, plan_expires_at = _until, updated_at = now() where user_id = p_user;
end $$;

-- A payment Paystack has confirmed. Counts once, however often it is called.
create or replace function public.video_paid(p_reference text, p_amount numeric, p_channel text, p_customer text, p_last4 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _pay public.video_payments;
begin
  select * into _pay from public.video_payments where paystack_reference = p_reference for update;
  if not found then return jsonb_build_object('status', 'unknown'); end if;
  if _pay.status = 'paid' then return jsonb_build_object('status', 'paid', 'duplicate', true, 'plan', _pay.plan); end if;
  if p_amount + 0.01 < _pay.amount then
    update public.video_payments set status = 'failed', note = 'Paid less than the price' where id = _pay.id;
    return jsonb_build_object('status', 'failed', 'plan', _pay.plan);
  end if;
  update public.video_payments set status = 'paid', paid_at = now(), channel = left(p_channel, 40), customer_code = coalesce(p_customer, customer_code), card_last4 = left(p_last4, 4), note = null where id = _pay.id;
  perform public._video_apply(_pay.user_id, _pay.plan, _pay.auto_renew);
  return jsonb_build_object('status', 'paid', 'duplicate', false, 'plan', _pay.plan);
end $$;

-- A card subscription was charged again. Paystack makes the reference, so the plan and the customer say whose it is.
create or replace function public.video_renewed(p_reference text, p_plan_code text, p_customer text, p_amount numeric, p_last4 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _v public.video_plans; _uid uuid; _id uuid;
begin
  select * into _v from public.video_plans where paystack_plan_code = p_plan_code;
  select user_id into _uid from public.video_payments where customer_code = p_customer order by created_at desc limit 1;
  if _v.id is null or _uid is null then return jsonb_build_object('status', 'unknown'); end if;
  if p_amount + 0.01 < _v.price_kes then return jsonb_build_object('status', 'failed'); end if;
  insert into public.video_payments (user_id, paystack_reference, amount, plan, status, auto_renew, customer_code, channel, card_last4, paid_at)
    values (_uid, p_reference, round(p_amount), _v.id, 'paid', true, p_customer, 'card', left(p_last4, 4), now()) on conflict (paystack_reference) do nothing returning id into _id;
  if _id is null then return jsonb_build_object('status', 'paid', 'duplicate', true, 'plan', _v.id); end if;
  perform public._video_apply(_uid, _v.id, true);
  return jsonb_build_object('status', 'paid', 'duplicate', false, 'plan', _v.id);
end $$;

create or replace function public.video_not_paid(p_reference text, p_status text, p_note text) returns void
language sql security definer set search_path = public as $$
  update public.video_payments set status = case when p_status = 'cancelled' then 'cancelled' else 'failed' end, note = left(p_note, 200) where paystack_reference = p_reference and status = 'pending'
$$;

-- For Primegram's paystack-webhook, which all of Paystack's messages go to: is this one about the video app?
create or replace function public.video_owns(p_reference text, p_plan_code text, p_subscription text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_reference, '') ~ '^vid_[0-9a-f]{32}$'
    or exists (select 1 from public.video_plans where paystack_plan_code = nullif(p_plan_code, ''))
    or exists (select 1 from public.video_subscriptions where subscription_code = nullif(p_subscription, ''))
$$;

-- ---------------------------------------------------------------- admin

create or replace function public.video_admin(p_token text, p_admins text[], p_action text, p_args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _me uuid := public.ai_user(p_token); _uid uuid; _q text := lower(trim(coalesce(p_args ->> 'q', ''))); _today date := public._video_today(); _start timestamptz := (public._video_today()::timestamp at time zone 'Africa/Nairobi'); _days int; _plan text;
begin
  if _me is null then return public._video_no('signin', 'Sign in first.'); end if;
  if not public._video_is_admin(_me, p_admins) then return public._video_no('forbidden', 'Admins only.'); end if;

  if p_action = 'stats' then
    return jsonb_build_object(
      'users', (select count(*) from public.video_profiles), 'users_today', (select count(*) from public.video_profiles where created_at >= _start),
      'videos_today', (select count(*) from public.video_generations where day = _today and not refunded), 'videos', (select count(*) from public.video_generations where not refunded),
      'failed_today', (select count(*) from public.video_generations where day = _today and status = 'failed'), 'stories_today', (select count(*) from public.video_stories where at >= _start),
      'revenue', (select coalesce(sum(amount), 0) from public.video_payments where status = 'paid'),
      'revenue_month', (select coalesce(sum(amount), 0) from public.video_payments where status = 'paid' and paid_at >= (date_trunc('month', _today)::timestamp at time zone 'Africa/Nairobi')),
      'revenue_today', (select coalesce(sum(amount), 0) from public.video_payments where status = 'paid' and paid_at >= _start),
      'creator', (select count(*) from public.video_profiles where plan = 'creator' and plan_expires_at > now()), 'studio', (select count(*) from public.video_profiles where plan = 'studio' and plan_expires_at > now()),
      'renewing', (select count(*) from public.video_subscriptions where status = 'active'),
      'payments', (select coalesce(jsonb_agg(v), '[]') from (select y.created_at, y.amount, y.plan, y.status, y.channel, y.note, u.email from public.video_payments y join auth.users u on u.id = y.user_id order by y.created_at desc limit 20) v));
  elsif p_action = 'failed' then
    return jsonb_build_object('failed', (select coalesce(jsonb_agg(v), '[]') from (select g.created_at, g.title, g.error, g.refunded, g.plan, u.email from public.video_generations g join auth.users u on u.id = g.user_id where g.status = 'failed' order by g.created_at desc limit 100) v));
  elsif p_action = 'users' then
    return jsonb_build_object('users', (select coalesce(jsonb_agg(v), '[]') from (
      select v.user_id as id, u.email, p.display_name as name, p.username, case when v.plan_expires_at > now() then v.plan else 'free' end as plan, case when v.plan_expires_at > now() then v.plan_expires_at end as expires_at,
        case when v.daily_reset_date = _today then v.daily_count else 0 end as used, v.banned_at is not null as banned, v.source, v.created_at, public._video_is_admin(v.user_id, p_admins) as admin,
        (select count(*) from public.video_generations g where g.user_id = v.user_id and not g.refunded) as videos, (select coalesce(sum(amount), 0) from public.video_payments y where y.user_id = v.user_id and y.status = 'paid') as paid
      from public.video_profiles v join auth.users u on u.id = v.user_id left join public.profiles p on p.user_id = v.user_id
      where _q = '' or position(_q in lower(coalesce(u.email, ''))) > 0 or position(_q in lower(coalesce(p.username, ''))) > 0 or position(_q in lower(coalesce(p.display_name, ''))) > 0 or v.user_id::text = _q
      order by v.created_at desc limit 50) v));
  end if;

  -- Everything below changes one person.
  begin _uid := (p_args ->> 'user')::uuid; exception when others then _uid := null; end;
  if _uid is null or not exists (select 1 from public.video_profiles where user_id = _uid) then return public._video_no('bad', 'No such person.'); end if;
  if p_action = 'grant' then
    _plan := p_args ->> 'plan'; _days := least(3650, greatest(1, coalesce((p_args ->> 'days')::int, 30)));
    if _plan is null or _plan not in ('creator', 'studio') then return public._video_no('bad', 'Choose Creator or Studio.'); end if;
    perform public._video_profile(_uid);
    update public.video_profiles set plan_expires_at = case when plan = _plan and plan_expires_at > now() then plan_expires_at else now() end + make_interval(days => _days), plan = _plan, updated_at = now() where user_id = _uid;
  elsif p_action = 'revoke' then
    update public.video_profiles set plan = 'free', plan_expires_at = now(), updated_at = now() where user_id = _uid;
  elsif p_action = 'ban' then
    if public._video_is_admin(_uid, p_admins) then return public._video_no('bad', 'An admin cannot be banned.'); end if;
    update public.video_profiles set banned_at = now(), ban_reason = left(p_args ->> 'reason', 200), updated_at = now() where user_id = _uid;
  elsif p_action = 'unban' then
    update public.video_profiles set banned_at = null, ban_reason = null, updated_at = now() where user_id = _uid;
  elsif p_action = 'reset' then
    update public.video_profiles set daily_count = 0, daily_stories = 0, daily_refunds = 0, daily_reset_date = _today, updated_at = now() where user_id = _uid;
  else
    return public._video_no('bad', 'Unknown action.');
  end if;
  insert into public.video_admin_log (admin_id, action, target, detail) values (_me, p_action, _uid, p_args - 'user');
  -- The function stops the card of somebody who is banned or loses the plan.
  return jsonb_build_object('ok', true, 'user', _uid);
end $$;

-- ---------------------------------------------------------------- for the server only
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname like 'video\_%' or p.proname like '\_video\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
