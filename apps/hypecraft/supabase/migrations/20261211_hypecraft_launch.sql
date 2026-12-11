-- HypeCraft (formerly Aurora Market) launch fixes. Safe to run more than once.
-- Undo the demo lock with: update public.bz_sellers set is_demo = false where ...;

-- 1. Demo sellers (seeded, owned by nobody) stay browsable but can never take real money.
alter table public.bz_sellers add column if not exists is_demo boolean not null default false;
update public.bz_sellers set is_demo = true where user_id is null;

-- 2. Checkout: refuse demo items; the M-Pesa number is optional because Paystack's secure page asks for it.
do $$
declare d text := pg_get_functiondef('public.bz_create_checkout(uuid,jsonb,text,text,jsonb,text)'::regprocedure);
begin
  if position('DEMO_ITEM' in d) = 0 then
    d := replace(d, $a$if v_seller.kyc_status <> 'verified' then raise exception 'NOT_AVAILABLE'; end if;$a$,
                    $a$if v_seller.kyc_status <> 'verified' then raise exception 'NOT_AVAILABLE'; end if;
    if v_seller.is_demo then raise exception 'DEMO_ITEM:%', prod.title; end if;$a$);
    d := replace(d, $a$if p_method = 'mpesa' and (p_phone is null or p_phone !~ '^254[17]\d{8}$') then raise exception 'BAD_PHONE'; end if;$a$,
                    $a$if p_method = 'mpesa' and p_phone is not null and p_phone !~ '^254[17]\d{8}$' then raise exception 'BAD_PHONE'; end if;$a$);
    if position('DEMO_ITEM' in d) = 0 or position('p_phone is not null and' in d) = 0 then raise exception 'patch did not apply'; end if;
    execute d;
  end if;
end $$;

-- 3. Live updates for order status and order chat (Row-Level Security still decides who receives what).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bz_orders') then
    alter publication supabase_realtime add table public.bz_orders; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bz_messages') then
    alter publication supabase_realtime add table public.bz_messages; end if;
end $$;

-- 4. Admins can see checkouts, so a payment that arrived after its checkout expired (refund due) shows in the console.
drop policy if exists "bz_checkouts admin read" on public.bz_checkouts;
create policy "bz_checkouts admin read" on public.bz_checkouts for select using (public.bz_is_admin());
