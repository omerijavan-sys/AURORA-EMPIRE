-- Astria Studio database tests: who may use the studio, people only reach their own projects, saves and conflicts,
-- duplicates, limits, generations, and that the API roles can't reach any of it. Run by backend/test/studio_db.sh.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.eq(got anyelement, want anyelement, what text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, want %', what, got, want; end if; raise notice 'ok  %', what; end $$;

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-4000-8000-000000000001', 'free@x', false),
  ('00000000-0000-4000-8000-000000000002', 'lite@x', false),
  ('00000000-0000-4000-8000-000000000003', 'pro@x', false),
  ('00000000-0000-4000-8000-000000000004', 'pro2@x', false),
  ('00000000-0000-4000-8000-000000000005', 'admin@x', false),
  ('00000000-0000-4000-8000-000000000006', 'expired@x', false),
  ('00000000-0000-4000-8000-000000000007', 'anon@x', true),
  ('00000000-0000-4000-8000-000000000008', 'banned@x', false),
  ('00000000-0000-4000-8000-000000000009', 'paused@x', false),
  ('00000000-0000-4000-8000-00000000000a', 'ultra@x', false);
insert into public.ai_accounts (user_id, plan, subscription_status, subscription_end_date, next_credit_reset, credits_balance) values
  ('00000000-0000-4000-8000-000000000002', 'lite', 'active', now() + interval '20 days', now() + interval '20 days', 3000),
  ('00000000-0000-4000-8000-000000000003', 'pro', 'active', now() + interval '20 days', now() + interval '20 days', 10000),
  ('00000000-0000-4000-8000-000000000004', 'pro', 'active', now() + interval '20 days', now() + interval '20 days', 10000),
  ('00000000-0000-4000-8000-000000000006', 'pro', 'active', now() - interval '1 day', now() + interval '20 days', 10000),
  ('00000000-0000-4000-8000-000000000008', 'pro', 'active', now() + interval '20 days', now() + interval '20 days', 10000),
  ('00000000-0000-4000-8000-000000000009', 'pro', 'active', now() + interval '20 days', now() + interval '20 days', 10000),
  ('00000000-0000-4000-8000-00000000000a', 'ultra', 'active', now() + interval '20 days', now() + interval '20 days', 30000);
insert into public.user_roles values ('00000000-0000-4000-8000-000000000005', 'admin');
insert into public.bans values ('00000000-0000-4000-8000-000000000008');
insert into public.ai_blocks (user_id, reason) values ('00000000-0000-4000-8000-000000000009', 'test');

-- ---------------------------------------------------------------- who may use the studio
select pg_temp.eq(public._ai_studio_access('00000000-0000-4000-8000-000000000001')->>'reason', 'pro', 'Free is sent to upgrade');
select pg_temp.eq(public._ai_studio_access('00000000-0000-4000-8000-000000000002')->>'reason', 'pro', 'Lite is sent to upgrade');
select pg_temp.eq((public._ai_studio_access('00000000-0000-4000-8000-000000000003')->>'ok')::boolean, true, 'Pro may use it');
select pg_temp.eq((public._ai_studio_access('00000000-0000-4000-8000-00000000000a')->>'ok')::boolean, true, 'Ultra may use it');
select pg_temp.eq((public._ai_studio_access('00000000-0000-4000-8000-000000000005')->>'ok')::boolean, true, 'an admin on Free may use it');
select pg_temp.eq(public._ai_studio_access('00000000-0000-4000-8000-000000000006')->>'reason', 'pro', 'a Pro plan whose time ran out is Free');
select pg_temp.eq((select plan from public.ai_accounts where user_id = '00000000-0000-4000-8000-000000000006'), 'free', '... and the account shows Free');
select pg_temp.eq(public._ai_studio_access('00000000-0000-4000-8000-000000000007')->>'reason', 'signin', 'a guest (anonymous) session is refused');
select pg_temp.eq(public._ai_studio_access('00000000-0000-4000-8000-000000000008')->>'reason', 'signin', 'a banned account is refused');
select pg_temp.eq(public._ai_studio_access('00000000-0000-4000-8000-000000000009')->>'reason', 'blocked', 'a paused account is refused');
select pg_temp.eq(public._ai_studio_access(null)->>'reason', 'signin', 'no one is refused');

-- every studio function checks first
select pg_temp.eq(public._studio_list('00000000-0000-4000-8000-000000000001')->>'reason', 'pro', 'Free: list refused');
select pg_temp.eq(public._studio_create('00000000-0000-4000-8000-000000000002', 'x', 120, 'C', 'major', '4/4', '{}', '')->>'reason', 'pro', 'Lite: create refused');
select pg_temp.eq((select count(*) from public.studio_projects)::int, 0, '... and nothing was made');
select pg_temp.eq(public._studio_gen_check('00000000-0000-4000-8000-000000000001', gen_random_uuid())->>'reason', 'pro', 'Free: generation refused');
select pg_temp.eq(public._studio_jobs('00000000-0000-4000-8000-000000000002', array[gen_random_uuid()])->>'reason', 'pro', 'Lite: audio links refused');

