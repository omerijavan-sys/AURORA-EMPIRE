import base64, hashlib, json, pathlib, secrets, uuid
import psycopg

import os
HERE = pathlib.Path(__file__).resolve().parent
# the two earlier Primegram migrations this one builds on
M = pathlib.Path(os.environ.get('PRIMEGRAM_MIGRATIONS', '/home/claude/omerijavan-sys/liquid-dream-social/supabase/migrations'))
NEW = HERE.parent / 'migrations' / '20261202090000_store_uploads_and_aurora_ai.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'uploads_ai_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else:
        failed += 1; print('FAIL', label, extra)

STORAGE = """
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, metadata jsonb);
alter table storage.objects enable row level security;
"""
with psycopg.connect(DSN + 'postgres', autocommit=True) as c:
    c.execute(f'drop database if exists {NAME} with (force)')
    c.execute(f"create database {NAME} encoding 'UTF8' template template0 locale 'C.UTF-8'")
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute((HERE / 'base.sql').read_text())
    c.execute(STORAGE)
    c.execute((M / '20261130150000_prime_store_signin_and_studio_music.sql').read_text())
    c.execute((M / '20261130200000_studio_signin_and_aurora_edit.sql').read_text())
    c.execute(NEW.read_text())
    c.execute(NEW.read_text())  # twice is fine

