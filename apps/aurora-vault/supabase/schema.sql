-- Aurora Vault — Supabase Postgres schema (matches src/services/storage.ts SupabaseRepository)
-- Every row is owned by the signed-in user; Row Level Security enforces isolation.

create table if not exists public.transactions (
  id            text primary key,
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code          text not null,
  amount        numeric(14,2) not null check (amount > 0),
  cost          numeric(10,2) not null default 0,
  counterparty  text not null,
  phone         text,
  account       text,
  occurred_at   timestamptz not null,
  type          text not null check (type in ('Inflow','Expense','Airtime/Data','Pochi/Till Transfer')),
  channel       text not null,
  category      text not null,
  balance_after numeric(14,2),
  raw           text,
  source        text not null default 'sms' check (source in ('sms','manual')),
  created_at    timestamptz not null default now(),
  unique (user_id, code)
);
create index if not exists transactions_user_date on public.transactions (user_id, occurred_at desc);

create table if not exists public.goals (
  id                text primary key,
  user_id           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name              text not null,
  target            numeric(14,2) not null check (target > 0),
  saved             numeric(14,2) not null default 0 check (saved >= 0),
  lock_until        date,
  color             text not null default 'emerald',
  auto_save_percent int not null default 0 check (auto_save_percent between 0 and 100),
  contributions     jsonb not null default '[]'::jsonb,
  created_at        timestamptz not null default now()
);

create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data    jsonb not null default '{}'::jsonb
);

-- STK Push results written by the edge function's Daraja callback.
create table if not exists public.stk_requests (
  checkout_request_id text primary key,
  user_id             uuid references auth.users(id) on delete cascade,
  goal_id             text,
  amount              numeric(14,2) not null,
  phone               text not null,
  result_code         text,
  result_desc         text,
  mpesa_receipt       text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

alter table public.transactions enable row level security;
alter table public.goals        enable row level security;
alter table public.settings     enable row level security;
alter table public.stk_requests enable row level security;

create policy "own transactions" on public.transactions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own goals"        on public.goals        for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own settings"     on public.settings     for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "read own stk"     on public.stk_requests for select using (user_id = auth.uid());
