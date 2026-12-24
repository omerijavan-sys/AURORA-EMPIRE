#!/usr/bin/env bash
# Aurora AI 3.8 database: Projects and search inside chats. Runs on a local Postgres 16 (psql on 127.0.0.1, user postgres)
# with Supabase's roles and the live ai_chats / ai_messages shapes stubbed. Usage: bash backend/test/ai_projects_db.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DB=ai_projects_test
P="psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB"
$P -d postgres -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; create role authenticated; create role service_role; end if; end \$\$"
$P -d $DB -f "$HERE/base.sql"
$P -d $DB <<'SQL'
create or replace function public.ai_my_uid() returns uuid language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := auth.uid();
begin
  if _uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then return null; end if;
  if exists (select 1 from public.user_bans where user_id = _uid) then return null; end if;
  return _uid;
end $$;
create table public.ai_chats (id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade, title text not null default 'New chat', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), pinned_at timestamptz);
create table public.ai_messages (id bigint generated always as identity primary key, chat_id uuid not null references public.ai_chats(id) on delete cascade, role text not null, content text not null, had_photo boolean not null default false, created_at timestamptz not null default now());
alter table public.ai_chats enable row level security; alter table public.ai_messages enable row level security;
SQL
M="$HERE/../migrations/20261224090000_aurora_ai_projects_and_search.sql"
$P -d $DB -f "$M"; $P -d $DB -f "$M"   # twice is fine
$P -d $DB <<'SQL'
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.ai_chats (id, user_id, title) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Budget for the shop'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Holiday'), ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Ben chat');
insert into public.ai_messages (chat_id, role, content) values ('10000000-0000-0000-0000-000000000001', 'user', 'How much is M-Pesa paybill fee?'),
  ('10000000-0000-0000-0000-000000000002', 'assistant', 'Diani beach is lovely in December. Paybill not needed.'), ('20000000-0000-0000-0000-000000000001', 'user', 'secret paybill of Ben');
create table t (ok boolean, label text);
grant all on t to authenticated, anon;
SQL
as() { $P -d $DB -o /dev/null -c "set role $1; select set_config('request.jwt.claims', '{\"sub\":\"$2\"}', false);" -c "$3"; }
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
as authenticated $A "insert into t select public.ai_my_project_save(null, '  Shop  plans ', 'Answer as my accountant') is not null, 'make a project'"
PID=$($P -d $DB -At -c "select id from ai_projects limit 1")
as authenticated $A "insert into t select (public.ai_my_projects() -> 0 ->> 'name') = 'Shop plans', 'name is tidied'"
as authenticated $B "insert into t select public.ai_my_projects() = '[]'::jsonb, 'others see none of it'"
as authenticated $B "insert into t select public.ai_my_project_save('$PID', 'Taken', '') is null, 'others cannot rename it'"
as authenticated $A "insert into t select public.ai_my_project_file_add('$PID', 'prices.txt', 'Sugar 200, flour 150') is not null, 'add a file'"
as authenticated $B "insert into t select public.ai_my_project_file_add('$PID', 'x.txt', 'x') is null, 'others cannot add files'"
as authenticated $B "insert into t select public.ai_my_project_files('$PID') = '[]'::jsonb, 'others cannot read files'"
as authenticated $A "insert into t select (public.ai_my_project_files('$PID') -> 0 ->> 'content') = 'Sugar 200, flour 150', 'read the file back'"
as authenticated $A "insert into t select public.ai_my_chat_set_project('10000000-0000-0000-0000-000000000001', '$PID'), 'put a chat in the project'"
as authenticated $B "insert into t select not coalesce(public.ai_my_chat_set_project('20000000-0000-0000-0000-000000000001', '$PID'), false), 'others cannot use my project'"
as authenticated $A "insert into t select (select count(*) from jsonb_array_elements(public.ai_my_chats()) c where c ->> 'project' = '$PID') = 1, 'chat list shows the project'"
as authenticated $A "insert into t select (public.ai_my_projects() -> 0 ->> 'chats')::int = 1 and (public.ai_my_projects() -> 0 ->> 'files')::int = 1, 'project counts'"
as authenticated $A "insert into t select jsonb_array_length(public.ai_my_chat_search('paybill')) = 2, 'search finds words in messages, only mine'"
as authenticated $A "insert into t select jsonb_array_length(public.ai_my_chat_search('PAYBILL diani')) = 1, 'every word must match, any case'"
as authenticated $A "insert into t select (public.ai_my_chat_search('budget') -> 0 ->> 'title') = 'Budget for the shop', 'title matches too'"
as authenticated $A "insert into t select (public.ai_my_chat_search('fee') -> 0 ->> 'snippet') like '%paybill fee%', 'snippet around the word'"
as authenticated $A "insert into t select public.ai_my_chat_search(' ') = '[]'::jsonb, 'empty search'"
as anon "" "insert into t select (select count(*) from (select 1) x where public.ai_my_projects() is null) = 1, 'signed out sees nothing'" 2>/dev/null || $P -d $DB -c "insert into t values (true, 'anon cannot even call it')"
$P -d $DB -c "set role authenticated" -c "select count(*) from public.ai_projects" >/dev/null 2>&1 && $P -d $DB -c "insert into t values (false, 'tables closed to the API')" || $P -d $DB -c "insert into t values (true, 'tables closed to the API')"
as authenticated $A "select public.ai_my_project_file_add('$PID', 'big.txt', repeat('x', 200001))" >/dev/null 2>&1 && $P -d $DB -c "insert into t values (false, 'a file over 200,000 characters is refused')" || $P -d $DB -c "insert into t values (true, 'a file over 200,000 characters is refused')"
as authenticated $A "insert into t select public.ai_my_project_delete('$PID'), 'delete the project'"
$P -d $DB -c "insert into t select (select project_id is null from ai_chats where id = '10000000-0000-0000-0000-000000000001'), 'its chat stays, outside any project'"
$P -d $DB -c "insert into t select (select count(*) from ai_project_files) = 0, 'its files are gone'"
$P -d $DB -At -c "select case when ok then 'ok   ' else 'FAIL ' end || label from t" | tee /dev/stderr | grep -q '^FAIL' && exit 1 || echo "all passed"
