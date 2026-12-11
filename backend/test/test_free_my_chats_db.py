# Aurora AI 3.1 database: free tier limits and saved chats for signed-in Primegram X accounts.
# Runs on a local Postgres 16 with Supabase's roles stubbed, after the migrations it builds on.
import os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = pathlib.Path(os.environ.get('PRIMEGRAM_MIGRATIONS', '/home/claude/omerijavan-sys/liquid-dream-social/supabase/migrations'))
AI = HERE.parent / 'migrations' / '20261202090000_store_uploads_and_aurora_ai.sql'
NEW = HERE.parent / 'migrations' / '20261211180000_aurora_ai_free_and_my_chats.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'free_my_chats_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else: failed += 1; print('FAIL', label, extra)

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
    c.execute((HERE / 'base.sql').read_text()); c.execute(STORAGE)
    c.execute((M / '20261130150000_prime_store_signin_and_studio_music.sql').read_text())
    c.execute((M / '20261130200000_studio_signin_and_aurora_edit.sql').read_text())
    c.execute(AI.read_text())
    c.execute(NEW.read_text()); c.execute(NEW.read_text())  # twice is fine

U = {k: str(uuid.uuid4()) for k in ['ana', 'ben', 'banned', 'guest']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in U.items():
        c.execute('insert into auth.users values (%s, %s)', [v, k == 'guest'])
    c.execute("insert into user_bans values (%s, now() + interval '1 day')", [U['banned']])

def conn(role, uid=None, anon=False):
    c = psycopg.connect(DSN + NAME, autocommit=True)
    c.execute(f'set role {role}')
    if uid: c.execute("select set_config('request.jwt.claims', %s, false)", [f'{{"sub":"{uid}","is_anonymous":{str(anon).lower()}}}'])
    return c
def su(sql):
    with psycopg.connect(DSN + NAME, autocommit=True) as x: x.execute(sql)
def call(c, sql, args=()):
    try: return c.execute(sql, args).fetchone()[0]
    except psycopg.Error as e: return f'ERR {type(e).__name__}'

# ---- free tier: only the service role may take a turn
dev, net = 'a' * 32, 'b' * 32
with conn('anon') as c: check('anon cannot take a free turn', str(call(c, 'select public.ai_free_turn(%s,%s)', [dev, net])).startswith('ERR'))
with conn('authenticated', U['ana']) as c: check('members cannot take a free turn', str(call(c, 'select public.ai_free_turn(%s,%s)', [dev, net])).startswith('ERR'))
with conn('anon') as c: check('anon cannot read free turns', str(call(c, 'select count(*) from public.ai_free_turns')).startswith('ERR'))
with conn('service_role') as c:
    got = [call(c, 'select public.ai_free_turn(%s,%s)', [dev, net]) for _ in range(5)]
    check('first four are ok, counting down', got[:4] == ['ok:9', 'ok:8', 'ok:7', 'ok:6'], got)
    check('fifth in a minute is too fast', got[4] == 'fast', got)
    su("update public.ai_free_turns set at = at - interval '2 minutes'")
    got = [call(c, 'select public.ai_free_turn(%s,%s)', [dev, net]) for _ in range(4)]
    su("update public.ai_free_turns set at = at - interval '2 minutes'")
    got += [call(c, 'select public.ai_free_turn(%s,%s)', [dev, net]) for _ in range(3)]
    check('ten a day per device', got == ['ok:5', 'ok:4', 'ok:3', 'ok:2', 'ok:1', 'ok:0', 'day'], got)
    check('another device on the same network still works', call(c, 'select public.ai_free_turn(%s,%s)', ['c' * 32, net]) == 'ok:9')
    for i in range(30):
        su("update public.ai_free_turns set at = at - interval '2 minutes'")
        call(c, 'select public.ai_free_turn(%s,%s)', [f'{i:032d}', net])
    check('forty a day per network', call(c, 'select public.ai_free_turn(%s,%s)', ['e' * 32, net]) == 'day')
    check('a short device id is refused', call(c, 'select public.ai_free_turn(%s,%s)', ['short', net]) == 'day')
    su("update public.ai_free_turns set at = at - interval '25 hours'")
    check('the next day it starts again', call(c, 'select public.ai_free_turn(%s,%s)', [dev, net]) == 'ok:9')
    su('delete from public.ai_free_turns')
    su("insert into public.ai_free_turns (who) select 'd:' || g from generate_series(1, 3000) g")
    check('3000 free questions a day in all', call(c, 'select public.ai_free_turn(%s,%s)', ['f' * 32, 'g' * 32]) == 'busy')

# ---- saved chats
chat, other = str(uuid.uuid4()), str(uuid.uuid4())
with conn('anon') as c:
    check('anon cannot list chats', str(call(c, 'select public.ai_my_chats()')).startswith('ERR'))
    check('anon cannot save', str(call(c, 'select public.ai_my_chat_save(%s,%s,%s)', [chat, 'hi', 'hello'])).startswith('ERR'))
with conn('authenticated', U['guest'], anon=True) as c:
    check('guests (anonymous sign-in) get nothing', call(c, 'select public.ai_my_chats()') is None)
    check('guests cannot save', call(c, 'select public.ai_my_chat_save(%s,%s,%s)', [chat, 'hi', 'hello']) is None)
with conn('authenticated', U['banned']) as c:
    check('suspended accounts get nothing', call(c, 'select public.ai_my_chats()') is None)
with conn('authenticated', U['ana']) as c:
    check('members cannot call the helper directly', str(call(c, 'select public.ai_my_uid()')).startswith('ERR'))
    check('members cannot read the tables', str(call(c, 'select count(*) from public.ai_chats')).startswith('ERR'))
    check('empty list at first', call(c, 'select public.ai_my_chats()') == [])
    check('save starts a chat titled by the question', call(c, 'select public.ai_my_chat_save(%s,%s,%s)', [chat, '  What   is\nKisii famous for? ', 'Soapstone.']) == 'What is Kisii famous for?')
    check('second turn keeps the title', call(c, 'select public.ai_my_chat_save(%s,%s,%s,true)', [chat, 'And bananas?', 'Yes.']) == 'What is Kisii famous for?')
    check('blank answers are not saved', call(c, 'select public.ai_my_chat_save(%s,%s,%s)', [chat, 'x', '  ']) is None)
    lst = call(c, 'select public.ai_my_chats()')
    check('list shows the chat', len(lst) == 1 and lst[0]['id'] == chat, lst)
    msgs = call(c, 'select public.ai_my_chat_load(%s)', [chat])
    check('load returns four messages in order', [m['role'] for m in msgs] == ['user', 'assistant', 'user', 'assistant'] and msgs[2]['photo'] is True, msgs)
    check('rename', call(c, 'select public.ai_my_chat_rename(%s,%s)', [chat, ' Kisii ']) is True and call(c, 'select public.ai_my_chats()')[0]['title'] == 'Kisii')
    check('rename to blank is refused', call(c, 'select public.ai_my_chat_rename(%s,%s)', [chat, '   ']) is None)
    long = 'x' * 20000
    call(c, 'select public.ai_my_chat_save(%s,%s,%s)', [other, long, long])
    check('long messages are cut to 12000', len(call(c, 'select public.ai_my_chat_load(%s)', [other])[0]['content']) == 12000)
    exp = call(c, 'select public.ai_my_export()')
    check('export has both chats with messages', len(exp) == 2 and sum(len(e['messages']) for e in exp) == 6, len(exp))
with conn('authenticated', U['ben']) as c:
    check('someone else cannot see it', call(c, 'select public.ai_my_chats()') == [])
    check('or load it', call(c, 'select public.ai_my_chat_load(%s)', [chat]) == [])
    check('or add to it', call(c, 'select public.ai_my_chat_save(%s,%s,%s)', [chat, 'mine?', 'no']) is None)
    check('or rename it', call(c, 'select public.ai_my_chat_rename(%s,%s)', [chat, 'ha']) is False)
    check('or delete it', call(c, 'select public.ai_my_chat_delete(%s)', [chat]) is False)
with conn('authenticated', U['ana']) as c:
    call(c, "select public.ai_my_chat_save(%s,'a','b')", [str(uuid.uuid4())])
    ok = 0
    while ok < 100 and call(c, "select public.ai_my_chat_save(gen_random_uuid(),'a','b')"): ok += 1
    check('saving fast is limited to 30 a minute', ok == 26, ok)  # 4 saves already made in this minute
    check('delete one', call(c, 'select public.ai_my_chat_delete(%s)', [other]) is True)
    check('clear all', call(c, 'select public.ai_my_history_clear()') is True and call(c, 'select public.ai_my_chats()') == [])
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    check('messages went with their chats', call(c, 'select count(*) from public.ai_messages') == 0)

print(f'{passed} passed, {failed} failed')
