-- Auri Premium (KES 199 for 30 days, sold in Prime Pay as product auri_premium; prime_has_entitlement says who has it).
-- Premium members get their own daily allowance of the AI voice features, so they keep working after the free pool
-- that everyone shares is used up. Counted per person per day here; only the edge functions (service role) write it.
create table if not exists public.auri_premium_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('voice_seconds', 'dub_parts')),
  amount integer not null default 0,
  primary key (user_id, day, kind)
);
alter table public.auri_premium_usage enable row level security;
revoke all on public.auri_premium_usage from anon, authenticated;

create or replace function public.auri_premium_claim(u uuid, k text, n integer, cap integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if n < 1 or n > cap then return false; end if;
  insert into public.auri_premium_usage as x (user_id, day, kind, amount) values (u, (now() at time zone 'utc')::date, k, n)
    on conflict (user_id, day, kind) do update set amount = x.amount + n where x.amount + n <= cap;
  return found;
end $$;
revoke all on function public.auri_premium_claim(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.auri_premium_claim(uuid, text, integer, integer) to service_role;

-- Members see what Premium gives them and when it ends (their own row only).
create or replace function public.auri_my_premium() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'active', public.prime_has_entitlement('auri_premium'),
    'until', (select expires_at from public.prime_entitlements where user_id = auth.uid() and product_id = 'auri_premium'),
    'price_cents', (select price_cents from public.prime_products where id = 'auri_premium'))
$$;
revoke all on function public.auri_my_premium() from public, anon;
grant execute on function public.auri_my_premium() to authenticated;