USERS = {k: str(uuid.uuid4()) for k in ['ana', 'ben', 'cat', 'boss', 'guest', 'bad']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in USERS.items():
        c.execute('insert into auth.users values (%s, %s)', [v, k == 'guest'])
        c.execute('insert into profiles values (%s, %s, %s, %s, %s)', [v, k.title(), k, 'https://example.com/a.png', False])
    c.execute("insert into user_roles values (%s,'admin')", [USERS['boss']])

def call(sql, args=(), who=None):
    try:
        with psycopg.connect(DSN + NAME) as c:
            if who:
                c.execute("select set_config('request.jwt.claims', %s, true)", [json.dumps({'sub': USERS[who], 'is_anonymous': who == 'guest'})])
                c.execute('set local role authenticated')
            else:
                c.execute('set local role anon')
            cur = c.execute(sql, args)
            if cur.description is None: return None, None
            got = cur.fetchall()
            return (got[0][0] if got else None), None
    except psycopg.Error as e:
        return None, e.diag.message_primary
def rows(sql, args=(), who=None):
    with psycopg.connect(DSN + NAME) as c:
        if who:
            c.execute("select set_config('request.jwt.claims', %s, true)", [json.dumps({'sub': USERS[who]})])
            c.execute('set local role authenticated')
        return c.execute(sql, args).fetchall()
def admin(sql, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as c:
        cur = c.execute(sql, args)
        return cur.fetchall() if cur.description else None
def pair():
    v = secrets.token_urlsafe(48)
    return v, base64.urlsafe_b64encode(hashlib.sha256(v.encode()).digest()).decode().rstrip('=')
def sign_in(who, app):
    v, ch = pair()
    code, err = call('select connect_approve(%s, %s)', [app, ch], who); assert code, err
    got, err = call('select connect_exchange(%s, %s, %s)', [app, code, v]); assert got, err
    return got

# ---------- who can sign in to what ----------
v, ch = pair()
check('aurora-ai can be approved', call('select connect_approve(%s,%s)', ['aurora-ai', ch], 'ana')[0] is not None)
check('prime-store still approved', call('select connect_approve(%s,%s)', ['prime-store', ch], 'ana')[0] is not None)
check('studio still approved', call('select connect_approve(%s,%s)', ['aurora-studio', ch], 'ana')[0] is not None)
check('other still refused', 'Unknown app' in (call('select connect_approve(%s,%s)', ['x', ch], 'ana')[1] or ''))
check('guest refused', call('select connect_approve(%s,%s)', ['aurora-ai', ch], 'guest')[0] is None)
check('anon refused', 'permission denied' in (call('select connect_approve(%s,%s)', ['aurora-ai', ch])[1] or ''))
ai_ana = sign_in('ana', 'aurora-ai'); store_ana = sign_in('ana', 'prime-store')
check('aurora ai card has profile only', set(ai_ana) == {'profile', 'token', 'expires_at'}, set(ai_ana))
ta, ts = ai_ana['token'], store_ana['token']

# ---------- uploads ----------
DETAILS = ['Cool Notes', 'Take quick notes and keep them on your phone.', 'Cool Notes keeps short notes on your phone, works without internet, and has a dark theme.',
           'Productivity', '1.0', 'com.ana.notes', 'https://ana.example.com/privacy', 'None. Notes stay on the phone.', 5_000_000, True]
def start(token, *over):
    a = list(DETAILS)
    for i, x in over: a[i] = x
    return call('select store_submission_start(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)', [token] + a, None)
check('not registered', 'approved developers' in (start(ts)[1] or ''))
call('select store_developer_save(%s,%s,%s,null,%s,true)', [ts, 'Ana Apps', 'ana@example.com', 'We build small friendly apps in Nairobi.'])
check('pending developer refused', 'approved developers' in (start(ts)[1] or ''))
d = rows('select updated_at from store_developers where user_id = %s', [USERS['ana']])[0][0]
call('select store_developer_review(%s,%s,null,%s)', [USERS['ana'], 'approved', d], 'boss')
check('studio key cannot start', 'Sign in' in (start(ta)[1] or ''))
check('junk key', 'Sign in' in (start('junk')[1] or '') and 'Sign in' in (start(None)[1] or ''))
check('must agree', 'Tick the box' in (start(ts, (9, False))[1] or ''))
for label, over, word in [
    ('short name', (0, 'A'), 'App name'), ('short summary', (1, 'short'), 'short description'), ('short about', (2, 'too short'), 'what the app does'),
    ('category', (3, 'Hacks'), 'category'), ('version', (4, 'one'), 'version'), ('package', (5, 'Bad Name'), 'package'),
    ('privacy http', (6, 'http://x.com/p'), 'https'), ('privacy javascript', (6, 'javascript:alert(1)'), 'https'), ('data note', (7, 'no'), 'data'),
    ('tiny file', (8, 100), '10 KB'), ('huge file', (8, 60_000_000), '50 MB'), ('no size', (8, None), '50 MB')]:
    check(label, word.lower() in (start(ts, over)[1] or '').lower(), start(ts, over))
check('nothing saved by refusals', admin('select count(*) from store_submissions')[0][0] == 0)
got, err = start(ts)
check('start ok', got and got.get('id') and not err, err)
sid = got['id']
path = call('select store_submission_path(%s,%s)', [ts, sid])[0]
check('path is the owner\'s folder', path == f"{USERS['ana']}/{sid}.apk", path)
check('someone else gets no path', call('select store_submission_path(%s,%s)', [sign_in('ben', 'prime-store')['token'], sid])[0] is None)
check('studio key gets no path', call('select store_submission_path(%s,%s)', [ta, sid])[0] is None)
sha = hashlib.sha256(b'x').hexdigest()
check('finish before file arrives', 'did not arrive' in (call('select store_submission_finish(%s,%s,%s)', [ts, sid, sha])[1] or ''))
admin("insert into storage.objects (bucket_id, name, metadata) values ('store-submissions', %s, %s)", [path, json.dumps({'size': 4_800_000})])
check('finish needs a sha', 'did not finish' in (call('select store_submission_finish(%s,%s,%s)', [ts, sid, 'abc'])[1] or ''))
fin, err = call('select store_submission_finish(%s,%s,%s)', [ts, sid, sha])
check('finish ok', fin and fin['status'] == 'pending' and fin['bytes'] == 4_800_000, (fin, err))
check('finish twice refused', 'not found' in (call('select store_submission_finish(%s,%s,%s)', [ts, sid, sha])[1] or ''))
check('card hides path and sha', set(fin) == {'id', 'name', 'summary', 'category', 'version', 'status', 'note', 'bytes', 'created_at', 'updated_at'}, set(fin))
check('path stops working once sent', call('select store_submission_path(%s,%s)', [ts, sid])[0] is None)
mine = call('select store_submissions_mine(%s)', [ts])[0]
check('mine lists it', len(mine) == 1 and mine[0]['name'] == 'Cool Notes')
check('mine needs the right key', 'Sign in' in (call('select store_submissions_mine(%s)', [ta])[1] or ''))
check('ben sees nothing', call('select store_submissions_mine(%s)', [sign_in('ben', 'prime-store')['token']])[0] == [])
# a stranger can't send someone's draft to review, and can't finish with another person's file
got2, _ = start(ts); sid2 = got2['id']
ben = sign_in('ben', 'prime-store')['token']
check('ben cannot finish ana draft', 'not found' in (call('select store_submission_finish(%s,%s,%s)', [ben, sid2, sha])[1] or ''))
# limits: 3 open at a time
got3, _ = start(ts)
check('third open ok', got3 is not None)
check('fourth refused', 'already have 3' in (start(ts)[1] or ''))
check('withdraw returns path', call('select store_submission_withdraw(%s,%s)', [ts, sid2])[0] == f"{USERS['ana']}/{sid2}.apk")
check('withdraw twice refused', 'no longer' in (call('select store_submission_withdraw(%s,%s)', [ts, sid2])[1] or ''))
check('ben cannot withdraw ana app', 'no longer' in (call('select store_submission_withdraw(%s,%s)', [ben, sid])[1] or ''))
check('fourth ok after withdraw', start(ts)[0] is not None)
admin("update store_submissions set created_at = now() - interval '2 days' where status = 'draft'")
got5, err = start(ts)
check('old drafts are cleared', got5 is not None and admin("select count(*) from store_submissions where status='draft'")[0][0] == 1, err)
# 8 a day
admin("delete from store_submissions where status = 'draft'")
admin("insert into store_submissions (user_id, app_name, summary, about, category, version, privacy_url, data_note, file_path, status) select %s, 'x'||g, 'summary text here', %s, 'Other', '1', 'https://a.example.com', 'None at all', 'p'||g, 'withdrawn' from generate_series(1,8) g", [USERS['ana'], 'a' * 50])
check('eight a day', 'enough for today' in (start(ts)[1] or ''))
# admin
check('admin list needs admin', 'Admins only' in (call('select count(*) from store_submissions_admin()', (), 'ana')[1] or ''))
check('anon cannot call admin list', 'permission denied' in (call('select count(*) from store_submissions_admin()')[1] or ''))
lst = rows('select id, app_name, status, developer_name, claimed_sha256 from store_submissions_admin()', (), 'boss')
check('admin sees pending only with details', len(lst) == 1 and lst[0][3] == 'Ana Apps' and lst[0][4] == sha, lst)
check('admin path', call('select store_submission_admin_path(%s)', [sid], 'boss')[0] == path)
check('non admin path', 'Admins only' in (call('select store_submission_admin_path(%s)', [sid], 'ana')[1] or ''))
seen = rows('select updated_at from store_submissions where id = %s', [sid])[0][0]
check('review stale', 'changed' in (call('select store_submission_review(%s,%s,null,%s)', [sid, 'approved', '2020-01-01'], 'boss')[1] or ''))
check('review non admin', 'Admins only' in (call('select store_submission_review(%s,%s,null,%s)', [sid, 'approved', seen], 'ana')[1] or ''))
check('review bad status', 'Choose' in (call('select store_submission_review(%s,%s,null,%s)', [sid, 'pending', seen], 'boss')[1] or ''))
check('review ok', call('select store_submission_review(%s,%s,%s,%s)', [sid, 'rejected', 'Add a privacy policy page.', seen], 'boss')[1] is None)
m = call('select store_submissions_mine(%s)', [ts])[0][0]
check('developer sees status and note', m['status'] == 'rejected' and m['note'] == 'Add a privacy policy page.', m)
check('audit row', admin("select count(*) from security_audit_log where event = 'store_submission_rejected'")[0][0] == 1)
for who in (None, 'ana', 'boss'):
    for sql in ('select * from store_submissions', 'delete from store_submissions'):
        check(f'{who} cannot: {sql}', 'permission denied' in (call(sql, (), who)[1] or ''))
check('bucket is private', admin("select public from storage.buckets where id = 'store-submissions'")[0][0] is False)
check('bucket limit', admin("select file_size_limit from storage.buckets where id = 'store-submissions'")[0][0] == 52428800)
# the developer can't read others' files, deleting the account removes the rows
admin('delete from auth.users where id = %s', [USERS['ana']])
check('rows go with the account', admin('select count(*) from store_submissions')[0][0] == 0)
USERS['ana'] = str(uuid.uuid4())
admin('insert into auth.users values (%s, false)', [USERS['ana']]); admin('insert into profiles values (%s, %s, %s, %s, %s)', [USERS['ana'], 'Ana', 'ana', 'https://example.com/a.png', False])

# ---------- Aurora AI ----------
ai_ana = sign_in('ana', 'aurora-ai'); ta = ai_ana['token']
ai_ben = sign_in('ben', 'aurora-ai'); tb = ai_ben['token']
store_ana = sign_in('ana', 'prime-store'); ts = store_ana['token']
studio_ana = sign_in('ana', 'aurora-studio')['token']
check('store key cannot spend ai turns', call('select ai_turn(%s)', [ts])[0] is None)
check('studio key cannot spend ai turns', call('select ai_turn(%s)', [studio_ana])[0] is None)
check('ai key cannot spend studio turns', call('select studio_ai_turn(%s)', [ta])[0] is None)
check('junk', call('select ai_turn(%s)', ['junk'])[0] is None and call('select ai_turn(null)')[0] is None and call('select ai_turn(%s)', ['x' * 200])[0] is None)
got = [call('select ai_turn(%s)', [ta])[0] for _ in range(11)]
check('ten a minute', got == ['ok'] * 10 + ['fast'], got)
admin("update ai_turns set at = at - interval '2 minutes'")
check('again after a minute', call('select ai_turn(%s)', [ta])[0] == 'ok')
admin('delete from ai_turns')
admin("insert into ai_turns select %s, now() - interval '2 hours' from generate_series(1, 200)", [USERS['ana']])
check('200 a day', call('select ai_turn(%s)', [ta])[0] == 'day')
check('ben unaffected', call('select ai_turn(%s)', [tb])[0] == 'ok')
admin("update ai_turns set at = at - interval '23 hours' where user_id = %s", [USERS['ana']])
check('old turns thrown away', call('select ai_turn(%s)', [ta])[0] == 'ok')
check('me', call('select ai_me(%s)', [ta])[0]['profile']['username'] == 'ana' and 'developer' not in call('select ai_me(%s)', [ta])[0])
check('me wrong key', call('select ai_me(%s)', [ts])[0] is None)

c1, c2 = str(uuid.uuid4()), str(uuid.uuid4())
check('append starts a chat', call('select ai_chat_append(%s,%s,%s,%s,false)', [ta, c1, '   Habari!   what is   the weather in Kisii today?  ', 'Mawingu kidogo.'])[0] == 'Habari! what is the weather in Kisii today?')
check('append continues', call('select ai_chat_append(%s,%s,%s,%s,true)', [ta, c1, 'And tomorrow?', 'Mvua kidogo.'])[0] == 'Habari! what is the weather in Kisii today?')
check('long title cut', len(call('select ai_chat_append(%s,%s,%s,%s,false)', [ta, c2, 'q' * 500, 'a'])[0]) == 60)
check('ben cannot write into ana chat', call('select ai_chat_append(%s,%s,%s,%s,false)', [tb, c1, 'hi', 'hello'])[0] is None)
check('empty refused', call('select ai_chat_append(%s,%s,%s,%s,false)', [ta, str(uuid.uuid4()), '  ', 'x'])[0] is None and call('select ai_chat_append(%s,%s,%s,%s,false)', [ta, str(uuid.uuid4()), 'x', ''])[0] is None)
check('store key cannot write', call('select ai_chat_append(%s,%s,%s,%s,false)', [ts, str(uuid.uuid4()), 'x', 'y'])[0] is None)
lst = call('select ai_chats_list(%s)', [ta])[0]
check('list newest first', [x['id'] for x in lst] == [c2, c1], lst)
load = call('select ai_chat_load(%s,%s)', [ta, c1])[0]
check('load in order', [m['role'] for m in load] == ['user', 'assistant', 'user', 'assistant'] and load[2]['photo'] is True and load[0]['photo'] is False, load)
check('ben list empty', call('select ai_chats_list(%s)', [tb])[0] == [])
check('ben cannot load ana chat', call('select ai_chat_load(%s,%s)', [tb, c1])[0] == [])
check('list wrong key', call('select ai_chats_list(%s)', [ts])[0] is None)
check('ben cannot delete', call('select ai_chat_delete(%s,%s)', [tb, c1])[0] is False)
check('delete', call('select ai_chat_delete(%s,%s)', [ta, c2])[0] is True and len(call('select ai_chats_list(%s)', [ta])[0]) == 1)
# caps
for i in range(105):
    call('select ai_chat_append(%s,%s,%s,%s,false)', [tb, str(uuid.uuid4()), f'q{i}', 'a'])
check('100 chats kept', admin('select count(*) from ai_chats where user_id = %s', [USERS['ben']])[0][0] == 100)
cc = str(uuid.uuid4())
for i in range(205):
    call('select ai_chat_append(%s,%s,%s,%s,false)', [tb, cc, f'q{i}', 'a'])
check('400 messages a chat', admin('select count(*) from ai_messages where chat_id = %s', [cc])[0][0] == 400)
check('newest kept', admin("select content from ai_messages where chat_id = %s order by id desc limit 2", [cc])[1][0] == 'q204')
check('clear', call('select ai_history_clear(%s)', [tb])[0] is True and admin('select count(*) from ai_chats where user_id = %s', [USERS['ben']])[0][0] == 0 and admin('select count(*) from ai_messages')[0][0] == 4)
for who in (None, 'ana', 'boss'):
    for sql in ('select * from ai_chats', 'select * from ai_messages', 'select * from ai_turns', 'delete from ai_chats'):
        check(f'{who} cannot: {sql}', 'permission denied' in (call(sql, (), who)[1] or ''))
check('sign out removes only the ai key', call('select ai_sign_out(%s)', [ta]) == (None, None) and call('select ai_me(%s)', [ta])[0] is None and call('select connect_me(%s)', [ts])[0] is not None)
admin("insert into user_bans values (%s, null)", [USERS['ben']])
check('banned cannot ask', call('select ai_turn(%s)', [tb])[0] is None and call('select ai_chats_list(%s)', [tb])[0] is None)
check('account deletion removes chats', admin('delete from auth.users where id = %s', [USERS['ana']]) is None and admin('select count(*) from ai_chats where user_id = %s', [USERS['ana']])[0][0] == 0)
print(f'{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
