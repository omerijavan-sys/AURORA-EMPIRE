# Saved posts and comment replies (20261210150000_saved_posts_and_comment_replies.sql), on a local Postgres 16
# with Supabase's roles stubbed. Run: python3 backend/test/test_saves_replies_db.py
import pathlib, uuid
import psycopg

HERE = pathlib.Path(__file__).resolve().parent
NEW = HERE.parent / 'migrations' / '20261210150000_saved_posts_and_comment_replies.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'saves_replies_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else:
        failed += 1; print('FAIL', label, extra)

# The parts of PrimeGram X's schema this migration builds on, as they are live.
PRIMEGRAM = """
create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid not null, caption text,
  visibility text not null default 'public', created_at timestamptz not null default now());
alter table public.posts enable row level security;
create policy "Members can view posts" on public.posts for select to authenticated
  using (auth.uid() is not null and (visibility = 'public' or user_id = auth.uid()));
create table public.post_comments (id uuid primary key default gen_random_uuid(), post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null, content text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.post_comments enable row level security;
create policy "Members can view comments" on public.post_comments for select to authenticated using (auth.uid() is not null);
create policy "Users can comment as themselves" on public.post_comments for insert to authenticated with check (auth.uid() = user_id);
"""

with psycopg.connect(DSN + 'postgres', autocommit=True) as c:
    c.execute(f'drop database if exists {NAME} with (force)')
    c.execute(f"create database {NAME} encoding 'UTF8' template template0 locale 'C.UTF-8'")
    for role in ('anon', 'authenticated'):
        if not c.execute('select 1 from pg_roles where rolname = %s', [role]).fetchone():
            c.execute(f'create role {role} nologin')

with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute((HERE / 'base.sql').read_text())
    c.execute(PRIMEGRAM)
    c.execute(NEW.read_text())
    c.execute(NEW.read_text())  # twice is fine
    ana, ben = str(uuid.uuid4()), str(uuid.uuid4())
    for u in (ana, ben): c.execute('insert into auth.users values (%s, false)', [u])
    pub = c.execute("insert into posts (user_id, caption) values (%s, 'public') returning id", [ben]).fetchone()[0]
    hid = c.execute("insert into posts (user_id, caption, visibility) values (%s, 'private', 'followers') returning id", [ben]).fetchone()[0]
    other = c.execute("insert into posts (user_id, caption) values (%s, 'other') returning id", [ana]).fetchone()[0]
    top = c.execute("insert into post_comments (post_id, user_id, content) values (%s, %s, 'top') returning id", [pub, ben]).fetchone()[0]
    elsewhere = c.execute("insert into post_comments (post_id, user_id, content) values (%s, %s, 'x') returning id", [other, ana]).fetchone()[0]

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

# Saves
ok, _ = attempt('insert into post_saves (user_id, post_id) values (%s, %s)', [ana, pub], ana)
check('save a post you can see', ok, _)
ok, err = attempt('insert into post_saves (user_id, post_id) values (%s, %s)', [ana, pub], ana)
check('saving twice is refused by the key (the app treats it as saved)', not ok and 'duplicate' in err, err)
ok, err = attempt('insert into post_saves (user_id, post_id) values (%s, %s)', [ana, hid], ana)
check('cannot save a post you cannot see', not ok, err)
ok, err = attempt('insert into post_saves (user_id, post_id) values (%s, %s)', [ben, other], ana)
check('cannot save for someone else', not ok, err)
ok, rows = attempt('select post_id from post_saves', [], ben)
check('saves are private', ok and rows == [], rows)
ok, rows = attempt('select post_id from post_saves', [], ana)
check('you see your own saves', ok and len(rows) == 1, rows)
ok, n = attempt('delete from post_saves where post_id = %s', [pub], ben)
check('cannot remove someone else\'s save', ok and n == 0, n)
ok, n = attempt('delete from post_saves where post_id = %s', [pub], ana)
check('remove your own save', ok and n == 1, n)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('set role anon')
    try: c.execute('select * from post_saves'); check('anon cannot read saves', False)
    except psycopg.Error: check('anon cannot read saves', True)

# Replies
ok, rows = attempt('insert into post_comments (post_id, user_id, content, parent_id) values (%s, %s, %s, %s) returning id, parent_id', [pub, ana, 'reply', top], ana)
check('reply to a comment', ok and str(rows[0][1]) == str(top), rows)
reply = rows[0][0] if ok else None
ok, rows = attempt('insert into post_comments (post_id, user_id, content, parent_id) values (%s, %s, %s, %s) returning parent_id', [pub, ana, 'reply to reply', reply], ana)
check('a reply to a reply hangs under the top comment', ok and str(rows[0][0]) == str(top), rows)
ok, err = attempt('insert into post_comments (post_id, user_id, content, parent_id) values (%s, %s, %s, %s)', [pub, ana, 'wrong post', elsewhere], ana)
check('a reply must be on the same post', not ok and 'same post' in err, err)
ok, err = attempt('insert into post_comments (post_id, user_id, content, parent_id) values (%s, %s, %s, %s)', [pub, ana, 'gone', str(uuid.uuid4())], ana)
check('a reply to a missing comment is refused', not ok, err)
ok, _ = attempt('insert into post_comments (post_id, user_id, content) values (%s, %s, %s)', [pub, ana, 'plain'], ana)
check('plain comments still work', ok, _)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('delete from post_comments where id = %s', [top])
    left = c.execute('select count(*) from post_comments where post_id = %s', [pub]).fetchone()[0]
    check('deleting a comment deletes its replies', left == 1, left)
    c.execute('delete from posts where id = %s', [other])
    check('deleting a post deletes its saves', c.execute('select count(*) from post_saves where post_id = %s', [other]).fetchone()[0] == 0)

print(f'saves and replies: {passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