-- ---------------------------------------------------------------- projects are their owner's alone
create temp table t (k text primary key, v jsonb);
insert into t select 'p1', public._studio_create('00000000-0000-4000-8000-000000000003', '  First song ', 98.5, 'A', 'minor', '6/8', '{"v":1,"tracks":[]}', 'la la')->'project';
select pg_temp.eq((select v->>'name' from t where k = 'p1'), 'First song', 'create trims the name');
select pg_temp.eq((select (v->>'version')::int from t where k = 'p1'), 1, 'a new project is version 1');
select pg_temp.eq((select v->>'lyrics' from t where k = 'p1'), 'la la', 'lyrics are saved');
insert into t select 'p2', public._studio_create('00000000-0000-4000-8000-000000000004', 'Theirs', 120, 'C', 'major', '4/4', '{}', '')->'project';
select pg_temp.eq(jsonb_array_length(public._studio_list('00000000-0000-4000-8000-000000000003')->'projects'), 1, 'list shows only your own');
select pg_temp.eq(public._studio_list('00000000-0000-4000-8000-000000000003')->'projects'->0 ? 'doc', false, 'the list leaves out the documents');
select pg_temp.eq(public._studio_get('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p2'))->>'reason', 'missing', 'another person''s project can''t be opened');
select pg_temp.eq(public._studio_save('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p2'), null, 'x', 120, 'C', 'major', '4/4', '{}', '')->>'reason', 'missing', '... or saved');
select pg_temp.eq(public._studio_rename('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p2'), 'x')->>'reason', 'missing', '... or renamed');
select pg_temp.eq(public._studio_duplicate('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p2'), 'x')->>'reason', 'missing', '... or copied');
select pg_temp.eq(public._studio_delete('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p2'))->>'reason', 'missing', '... or deleted');
select pg_temp.eq((select name from public.studio_projects where id = (select (v->>'id')::uuid from t where k = 'p2')), 'Theirs', '... and it is unchanged');

-- ---------------------------------------------------------------- saving
select pg_temp.eq((public._studio_save('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'), 1, 'First song', 100, 'A', 'minor', '6/8', '{"v":1,"tracks":[],"clips":[]}', 'new words')->>'version')::int, 2, 'save makes version 2');
select pg_temp.eq(public._studio_save('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'), 1, 'Old tab', 90, 'A', 'minor', '6/8', '{}', '')->>'reason', 'conflict', 'a save from an older version is a conflict');
select pg_temp.eq((select name from public.studio_projects where id = (select (v->>'id')::uuid from t where k = 'p1')), 'First song', '... and changes nothing');
select pg_temp.eq((public._studio_save('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'), null, 'Kept mine', 90, 'A', 'minor', '6/8', '{}', '')->>'version')::int, 3, 'keeping my version overwrites');
do $$ begin
  perform public._studio_save('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'), null, 'x', 999, 'A', 'minor', '6/8', '{}', '');
  raise exception 'FAIL: a tempo of 999 was saved';
exception when check_violation then raise notice 'ok  the database refuses a tempo of 999';
end $$;
do $$ begin
  perform public._studio_save('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'), null, '   ', 120, 'A', 'minor', '6/8', '{}', '');
  raise exception 'FAIL: an empty name was saved';
exception when check_violation then raise notice 'ok  the database refuses an empty name';
end $$;

-- ---------------------------------------------------------------- duplicate moves recording paths to the copy's folder
update public.studio_projects set doc = jsonb_build_object('clips', jsonb_build_array(jsonb_build_object('audio', jsonb_build_object('src', 'rec',
  'ref', '00000000-0000-4000-8000-000000000003/' || id || '/take.webm')))) where id = (select (v->>'id')::uuid from t where k = 'p1');
insert into t select 'p3', public._studio_duplicate('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'), 'Copy')->'project';
select pg_temp.eq((select doc->'clips'->0->'audio'->>'ref' from public.studio_projects where id = (select (v->>'id')::uuid from t where k = 'p3')),
  '00000000-0000-4000-8000-000000000003/' || (select v->>'id' from t where k = 'p3') || '/take.webm', 'the copy points at its own recordings folder');
select pg_temp.eq((select lyrics from public.studio_projects where id = (select (v->>'id')::uuid from t where k = 'p3')), '', 'the copy has the original''s saved lyrics');

-- ---------------------------------------------------------------- 200 projects at most
insert into public.studio_projects (user_id, name) select '00000000-0000-4000-8000-00000000000a', 'n' || g from generate_series(1, 200) g;
select pg_temp.eq(public._studio_create('00000000-0000-4000-8000-00000000000a', 'one more', 120, 'C', 'major', '4/4', '{}', '')->>'reason', 'limit', 'the 201st project is refused');

