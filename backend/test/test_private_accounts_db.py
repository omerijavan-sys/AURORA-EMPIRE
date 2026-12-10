# Private accounts and follow requests (20261211090000_private_accounts.sql), on a local Postgres 16
# with Supabase's roles stubbed. Run: python3 backend/test/test_private_accounts_db.py
import pathlib, uuid
import psycopg

HERE = pathlib.Path(__file__).resolve().parent
NEW = HERE.parent / 'migrations' / '20261211090000_private_accounts.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'private_accounts_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else:
        failed += 1; print('FAIL', label, extra)

# The parts of PrimeGram X's schema this migration builds on, with the rules as they are live.
PRIMEGRAM = """
alter table public.profiles add column bio text;
create policy "Signed-in users can view profiles" on public.profiles for select to authenticated using (auth.uid() is not null);
create policy "Users can update their own profile" on public.profiles for update using (auth.uid() = user_id);
create function public.is_minor_admin(_uid uuid) returns boolean language sql stable security definer set search_path = public as $f$ select false $f$;

create table public.follows (id uuid primary key default gen_random_uuid(), follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(),
  unique (follower_id, following_id), check (follower_id <> following_id));
alter table public.follows enable row level security;
create policy "Users can follow others" on public.follows for insert with check (auth.uid() = follower_id);
create policy "Users can unfollow" on public.follows for delete using (auth.uid() = follower_id);
create policy "Signed-in users can view follows" on public.follows for select to authenticated using (auth.uid() is not null);

create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid not null, caption text, media_type text not null default 'image',
  media_url text, thumbnail_url text, likes_count int default 0, is_adult boolean default false,
  visibility text not null default 'public', created_at timestamptz not null default now());
alter table public.posts enable row level security;
create policy "Members can view posts" on public.posts for select using (auth.uid() is not null and (visibility = 'public' or user_id = auth.uid()
  or (visibility = 'followers' and exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = posts.user_id))));
create table public.reels (id uuid primary key default gen_random_uuid(), user_id uuid not null, video_url text, thumbnail_url text, caption text,
  likes_count int default 0, visibility text not null default 'public', created_at timestamptz not null default now());
alter table public.reels enable row level security;
create policy "Members can view reels" on public.reels for select to authenticated using (auth.uid() is not null and (visibility = 'public' or user_id = auth.uid()));
create table public.post_comments (id uuid primary key default gen_random_uuid(), post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null, content text not null, created_at timestamptz not null default now());
alter table public.post_comments enable row level security;
create policy "Members can view comments" on public.post_comments for select to authenticated using (auth.uid() is not null);
create table public.reel_comments (id uuid primary key default gen_random_uuid(), reel_id uuid not null references public.reels(id) on delete cascade,
  user_id uuid not null, content text not null, created_at timestamptz not null default now());
alter table public.reel_comments enable row level security;
create policy "Members view reel comments" on public.reel_comments for select to authenticated using (auth.uid() is not null);

create table public.user_blocks (blocker_id uuid, blocked_id uuid, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null, actor_id uuid, type text not null,
  post_id uuid references public.posts(id) on delete cascade, ref_id uuid, body text, read boolean default false, created_at timestamptz default now(),
  unique (user_id, type, ref_id),
  constraint notifications_type_check check (type = any (array['follow', 'like', 'comment', 'mention', 'message', 'reel_like'])));
create function public._notify(p_user uuid, p_actor uuid, p_type text, p_post uuid, p_ref uuid, p_body text) returns void language plpgsql security definer set search_path = public as $f$
begin
  if p_user is null or p_user = p_actor then return; end if;
  insert into notifications (user_id, actor_id, type, post_id, ref_id, body) values (p_user, p_actor, p_type, p_post, p_ref, left(p_body, 140))
  on conflict (user_id, type, ref_id) do nothing;
end $f$;
create table public.challenges (id uuid primary key default gen_random_uuid(), hashtag text, starts_at timestamptz, ends_at timestamptz);
"""

with psycopg.connect(DSN + 'postgres', autocommit=True) as c:
    c.execute(f'drop database if exists {NAME} with (force)')
    c.execute(f"create database {NAME} encoding 'UTF8' template template0 locale 'C.UTF-8'")
    for role in ('anon', 'authenticated'):
        if not c.execute('select 1 from pg_roles where rolname = %s', [role]).fetchone():
            c.execute(f'create role {role} nologin')

