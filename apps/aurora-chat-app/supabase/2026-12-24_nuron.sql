-- Nuron: paid verified badge, admin-only channels and scheduled messages. No tables or data are removed.
-- NOT APPLIED YET: it changes the live Primegram database, so it waits for the owner's approval.
-- Deploy functions/nuron-badge after it.

-- ---------- paid verified badge ----------
-- Separate from Primegram's document-checked tick: it shows in Nuron only and ends when the paid days end.
create table if not exists public.nuron_badge_plan (
  id text primary key default 'monthly',
  price_kes integer not null check (price_kes >= 10),
  days integer not null check (days > 0)
);
insert into public.nuron_badge_plan (id, price_kes, days) values ('monthly', 500, 30) on conflict (id) do nothing;

create table if not exists public.nuron_badge_payments (
  reference text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_kes integer not null,
  days integer not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists nuron_badge_payments_user on public.nuron_badge_payments (user_id, status);

create table if not exists public.nuron_badges (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);

alter table public.nuron_badge_plan enable row level security;
alter table public.nuron_badge_payments enable row level security;
alter table public.nuron_badges enable row level security;
drop policy if exists plan_read on public.nuron_badge_plan;
create policy plan_read on public.nuron_badge_plan for select to authenticated using (true);
drop policy if exists payments_own on public.nuron_badge_payments;
create policy payments_own on public.nuron_badge_payments for select to authenticated using (user_id = auth.uid());
drop policy if exists badge_own on public.nuron_badges;
create policy badge_own on public.nuron_badges for select to authenticated using (user_id = auth.uid());

-- Marks a payment paid and adds its days, once. Only the server (after checking with Paystack) may call it.
create or replace function public.nuron_badge_grant(_reference text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare p public.nuron_badge_payments; until timestamptz;
begin
  update public.nuron_badge_payments set status = 'paid', paid_at = now()
   where reference = _reference and status = 'pending' returning * into p;
  if not found then return null; end if;
  insert into public.nuron_badges as b (user_id, expires_at) values (p.user_id, now() + make_interval(days => p.days))
  on conflict (user_id) do update set expires_at = greatest(now(), b.expires_at) + make_interval(days => p.days)
  returning expires_at into until;
  return until;
end $$;
revoke all on function public.nuron_badge_grant(text) from public, anon, authenticated;
grant execute on function public.nuron_badge_grant(text) to service_role;

create or replace view public.ac_people with (security_barrier = true) as
 select id, username, display_name,
   case when ac_allows(id, 'about') then about else null::text end as about,
   case when ac_allows(id, 'photo') then avatar_url else null::text end as avatar_url,
   (coalesce(is_verified, false) or exists (select 1 from public.nuron_badges b where b.user_id = p.id and b.expires_at > now())) as is_verified,
   accent_color,
   case when id = auth.uid() or not coalesce(hide_last_seen, false) then last_seen else null::timestamptz end as last_seen,
   hide_last_seen, e2e_key,
   case when id = auth.uid() then privacy else null::jsonb end as privacy
 from ac_profiles p
 where auth.uid() is not null;

-- ---------- channels: groups where only admins post ----------
alter table public.ac_conversations add column if not exists announce boolean not null default false;
drop policy if exists msg_announce on public.ac_messages;
create policy msg_announce on public.ac_messages as restrictive for insert to authenticated
  with check (ac_is_admin(conversation_id) or not exists (select 1 from public.ac_conversations c where c.id = conversation_id and c.announce and c.is_group));

-- ---------- scheduled messages ----------
-- Holds exactly what will be inserted, so an encrypted chat's text is already sealed on the sender's device.
create table if not exists public.ac_scheduled (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.ac_conversations(id) on delete cascade,
  body text check (char_length(body) <= 8000),
  media_meta jsonb not null default '{}'::jsonb,
  send_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists ac_scheduled_due on public.ac_scheduled (send_at);
alter table public.ac_scheduled enable row level security;
drop policy if exists scheduled_own on public.ac_scheduled;
create policy scheduled_own on public.ac_scheduled for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and ac_is_member(conversation_id));

create or replace function public.ac_send_due() returns integer
language plpgsql security definer set search_path = public as $$
declare s record; n integer := 0;
begin
  for s in delete from public.ac_scheduled where id in
      (select id from public.ac_scheduled where send_at <= now() order by send_at limit 200 for update skip locked)
    returning * loop
    -- The same rules as sending by hand, checked as the sender at send time.
    perform set_config('request.jwt.claims', json_build_object('sub', s.user_id, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', s.user_id::text, true);
    begin
      if ac_is_member(s.conversation_id) and not ac_direct_blocked(s.conversation_id)
         and (ac_is_admin(s.conversation_id) or not exists (select 1 from ac_conversations c where c.id = s.conversation_id and c.announce and c.is_group)) then
        insert into ac_messages (conversation_id, sender_id, kind, body, media_meta)
        values (s.conversation_id, s.user_id, 'text', s.body, s.media_meta);
        n := n + 1;
      end if;
    exception when others then raise warning 'ac_send_due %: %', s.id, sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.ac_send_due() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('nuron-send-due', '* * * * *', 'select public.ac_send_due()');
