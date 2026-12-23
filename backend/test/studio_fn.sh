#!/usr/bin/env bash
# astria-studio function tests (Deno): a scratch database with Aurora AI's and Astria Studio's migrations, the function with
# supabase-js swapped for studio_mock_supabase.ts. Needs deno and psql (PGHOST/PGPORT/PGUSER as usual).
set -euo pipefail
cd "$(dirname "$0")"
DB=astria_studio_fn_test
P="psql -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null 2>&1
$P -d "$DB" -f studio_base.sql >/dev/null
for f in 20261211180000_aurora_ai_free_and_my_chats 20261211210000_aurora_ai_models 20261211230000_aurora_ai_plans 20261217150000_aurora_ai_admin \
         20261217180000_aurora_ai_guest_two 20261222090000_aurora_ai_credits 20261222100000_aurora_ai_credits_app 20261222110000_aurora_ai_credits_admin \
         20261223130000_aurora_ai_media 20261223180000_astria_studio; do
  $P -d "$DB" -f "../migrations/$f.sql" >/dev/null 2>&1
done
$P -d "$DB" >/dev/null <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001','free@x'),('00000000-0000-4000-8000-000000000002','lite@x'),
  ('00000000-0000-4000-8000-000000000003','pro@x'),('00000000-0000-4000-8000-000000000004','pro2@x');
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-4000-8000-000000000007','guest@x', true);
insert into public.ai_accounts (user_id, plan, subscription_status, subscription_end_date, next_credit_reset, credits_balance) values
  ('00000000-0000-4000-8000-000000000002','lite','active',now()+interval '20 days',now()+interval '20 days',3000),
  ('00000000-0000-4000-8000-000000000003','pro','active',now()+interval '20 days',now()+interval '20 days',10000),
  ('00000000-0000-4000-8000-000000000004','pro','active',now()+interval '20 days',now()+interval '20 days',10000);
SQL
STUDIO_TEST_DB=$DB ${DENO:-deno} test --allow-env --allow-run=psql --allow-read --config deno.json studio_function.test.ts
$P -d postgres -c "drop database $DB" >/dev/null