U = {k: str(uuid.uuid4()) for k in ['ana', 'ben', 'cat', 'dan', 'eve', 'fay', 'boss']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute((HERE / 'base.sql').read_text())
    c.execute(PRIMEGRAM)
    c.execute(NEW.read_text())
    c.execute(NEW.read_text())  # twice is fine
    for k, u in U.items():
        c.execute('insert into auth.users values (%s, false)', [u])
        c.execute('insert into profiles (user_id, username) values (%s, %s)', [u, k])
    c.execute("insert into user_roles values (%s, 'admin')", [U['boss']])
    post = c.execute("insert into posts (user_id, caption, created_at) values (%s, 'hi #sun', now()) returning id", [U['ana']]).fetchone()[0]
    story = c.execute("insert into posts (user_id, media_type) values (%s, 'story') returning id", [U['ana']]).fetchone()[0]
    reel = c.execute("insert into reels (user_id, caption, created_at) values (%s, 'r #sun', now()) returning id", [U['ana']]).fetchone()[0]
    c.execute("insert into post_comments (post_id, user_id, content) values (%s, %s, 'nice')", [post, U['ben']])
    c.execute("insert into reel_comments (reel_id, user_id, content) values (%s, %s, 'wow')", [reel, U['ben']])
    c.execute('insert into user_blocks (blocker_id, blocked_id) values (%s, %s)', [U['ana'], U['dan']])
    chal = c.execute("insert into challenges (hashtag, starts_at, ends_at) values ('sun', now() - interval '1 day', now() + interval '1 day') returning id").fetchone()[0]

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
def sees(uid):
    """What this person can read of ana's: posts (incl. story), reels, post comments, reel comments."""
    out = []
    for q in ['select count(*) from posts where user_id = %s', 'select count(*) from reels where user_id = %s',
              'select count(*) from post_comments c join posts p on p.id = c.post_id where p.user_id = %s',
              'select count(*) from reel_comments c join reels r on r.id = c.reel_id where r.user_id = %s']:
        ok, rows = attempt(q, [U['ana']], uid)
        out.append(rows[0][0] if ok else rows)
    return out
FOLLOW = 'select public.follow_or_request(%s)'
RESPOND = 'select public.respond_follow_request(%s, %s)'
alerts = lambda who, kind: sql('select actor_id, body from notifications where user_id = %s and type = %s', [U[who], kind])

# Public account: works exactly as before
check('a public account is seen by everyone', sees(U['cat']) == [2, 1, 1, 1], sees(U['cat']))
ok, r = attempt(FOLLOW, [U['ana']], U['ben'])
check('following a public account follows at once', ok and r == [('following',)], r)
ok, r = attempt('insert into follows (follower_id, following_id) values (%s, %s)', [U['eve'], U['fay']], U['eve'])
check('plain follows still work for public accounts (PrimeGram X)', ok, r)
ok, r = attempt('insert into follow_requests (requester_id, target_id) values (%s, %s)', [U['cat'], U['ben']], U['cat'])
check('no requests to public accounts', not ok, r)

# Going private
ok, n = attempt('update profiles set is_private = true where user_id = %s', [U['ana']], U['ana'])
check('a person makes their own account private', ok and n == 1, n)
ok, n = attempt('update profiles set is_private = true where user_id = %s', [U['ben']], U['cat'])
check("nobody else can make it private", ok and n == 0, n)
check('strangers see nothing of a private account: posts, stories, reels, comments', sees(U['cat']) == [0, 0, 0, 0], sees(U['cat']))
check('followers from before still see everything', sees(U['ben']) == [2, 1, 1, 1], sees(U['ben']))
check('the owner sees their own', sees(U['ana']) == [2, 1, 1, 1], sees(U['ana']))
check('staff still see it', sees(U['boss']) == [2, 1, 1, 1], sees(U['boss']))
ok, r = attempt('select count(*) from challenge_leaderboard(%s, 20)', [chal], U['cat'])
check('the challenge leaderboard leaves private accounts out', ok and r[0][0] == 0, r)

# Asking to follow
ok, r = attempt('insert into follows (follower_id, following_id) values (%s, %s)', [U['cat'], U['ana']], U['cat'])
check('cannot follow a private account directly', not ok, r)
ok, r = attempt(FOLLOW, [U['ana']], U['cat'])
check('follow_or_request sends a request', ok and r == [('requested',)], r)
ok, r = attempt(FOLLOW, [U['ana']], U['cat'])
check('asking twice keeps one request', ok and r == [('requested',)] and sql('select count(*) from follow_requests')[0][0] == 1, r)
a = alerts('ana', 'follow_request')
check('the private account gets a "requested to follow you" alert', len(a) == 1 and str(a[0][0]) == U['cat'] and a[0][1] == 'requested to follow you', a)
ok, r = attempt(FOLLOW, [U['ana']], U['dan'])
check('someone they blocked cannot ask', not ok, r)
ok, r = attempt(FOLLOW, [U['ana']], U['ben'])
check('a follower asking again is already following', ok and r == [('following',)], r)
ok, r = attempt('insert into follow_requests (requester_id, target_id) values (%s, %s)', [U['eve'], U['ana']], U['cat'])
check("cannot ask on someone else's behalf", not ok, r)
ok, r = attempt('select requester_id from follow_requests', [], U['ana'])
check('the private account sees the request', ok and len(r) == 1, r)
ok, r = attempt('select requester_id from follow_requests', [], U['cat'])
check('the requester sees their own request', ok and len(r) == 1, r)
ok, r = attempt('select requester_id from follow_requests', [], U['ben'])
check('nobody else sees it', ok and r == [], r)
check('a request alone shows nothing', sees(U['cat']) == [0, 0, 0, 0], sees(U['cat']))

# Confirm
ok, r = attempt(RESPOND, [U['cat'], True], U['ben'])
check("only the private account answers its requests", not ok and 'no longer there' in r, r)
ok, r = attempt(RESPOND, [U['cat'], True], U['ana'])
check('confirming works', ok, r)
check('confirming makes them a follower and clears the request',
      sql('select count(*) from follows where follower_id = %s and following_id = %s', [U['cat'], U['ana']])[0][0] == 1
      and sql('select count(*) from follow_requests')[0][0] == 0)
check('the request alert goes away', alerts('ana', 'follow_request') == [])
a = alerts('cat', 'follow_accept')
check('the requester hears "accepted your follow request"', len(a) == 1 and str(a[0][0]) == U['ana'] and a[0][1] == 'accepted your follow request', a)
check('a confirmed follower sees everything', sees(U['cat']) == [2, 1, 1, 1], sees(U['cat']))
ok, r = attempt(RESPOND, [U['cat'], True], U['ana'])
check('answering twice says it is gone', not ok and 'no longer there' in r, r)

# Delete (decline) and cancel
attempt(FOLLOW, [U['ana']], U['eve'])
ok, r = attempt(RESPOND, [U['eve'], False], U['ana'])
check('deleting a request does not follow', ok and sql('select count(*) from follows where follower_id = %s and following_id = %s', [U['eve'], U['ana']])[0][0] == 0
      and sql('select count(*) from follow_requests')[0][0] == 0 and alerts('eve', 'follow_accept') == [], r)
attempt(FOLLOW, [U['ana']], U['eve'])
ok, n = attempt('delete from follow_requests where requester_id = %s and target_id = %s', [U['eve'], U['ana']], U['eve'])
check('the requester cancels their request', ok and n == 1 and alerts('ana', 'follow_request') == [], n)
attempt(FOLLOW, [U['ana']], U['eve'])
ok, n = attempt('delete from follow_requests where requester_id = %s', [U['eve']], U['ben'])
check("a stranger can't remove a request", ok and n == 0, n)

# Going public again
attempt(FOLLOW, [U['ana']], U['fay'])
ok, _ = attempt('update profiles set is_private = false where user_id = %s', [U['ana']], U['ana'])
check('going public turns waiting requests into follows',
      ok and sql('select count(*) from follows where following_id = %s and follower_id in (%s, %s)', [U['ana'], U['eve'], U['fay']])[0][0] == 2
      and sql('select count(*) from follow_requests')[0][0] == 0)
check('a public account is seen again', sees(U['dan']) == [2, 1, 1, 1], sees(U['dan']))

# Limits
sql('update profiles set is_private = true where user_id = %s', [U['ana']])
many = [str(uuid.uuid4()) for _ in range(100)]
for m in many:
    sql('insert into auth.users values (%s, false)', [m])
    sql('insert into profiles (user_id, username, is_private) values (%s, %s, true)', [m, m[:8]])
for m in many: sql('insert into follow_requests (requester_id, target_id) values (%s, %s)', [U['dan'], m])
sql('update profiles set is_private = true where user_id = %s', [U['boss']])
ok, r = attempt(FOLLOW, [U['boss']], U['dan'])
check('100 requests a day at most', not ok and 'Too many' in r, r)
sql('delete from auth.users where id = %s', [U['dan']])
check('deleting an account deletes its requests', sql('select count(*) from follow_requests where requester_id = %s', [U['dan']])[0][0] == 0)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('set role anon')
    try: c.execute('select * from follow_requests'); check('anon cannot read requests', False)
    except psycopg.Error: check('anon cannot read requests', True)
    try: c.execute(FOLLOW, [U['ana']]); check('anon cannot follow', False)
    except psycopg.Error: check('anon cannot follow', True)
ok, r = attempt("select public._private_off()", [], U['ana'])
check('internal trigger functions cannot be called', not ok, r)

print(f'private accounts: {passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