-- ---------------------------------------------------------------- generations
insert into public.ai_media_jobs (id, user_id, model, kind, prompt, status, path, credits) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'lyria-4', 'music', 'x', 'done', '00000000-0000-4000-8000-000000000003/10000000-0000-4000-8000-000000000001.mp3', 150),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000004', 'lyria-4', 'music', 'x', 'done', '00000000-0000-4000-8000-000000000004/10000000-0000-4000-8000-000000000002.mp3', 150),
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003', 'lyria-4', 'music', 'x', 'running', null, 150);
select pg_temp.eq((public._studio_gen_check('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'))->>'ok')::boolean, true, 'Pro can generate into their project');
select pg_temp.eq(public._studio_gen_check('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p2'))->>'reason', 'missing', '... not into someone else''s');
select pg_temp.eq(public._studio_gen_check('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'))->>'lyrics', '', 'generation reads the saved lyrics');
select pg_temp.eq((public._studio_gen_link('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', (select (v->>'id')::uuid from t where k = 'p1'), 'abc', 'track')->>'ok')::boolean, true, 'link your own job');
select pg_temp.eq(public._studio_gen_link('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', (select (v->>'id')::uuid from t where k = 'p1'), null, 'song')->>'reason', 'missing', 'someone else''s job can''t be linked');
select pg_temp.eq(jsonb_array_length(public._studio_gen_list('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p1'))->'jobs'), 1, 'the project lists its generation');
select pg_temp.eq(jsonb_array_length(public._studio_jobs('00000000-0000-4000-8000-000000000003', array['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003']::uuid[])->'jobs'), 1,
  'audio links only for your own finished jobs');
select pg_temp.eq((public._studio_gen_placed('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001')->>'ok')::boolean, true, 'mark placed');
with j as (insert into public.ai_media_jobs (user_id, model, kind, prompt) select '00000000-0000-4000-8000-000000000004', 'lyria-clip', 'music', 'x' from generate_series(1, 30) returning id)
insert into public.studio_generations (job_id, user_id, project_id) select id, '00000000-0000-4000-8000-000000000004', (select (v->>'id')::uuid from t where k = 'p2') from j;
select pg_temp.eq(public._studio_gen_check('00000000-0000-4000-8000-000000000004', (select (v->>'id')::uuid from t where k = 'p2'))->>'reason', 'hourly', 'the 31st generation in an hour is refused');

-- credits for a generation go through Create music's own charge and refund
select pg_temp.eq((select (c->>'cost')::int from (select public._ai_media_charge('00000000-0000-4000-8000-000000000003', 'lyria-4') c) s), 150, 'Lyria 4 charges 150 credits');
select pg_temp.eq((select credits_balance from public.ai_accounts where user_id = '00000000-0000-4000-8000-000000000003'), 9850, '... taken from the plan credits');
select pg_temp.eq((public.ai_credit_refund((select max(id) from public.ai_credit_transactions where kind = 'charge' and user_id = '00000000-0000-4000-8000-000000000003'), 'test')->>'ok')::boolean, true, 'a failed one is refunded');
select pg_temp.eq((select credits_balance from public.ai_accounts where user_id = '00000000-0000-4000-8000-000000000003'), 10000, '... and the credits are back');

-- ---------------------------------------------------------------- delete
select pg_temp.eq((public._studio_delete('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p3'))->>'ok')::boolean, true, 'delete your own');
select pg_temp.eq(public._studio_get('00000000-0000-4000-8000-000000000003', (select (v->>'id')::uuid from t where k = 'p3'))->>'reason', 'missing', '... and it is gone');

-- ---------------------------------------------------------------- the API roles reach nothing
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    begin perform * from public.studio_projects limit 1; raise exception 'FAIL: % read studio_projects', r; exception when insufficient_privilege then null; end;
    begin perform * from public.studio_generations limit 1; raise exception 'FAIL: % read studio_generations', r; exception when insufficient_privilege then null; end;
    begin perform public._studio_list('00000000-0000-4000-8000-000000000003'); raise exception 'FAIL: % ran _studio_list', r; exception when insufficient_privilege then null; end;
    begin perform public._ai_studio_access('00000000-0000-4000-8000-000000000003'); raise exception 'FAIL: % ran _ai_studio_access', r; exception when insufficient_privilege then null; end;
    begin perform public._studio_save('00000000-0000-4000-8000-000000000003', gen_random_uuid(), null, 'x', 120, 'C', 'major', '4/4', '{}', ''); raise exception 'FAIL: % ran _studio_save', r; exception when insufficient_privilege then null; end;
    reset role;
  end loop;
  raise notice 'ok  anon and signed-in API callers can''t read the tables or run the functions';
end $$;
select pg_temp.eq((select public from storage.buckets where id = 'astria-studio'), false, 'the recordings bucket is private');
