# Tagging people in posts (20261210200000_post_tags.sql), on a local Postgres 16
# with Supabase's roles stubbed. Run: python3 backend/test/test_post_tags_db.py
import pathlib, uuid
import psycopg

HERE = pathlib.Path(__file__).resolve().parent
NEW = HERE.parent / 'migrations' / '20261210200000_post_tags.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'post_tags_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else:
        failed += 1; print('FAIL', label, extra)

# The parts of PrimeGram X's schema this migration builds on, as they are live.
PRIMEGRAM = """
create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid not null, caption text, media_type text not null default 'image',
  visibility text not null default 'public', created_at timestamptz not null default now());
alter table public.posts enable row level security;
create policy "Members can view posts" on public.posts for select to authenticated
  using (auth.uid() is not null and (visibility = 'public' or user_id = auth.uid()));
create table public.post_comments (id uuid primary key default gen_random_uuid(), post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null, content text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.post_comments enable row level security;
create policy "Members can view comments" on public.post_comments for select to authenticated using (auth.uid() is not null);
create policy "Users can comment as themselves" on public.post_comments for insert to authenticated with check (auth.uid() = user_id);

create table public.user_blocks (blocker_id uuid, blocked_id uuid, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null, actor_id uuid, type text not null,
  post_id uuid references public.posts(id) on delete cascade, ref_id uuid, body text, read boolean default false, created_at timestamptz default now(),
  unique (user_id, type, ref_id));
create function public._notify(p_user uuid, p_actor uuid, p_type text, p_post uuid, p_ref uuid, p_body text) returns void language plpgsql security definer set search_path = public as $f$
begin
  if p_user is null or p_user = p_actor then return; end if;
  insert into notifications (user_id, actor_id, type, post_id, ref_id, body) values (p_user, p_actor, p_type, p_post, p_ref, left(p_body, 140))
  on conflict (user_id, type, ref_id) do nothing;
end $f$;
"""



with psycopg.connect(DSN + 'postgres', autocommit=True) as c:
    c.execute(f'drop database if exists {NAME} with (force)')
    c.execute(f"create database {NAME} encoding 'UTF8' template template0 locale 'C.UTF-8'")
    for role in ('anon', 'authenticated'):
        if not c.execute('select 1 from pg_roles where rolname = %s', [role]).fetchone():
            c.execute(f'create role {role} nologin')

U = {k: str(uuid.uuid4()) for k in ['ana', 'ben', 'cat', 'dan']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute((HERE / 'base.sql').read_text())
    c.execute(PRIMEGRAM)
    c.execute(NEW.read_text())
    c.execute(NEW.read_text())  # twice is fine
    for u in U.values(): c.execute('insert into auth.users values (%s, false)', [u])
    post = c.execute("insert into posts (user_id, caption) values (%s, 'p') returning id", [U['ana']]).fetchone()[0]
    hidden = c.execute("insert into posts (user_id, caption, visibility) values (%s, 'h', 'followers') returning id", [U['ana']]).fetchone()[0]
    story = c.execute("insert into posts (user_id, media_type) values (%s, 'story') returning id", [U['ana']]).fetchone()[0]
    bens = c.execute("insert into posts (user_id) values (%s) returning id", [U['ben']]).fetchone()[0]
    c.execute('insert into user_blocks (blocker_id, blocked_id) values (%s, %s)', [U['dan'], U['ana']])

def as_user(c, uid):
    c.execute('set role authenticated')
    c.execute("select set_config('request.jwt.claims', %s, false)", [f'{{"sub":"{uid}"}}'])

def attempt(sql, args, uid):
    with psycopg.connect(DSN + NAME, autocommit=True) as c:
        as_user(c, uid)
        try:
            r = c.execute(sql, args)
            return True, (r.fetchall() if r.description else r.rowcount)
        except psycopg.Error as e:
            return False, str(e).splitlines()[0]
def sql(q, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as c:
        r = c.execute(q, args)
        return r.fetchall() if r.description else r.rowcount

TAG = 'insert into post_tags (post_id, user_id) values (%s, %s)'
ok, _ = attempt(TAG, [post, U['ben']], U['ana'])
check('owner tags someone', ok, _)
n = sql("select actor_id, type, post_id, body from notifications where user_id = %s", [U['ben']])
check('the tagged person gets an alert', len(n) == 1 and str(n[0][0]) == U['ana'] and n[0][1] == 'mention' and n[0][3] == 'tagged you in a post', n)
ok, err = attempt(TAG, [post, U['ben']], U['ana'])
check('tagging twice is refused by the key', not ok and 'duplicate' in err, err)
ok, err = attempt(TAG, [bens, U['cat']], U['ana'])
check("cannot tag people in someone else's post", not ok, err)
ok, err = attempt(TAG, [post, U['ana']], U['ana'])
check('cannot tag yourself', not ok, err)
ok, err = attempt(TAG, [story, U['ben']], U['ana'])
check('no tags on stories', not ok, err)
ok, err = attempt(TAG, [post, U['dan']], U['ana'])
check('cannot tag someone who blocked you', not ok, err)
ok, rows = attempt('select user_id from post_tags where post_id = %s', [post], U['cat'])
check('members see tags on a public post', ok and len(rows) == 1, rows)
sql(TAG, [hidden, U['ben']])
ok, rows = attempt('select user_id from post_tags where post_id = %s', [hidden], U['cat'])
check("tags on a post you can't see stay hidden", ok and rows == [], rows)
ok, n = attempt('delete from post_tags where post_id = %s and user_id = %s', [post, U['ben']], U['cat'])
check("a stranger can't remove a tag", ok and n == 0, n)
ok, n = attempt('delete from post_tags where post_id = %s and user_id = %s', [post, U['ben']], U['ben'])
check('the tagged person removes themselves', ok and n == 1, n)
check('removing the tag takes the alert back', sql("select count(*) from notifications where user_id = %s and post_id = %s", [U['ben'], post])[0][0] == 0)
attempt(TAG, [post, U['cat']], U['ana'])
ok, n = attempt('delete from post_tags where post_id = %s and user_id = %s', [post, U['cat']], U['ana'])
check('the owner removes a tag', ok and n == 1, n)
for _ in range(20): sql('insert into auth.users values (gen_random_uuid(), false)')
others = [r[0] for r in sql("select id from auth.users where id <> all(%s::uuid[]) limit 21", [list(U.values())])]
for o in others[:20]: sql(TAG, [post, o])
ok, err = attempt(TAG, [post, U['cat']], U['ana'])
check('20 people a post at most', not ok and '20' in err, err)
sql('delete from posts where id = %s', [post])
check('deleting a post deletes its tags', sql('select count(*) from post_tags where post_id = %s', [post])[0][0] == 0)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('set role anon')
    try: c.execute('select * from post_tags'); check('anon cannot read tags', False)
    except psycopg.Error: check('anon cannot read tags', True)

print(f'post tags: {passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
