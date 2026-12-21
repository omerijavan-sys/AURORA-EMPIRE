-- Aurora AI functions and Primegram X tables the credits migrations build on, as they are live.
-- Shared by test_ai_credits_db.py and credits_acceptance.test.mjs (on top of base.sql).
alter table auth.users add column email text;
alter table auth.users add column if not exists created_at timestamptz not null default now();
create table public.transactions (id uuid primary key default gen_random_uuid(), reference text not null unique, payment_type text not null check (payment_type in ('tip','subscription','topup','ppv','group_verify','premium','gift','fundraiser')), buyer_id uuid, creator_id uuid, gross_kes numeric not null, platform_fee_kes numeric not null default 0, creator_net_kes numeric not null default 0, paystack_fee_kes numeric not null default 0, channel text, status text not null default 'pending', track_id uuid, raw jsonb, created_at timestamptz not null default now(), item text);
create function public.connect_banned(_uid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.user_bans where user_id = _uid and (expires_at is null or expires_at > now())) $$;
create or replace function public.ai_my_uid() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := auth.uid();
begin
  if _uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then return null; end if;
  if public.connect_banned(_uid) then return null; end if;
  return _uid;
end $$;
create table public.ai_blocks (user_id uuid primary key references auth.users(id) on delete cascade, reason text not null default '', until timestamptz, by_admin uuid, created_at timestamptz not null default now());
alter table public.ai_blocks enable row level security;
revoke all on public.ai_blocks from public, anon, authenticated;
create table public.ai_admin_log (id bigint generated always as identity primary key, admin_id uuid, action text not null, target uuid, detail jsonb not null default '{}'::jsonb, at timestamptz not null default now());
alter table public.ai_admin_log enable row level security;
revoke all on public.ai_admin_log from public, anon, authenticated;
create or replace function public._ai_admin() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := auth.uid();
begin
  if _uid is null or not public.has_role(_uid, 'admin') then raise exception 'Admins only' using errcode = '42501'; end if;
  return _uid;
end $$;
revoke all on function public._ai_admin() from public, anon, authenticated;
