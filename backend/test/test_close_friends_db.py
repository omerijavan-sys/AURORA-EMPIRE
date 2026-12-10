# Close friends stories (20261211120000_close_friends.sql), on a local Postgres 16
# with Supabase's roles stubbed. Run: python3 backend/test/test_close_friends_db.py
import pathlib, uuid
import psycopg

HERE = pathlib.Path(__file__).resolve().parent
NEW = HERE.parent / 'migrations' / '20261211120000_close_friends.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'close_friends_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else:
        failed += 1; print('FAIL', label, extra)

# The parts of PrimeGram X's schema this migration builds on, with the rules as they are live.
PRIMEGRAM = """
create table public.follows (follower_id uuid not null, following_id uuid not null, unique (follower_id, following_id));
create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid not null, caption text, media_type text not null default 'image',
  is_adult boolean default false, visibility text not null default 'public' check (visibility = any (array['public', 'followers', 'close_friends'])),
  created_at timestamptz not null default now());
alter table public.posts enable row level security;
create policy "Members can view posts" on public.posts for select using (auth.uid() is not null and (not is_adult or user_id = auth.uid())
  and (visibility = 'public' or user_id = auth.uid()
  or (visibility = 'followers' and exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = posts.user_id))));
create table public.story_comments (id uuid primary key default gen_random_uuid(), story_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null, content text not null, created_at timestamptz not null default now());
alter table public.story_comments enable row level security;
create policy "read story comments" on public.story_comments for select using (true);
create policy "add own story comment" on public.story_comments for insert with check (user_id = auth.uid());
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
    cf = c.execute("insert into posts (user_id, media_type, visibility) values (%s, 'story', 'close_friends') returning id", [U['ana']]).fetchone()[0]
    open_story = c.execute("insert into posts (user_id, media_type) values (%s, 'story') returning id", [U['ana']]).fetchone()[0]
    cf_post = c.execute("insert into posts (user_id, visibility) values (%s, 'close_friends') returning id", [U['ana']]).fetchone()[0]
    c.execute("insert into story_comments (story_id, user_id, content) values (%s, %s, 'just us')", [cf, U['ana']])

def as_user(c, uid):
    c.execute('set role authenticated')
    c.execute("select set_config('request.jwt.claims', %s, false)", [f'{{"sub":"{uid}"}}'])
def attempt(q, args, uid):
    with psycopg.connect(DSN + NAME, autocommit=True) as c:
        as_user(c, uid)
        try:
            r = c.execute(q, args)
            return True, (r.fetchall() if r.description else r.rowcount)
        except psycopg.Error as e:
            return False, str(e).splitlines()[0]
def sql(q, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as c:
        r = c.execute(q, args)
        return r.fetchall() if r.description else r.rowcount
def sees(uid, pid):
    ok, r = attempt('select count(*) from posts where id = %s', [pid], uid)
    return ok and r[0][0] == 1
ADD = 'insert into close_friends (owner_id, friend_id) values (%s, %s)'

check('nobody but the owner sees a close friends story before there is a list', not sees(U['ben'], cf) and sees(U['ana'], cf))
ok, r = attempt(ADD, [U['ana'], U['ben']], U['ana'])
check('a person adds someone to their own list', ok, r)
ok, r = attempt(ADD, [U['cat'], U['ben']], U['ana'])
check("nobody adds to someone else's list", not ok, r)
ok, r = attempt(ADD, [U['ana'], U['ana']], U['ana'])
check('you cannot be your own close friend', not ok, r)
ok, r = attempt(ADD, [U['ana'], U['ben']], U['ana'])
check('adding twice is refused by the key', not ok and 'duplicate' in r, r)
check('a close friend sees the close friends story', sees(U['ben'], cf))
check('everyone else still does not', not sees(U['cat'], cf))
check('stories for everyone are unchanged', sees(U['cat'], open_story) and sees(U['ben'], open_story))
check('only stories: a close-friends post stays with its owner', not sees(U['ben'], cf_post))
ok, r = attempt('select friend_id from close_friends', [], U['ana'])
check('the owner reads their own list', ok and len(r) == 1, r)
ok, r = attempt('select owner_id from close_friends', [], U['ben'])
check("you can't see whose list you are on", ok and r == [], r)
ok, r = attempt('select public.is_close_friend_of(%s)', [U['ana']], U['ben'])
check('is_close_friend_of answers only about yourself', ok and r == [(True,)], r)
ok, r = attempt('select count(*) from story_comments where story_id = %s', [cf], U['ben'])
check('a close friend reads its comments', ok and r[0][0] == 1, r)
ok, r = attempt('select count(*) from story_comments where story_id = %s', [cf], U['cat'])
check("others can't read comments on it", ok and r[0][0] == 0, r)
ok, r = attempt("insert into story_comments (story_id, user_id, content) values (%s, %s, 'hi')", [cf, U['cat']], U['cat'])
check("others can't comment on it", not ok, r)
ok, r = attempt("insert into story_comments (story_id, user_id, content) values (%s, %s, 'hi')", [open_story, U['cat']], U['cat'])
check('commenting on stories for everyone still works', ok, r)
ok, n = attempt('delete from close_friends where friend_id = %s', [U['ben']], U['ben'])
check("a friend can't take themselves off someone's list", ok and n == 0, n)
ok, n = attempt('delete from close_friends where friend_id = %s', [U['ben']], U['ana'])
check('the owner removes someone', ok and n == 1, n)
check('removed: the story is hidden again at once', not sees(U['ben'], cf))
sql("update posts set is_adult = true where id = %s", [cf]); sql(ADD, [U['ana'], U['ben']])
check('adult stories are not opened up by the list', not sees(U['ben'], cf))
for _ in range(500):
    o = str(uuid.uuid4())
    sql('insert into auth.users values (%s, false)', [o])
    sql(ADD, [U['dan'], o])
ok, r = attempt(ADD, [U['dan'], U['cat']], U['dan'])
check('500 people a list at most', not ok and '500' in r, r)
sql('delete from auth.users where id = %s', [U['ben']])
check('deleting an account takes it off every list', sql('select count(*) from close_friends where friend_id = %s', [U['ben']])[0][0] == 0)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('set role anon')
    try: c.execute('select * from close_friends'); check('anon cannot read lists', False)
    except psycopg.Error: check('anon cannot read lists', True)
    check('anon reads no story comments', c.execute('select count(*) from story_comments').fetchone()[0] == 0)

print(f'close friends: {passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
