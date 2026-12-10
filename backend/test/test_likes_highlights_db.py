# Comment likes and story highlights (20261210180000_comment_likes_and_story_highlights.sql), on a local Postgres 16
# with Supabase's roles stubbed. Run: python3 backend/test/test_likes_highlights_db.py
import pathlib, uuid
import psycopg

HERE = pathlib.Path(__file__).resolve().parent
BEFORE = HERE.parent / 'migrations' / '20261210150000_saved_posts_and_comment_replies.sql'
NEW = HERE.parent / 'migrations' / '20261210180000_comment_likes_and_story_highlights.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'likes_highlights_test'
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
    c.execute(BEFORE.read_text())
    c.execute(NEW.read_text())
    c.execute(NEW.read_text())  # twice is fine
    ana, ben = str(uuid.uuid4()), str(uuid.uuid4())
    for u in (ana, ben): c.execute('insert into auth.users values (%s, false)', [u])
    post = c.execute("insert into posts (user_id, caption) values (%s, 'p') returning id", [ben]).fetchone()[0]
    com = c.execute("insert into post_comments (post_id, user_id, content) values (%s, %s, 'hi') returning id", [post, ben]).fetchone()[0]
    s_ana = c.execute("insert into posts (user_id, media_type) values (%s, 'story') returning id", [ana]).fetchone()[0]
    s_ben = c.execute("insert into posts (user_id, media_type) values (%s, 'story') returning id", [ben]).fetchone()[0]
    p_ana = c.execute("insert into posts (user_id) values (%s) returning id", [ana]).fetchone()[0]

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

# Comment likes
ok, _ = attempt('insert into post_comment_likes (user_id, comment_id) values (%s, %s)', [ana, com], ana)
check('like a comment', ok, _)
ok, err = attempt('insert into post_comment_likes (user_id, comment_id) values (%s, %s)', [ana, com], ana)
check('liking twice is refused by the key', not ok and 'duplicate' in err, err)
ok, err = attempt('insert into post_comment_likes (user_id, comment_id) values (%s, %s)', [ben, com], ana)
check('cannot like as someone else', not ok, err)
ok, rows = attempt('select user_id from post_comment_likes where comment_id = %s', [com], ben)
check('others see the like count', ok and len(rows) == 1, rows)
ok, n = attempt('delete from post_comment_likes where comment_id = %s', [com], ben)
check("cannot remove someone else's like", ok and n == 0, n)
ok, n = attempt('delete from post_comment_likes where comment_id = %s', [com], ana)
check('unlike', ok and n == 1, n)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('insert into post_comment_likes values (%s, %s)', [ana, com])
    c.execute('delete from post_comments where id = %s', [com])
    check('deleting a comment deletes its likes', c.execute('select count(*) from post_comment_likes').fetchone()[0] == 0)

# Highlights
ok, rows = attempt("insert into story_highlights (user_id, title) values (%s, 'Trips') returning id", [ana], ana)
check('create a highlight', ok, rows)
h = rows[0][0] if ok else None
ok, err = attempt("insert into story_highlights (user_id, title) values (%s, 'x')", [ben], ana)
check('cannot create a highlight for someone else', not ok, err)
ok, err = attempt("insert into story_highlights (user_id, title) values (%s, '   ')", [ana], ana)
check('a highlight needs a title', not ok, err)
ok, err = attempt("insert into story_highlights (user_id, title, cover_url) values (%s, 'x', 'javascript:alert(1)')", [ana], ana)
check('cover must be an https address', not ok, err)
ok, _ = attempt('insert into story_highlight_items (highlight_id, post_id) values (%s, %s)', [h, s_ana], ana)
check('add your story to your highlight', ok, _)
ok, err = attempt('insert into story_highlight_items (highlight_id, post_id) values (%s, %s)', [h, s_ben], ana)
check("cannot add someone else's story", not ok, err)
ok, err = attempt('insert into story_highlight_items (highlight_id, post_id) values (%s, %s)', [h, p_ana], ana)
check('only stories go into highlights', not ok, err)
ok, err = attempt('insert into story_highlight_items (highlight_id, post_id) values (%s, %s)', [h, s_ben], ben)
check("cannot add to someone else's highlight", not ok, err)
ok, rows = attempt('select title from story_highlights where user_id = %s', [ana], ben)
check('others see your highlights', ok and rows == [('Trips',)], rows)
ok, n = attempt("update story_highlights set title = 'Mine' where id = %s", [h], ben)
check("cannot rename someone else's highlight", ok and n == 0, n)
ok, n = attempt("update story_highlights set title = 'Holidays' where id = %s", [h], ana)
check('rename your highlight', ok and n == 1, n)
ok, n = attempt('delete from story_highlight_items where highlight_id = %s', [h], ben)
check("cannot remove stories from someone else's highlight", ok and n == 0, n)
ok, n = attempt('delete from story_highlight_items where highlight_id = %s and post_id = %s', [h, s_ana], ana)
check('remove a story from your highlight', ok and n == 1, n)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for _ in range(49): c.execute("insert into story_highlights (user_id, title) values (%s, 'h')", [ana])
ok, err = attempt("insert into story_highlights (user_id, title) values (%s, 'one too many')", [ana], ana)
check('50 highlights at most', not ok and '50' in err, err)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('insert into story_highlight_items values (%s, %s)', [h, s_ana])
    c.execute('delete from posts where id = %s', [s_ana])
    check('deleting a story takes it out of highlights', c.execute('select count(*) from story_highlight_items').fetchone()[0] == 0)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('set role anon')
    try: c.execute('select * from story_highlights'); check('anon cannot read highlights', False)
    except psycopg.Error: check('anon cannot read highlights', True)

print(f'likes and highlights: {passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
