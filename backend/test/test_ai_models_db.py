# Aurora AI models: each model's daily allowance for signed-in Primegram X accounts (ai_my_model_turn).
# Runs on a local Postgres 16 with Supabase's roles stubbed, after the migrations it builds on.
import os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = pathlib.Path(os.environ.get('PRIMEGRAM_MIGRATIONS', '/home/claude/omerijavan-sys/liquid-dream-social/supabase/migrations'))
AI = HERE.parent / 'migrations' / '20261202090000_store_uploads_and_aurora_ai.sql'
PREV = HERE.parent / 'migrations' / '20261211180000_aurora_ai_free_and_my_chats.sql'
NEW = HERE.parent / 'migrations' / '20261211210000_aurora_ai_models.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'ai_models_test'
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
    c.execute(PREV.read_text())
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


T = 'select public.ai_my_model_turn(%s)'
with conn('anon') as c:
    check('anon cannot take a model turn', str(call(c, T, ['apex'])).startswith('ERR'))
    check('anon cannot read model turns', str(call(c, 'select count(*) from public.ai_model_turns')).startswith('ERR'))
with conn('authenticated', U['ana']) as c:
    check('members cannot read model turns', str(call(c, 'select count(*) from public.ai_model_turns')).startswith('ERR'))
    check('unknown model', call(c, T, ['gpt-9']) == 'bad')
    got = [call(c, T, ['apex']) for _ in range(3)]
    check('apex counts down from 40', got == ['ok:39', 'ok:38', 'ok:37'], got)
    check('krypton has its own allowance', call(c, T, ['krypton']) == 'ok:199')
    check('vortex 150', call(c, T, ['vortex']) == 'ok:149')
    check('obsidian 60', call(c, T, ['obsidian']) == 'ok:59')
    check('aether 300', call(c, T, ['aether']) == 'ok:299')
    got = [call(c, T, ['krypton']) for _ in range(5)]
    check('ten a minute in all', got[:3] == ['ok:198', 'ok:197', 'ok:196'] and got[3:] == ['fast', 'fast'], got)
    su("update public.ai_model_turns set at = at - interval '2 minutes'")
    su(f"insert into public.ai_model_turns (user_id, model, at) select '{U['ana']}', 'apex', clock_timestamp() - interval '1 hour' from generate_series(1, 36)")
    check('last apex question of the day', call(c, T, ['apex']) == 'ok:0')
    check('apex used up for today', call(c, T, ['apex']) == 'day')
    check('other models still work', call(c, T, ['obsidian']) == 'ok:58')
with conn('authenticated', U['ben']) as c:
    check('each person has their own allowance', call(c, T, ['apex']) == 'ok:39')
with conn('authenticated', U['guest'], anon=True) as c:
    check('anonymous accounts get nothing', call(c, T, ['apex']) is None)
with conn('authenticated', U['banned']) as c:
    check('banned accounts get nothing', call(c, T, ['apex']) is None)
su("update public.ai_model_turns set at = at - interval '25 hours'")
with conn('authenticated', U['ana']) as c:
    check('the next day it starts again', call(c, T, ['apex']) == 'ok:39')
with psycopg.connect(DSN + NAME, autocommit=True) as x:
    check('old rows are deleted', x.execute("select count(*) from public.ai_model_turns where at < now() - interval '24 hours'").fetchone()[0] == 0)
    check('only id, model and time are kept', [r[0] for r in x.execute("select column_name from information_schema.columns where table_name = 'ai_model_turns' order by ordinal_position")] == ['user_id', 'model', 'at'])

print(f'{passed} passed, {failed} failed')
with psycopg.connect(DSN + 'postgres', autocommit=True) as c: c.execute(f'drop database if exists {NAME} with (force)')
raise SystemExit(1 if failed else 0)
