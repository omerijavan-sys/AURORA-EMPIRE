\set ON_ERROR_STOP on
\set dev '00000000-0000-4000-8000-00000000000a'
\set other '00000000-0000-4000-8000-00000000000b'
\set boss '00000000-0000-4000-8000-00000000000c'
insert into auth.users values (:'dev'), (:'other'), (:'boss');
insert into user_roles values (:'boss', 'admin');
insert into store_developers values (:'dev', 'Dev', 'dev@example.com', null, 'approved'), (:'other', 'Other', 'o@example.com', null, 'approved');

-- expect(sql, message): the statement must fail with a message containing this
create function expect(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if position(want in sqlerrm) > 0 then return; end if;
    raise exception 'wrong error for %: %', q, sqlerrm;
  end;
  raise exception 'should have failed: %', q;
end $$;
create function ok(v boolean, what text) returns void language plpgsql as $$ begin if v is not true then raise exception 'FAILED: %', what; end if; end $$;
create function make(n int, owner uuid) returns uuid language plpgsql as $$
declare i uuid := ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
begin
  insert into store_submissions (id, user_id, app_name, summary, about, category, version, privacy_url, data_note, file_path)
    values (i, owner, 'App ' || n, 'A short line about it', repeat('about ', 10), 'Games', '1.0', 'https://example.com/p', 'None at all ok', owner || '/' || i || '.apk');
  return i;
end $$;
select make(1, :'dev') as a, make(2, :'dev') as b, make(3, :'other') as c \gset
\set icon 'data:image/png;base64,AAAA'
\set shots '["data:image/jpeg;base64,AAAA","data:image/jpeg;base64,BBBB"]'
select expect(format('select store_submission_media(%L,%L,%L,%L,%L,%L)', :'other', :'a', :'icon', :'shots', '', '3+'), 'not found');
select expect(format('select store_submission_media(%L,%L,%L,%L,%L,%L)', :'dev', :'a', 'https://x/y.png', :'shots', '', '3+'), 'icon');
select expect(format('select store_submission_media(%L,%L,%L,%L,%L,%L)', :'dev', :'a', :'icon', '[]', '', '3+'), 'screenshots');
select store_submission_media(:'dev', :'a', :'icon', :'shots', 'First', '3+');
select store_submission_media(:'dev', :'b', :'icon', :'shots', 'Second', '3+');
select store_submission_media(:'other', :'c', :'icon', :'shots', '', '3+');
update store_submissions set status = 'pending';
\set sha 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
insert into storage.objects select 'store-submissions', 'published/' || id || '/' || :'sha' || '.apk', '{"size": 20000}' from store_submissions;
create function pub(i uuid, pkg text, code bigint) returns text language sql as $$
  select format('select store_publish(%L,%L,%L,%s,%L,24,%L,%L)', i, repeat('a', 64), pkg, code, '1.0', '["android.permission.INTERNET"]',
    (select updated_at from store_submissions where id = i)) $$;

select expect(pub(:'a', 'com.dev.app', 1), 'Admins only');
select set_config('test.uid', :'boss', false);
select expect(pub(:'a', 'ke.co.primegramx.store', 1), 'reserved');
do $$ begin execute pub('10000000-0000-4000-8000-000000000001', 'com.dev.app', 1); end $$;
select ok(jsonb_array_length(store_listings()) = 1, 'listed once');
select ok(store_listings()::text !~ 'example.com|published/|user_id', 'nothing private in the public list');
select ok(store_listing(:'a') ->> 'whats_new' = 'First', 'detail');
select ok(store_listing_file(:'a') ->> 'path' like 'published/%', 'file path');
select expect(pub(:'c', 'com.dev.app', 5), 'Another developer');
select expect(pub(:'b', 'com.dev.app', 1), 'already has this version');
do $$ begin execute pub('10000000-0000-4000-8000-000000000002', 'com.dev.app', 2); end $$;
select ok(jsonb_array_length(store_listings()) = 1 and store_listings() -> 0 ->> 'id' = :'b' and (store_listings() -> 0 ->> 'downloads')::int = 1, 'update replaces and keeps the count');
select store_app_report(:'b', 'It crashes on open', gen_random_uuid());
select ok(store_publish_queue()::text like '%It crashes on open%', 'admin sees the report');
update store_submissions set status = 'rejected' where id = :'b';
select ok(store_listings() = '[]'::jsonb and store_listing(:'b') is null and store_listing_file(:'b') is null, 'rejecting unlists');
do $$ begin execute pub('10000000-0000-4000-8000-000000000001', 'com.dev.app', 1); end $$;
update store_developers set status = 'rejected' where user_id = :'dev';
select ok(store_listings() = '[]'::jsonb, 'a suspended developer''s apps are hidden');
update store_developers set status = 'approved' where user_id = :'dev';
select expect(format('select store_app_unlist(%L,%L)', :'other', :'a'), 'not in the store');
select store_app_unlist(:'dev', :'a');
select ok(store_listings() = '[]'::jsonb, 'developer unlists');
set role anon;
select expect('select store_publish_queue()', 'permission denied');
select expect(format('select store_listing_file(%L)', :'a'), 'permission denied');
select expect('select * from store_submissions', 'permission denied');
select 'ALL PUBLISHING CHECKS PASSED';
