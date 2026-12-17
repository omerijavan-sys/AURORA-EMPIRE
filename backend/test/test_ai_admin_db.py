# Aurora AI admin tools: give and take plans, block, reset usage, members, payments, stats and the log.
# Runs on a local Postgres 16 with Supabase's roles stubbed, after the migrations it builds on.
import os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = pathlib.Path(os.environ.get('PRIMEGRAM_MIGRATIONS', '/home/claude/omerijavan-sys/liquid-dream-social/supabase/migrations'))
AI = HERE.parent / 'migrations' / '20261202090000_store_uploads_and_aurora_ai.sql'
PREV = HERE.parent / 'migrations' / '20261211180000_aurora_ai_free_and_my_chats.sql'
MODELS = HERE.parent / 'migrations' / '20261211210000_aurora_ai_models.sql'
NEW = HERE.parent / 'migrations' / '20261211230000_aurora_ai_plans.sql'
ADMIN = HERE.parent / 'migrations' / '20261217150000_aurora_ai_admin.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'ai_admin_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else: failed += 1; print('FAIL', label, extra)

TX = """
create table public.transactions (id uuid primary key default gen_random_uuid(), reference text not null unique, payment_type text not null check (payment_type in ('tip','subscription','topup','ppv','group_verify','premium','gift')), buyer_id uuid, creator_id uuid, gross_kes numeric not null, platform_fee_kes numeric not null default 0, creator_net_kes numeric not null default 0, paystack_fee_kes numeric not null default 0, channel text, status text not null default 'pending', track_id uuid, raw jsonb, created_at timestamptz not null default now(), item text);
"""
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
    c.execute(PREV.read_text()); c.execute(MODELS.read_text())
    c.execute(TX)
    c.execute(NEW.read_text())
    c.execute("alter table auth.users add column email text, add column created_at timestamptz not null default now()")
    c.execute(ADMIN.read_text()); c.execute(ADMIN.read_text())  # twice is fine

U = {k: str(uuid.uuid4()) for k in ['ana', 'ben', 'banned', 'guest', 'boss']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in U.items():
        c.execute('insert into auth.users values (%s, %s)', [v, k == 'guest'])
    c.execute("insert into user_bans values (%s, now() + interval '1 day')", [U['banned']])
    c.execute("insert into user_roles values (%s, 'admin')", [U['boss']])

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



import json
T = 'select public.ai_plan_turn(%s)'
def turn(c, m):
    r = call(c, T, [m]); return r if not isinstance(r, str) else {'err': r}
def paid(ref, gross, fee=10):
    with psycopg.connect(DSN + NAME, autocommit=True) as x:
        x.execute('set role service_role')
        try: return x.execute('select public._ai_plan_paid(%s,%s,%s,%s,%s)', [ref, gross, 'mobile_money', fee, json.dumps({'id': 1})]).fetchone()[0]
        except psycopg.Error as e: return f'ERR {e.diag.message_primary}'
def pay(uid, plan, amount):
    ref = 'aai_' + uuid.uuid4().hex
    su(f"insert into public.ai_plan_payments (reference, user_id, plan, amount_kes) values ('{ref}', '{uid}', '{plan}', {amount})")
    return ref
def q(sql):
    with psycopg.connect(DSN + NAME, autocommit=True) as x: return x.execute(sql).fetchone()[0]
def age(minutes): su(f"update public.ai_model_turns set at = at - interval '{minutes} minutes'")
su(f"update auth.users set email = 'ana@example.com' where id = '{U['ana']}'")
su(f"insert into public.profiles (user_id, display_name, username) values ('{U['ana']}', 'Ana Wanjiku', 'ana'), ('{U['ben']}', 'Ben Otieno', 'ben'), ('{U['boss']}', 'The Boss', 'boss')")

ADMIN_FNS = ["select public.ai_admin_users('', 50)", 'select public.ai_admin_stats()', 'select public.ai_admin_payments(50)',
             'select public.ai_admin_activity(50)', f"select public.ai_admin_set_plan('{U['ana']}', 'ultra', 30, '')",
             f"select public.ai_admin_block('{U['ana']}', 'x', null)", f"select public.ai_admin_unblock('{U['ana']}')",
             f"select public.ai_admin_reset_usage('{U['ana']}')"]
# ---- only admins
for who, c in [('anon', conn('anon')), ('member', conn('authenticated', U['ana'])), ('banned member', conn('authenticated', U['banned']))]:
    with c:
        for f in ADMIN_FNS:
            check(f'{who} cannot run {f.split("(")[0][7:]}', str(call(c, f)).startswith('ERR'), call(c, f))
        check(f'{who} cannot read blocks or the log', str(call(c, 'select count(*) from public.ai_blocks')).startswith('ERR') and str(call(c, 'select count(*) from public.ai_admin_log')).startswith('ERR'))
check('nothing changed by them', q(f"select count(*) from public.ai_subscriptions where user_id = '{U['ana']}'") == 0 and q('select count(*) from public.ai_blocks') == 0)

with conn('authenticated', U['boss']) as a, conn('authenticated', U['ana']) as ana:
    # members list and search
    everyone = call(a, "select public.ai_admin_users('', 50)")
    check('members list leaves out anonymous accounts', U['guest'] not in [m['user_id'] for m in everyone] and U['ana'] in [m['user_id'] for m in everyone], everyone)
    found = call(a, "select public.ai_admin_users('wanj', 50)")
    check('search by name', [m['user_id'] for m in found] == [U['ana']], found)
    check('search by email', [m['user_id'] for m in call(a, "select public.ai_admin_users('ana@exa', 50)")] == [U['ana']])
    check('search by username', [m['user_id'] for m in call(a, "select public.ai_admin_users('BEN', 50)")] == [U['ben']])
    boss = call(a, f"select public.ai_admin_users('{U['boss']}', 5)")
    check('search by id; admin shown as admin on ultra', boss[0]['admin'] is True and boss[0]['plan'] == 'ultra', boss)

    # give a plan
    r = call(a, f"select public.ai_admin_set_plan('{U['ana']}', 'pro', 30, 'thanks for testing')")
    check('admin gives Pro for 30 days', r['plan'] == 'pro', r)
    mine = call(ana, 'select public.ai_my_plan()')
    check('Ana is on Pro now', mine['plan'] == 'pro' and mine['until'] is not None and mine['blocked'] is False, mine)
    check('Ana can use Apex now', turn(ana, 'apex').get('ok') is True)
    r2 = call(a, f"select public.ai_admin_set_plan('{U['ana']}', 'pro', 10, '')")
    check('the same plan again adds days', q(f"select round(extract(epoch from until - now()) / 86400) from public.ai_subscriptions where user_id = '{U['ana']}'") == 40, r2)
    call(a, f"select public.ai_admin_set_plan('{U['ana']}', 'premium', 7, '')")
    check('another plan starts from today', q(f"select plan || ':' || round(extract(epoch from until - now()) / 86400) from public.ai_subscriptions where user_id = '{U['ana']}'") == 'premium:7')
    check('bad plan refused', str(call(a, f"select public.ai_admin_set_plan('{U['ana']}', 'gold', 7, '')")).startswith('ERR'))
    check('0 days refused', str(call(a, f"select public.ai_admin_set_plan('{U['ana']}', 'pro', 0, '')")).startswith('ERR'))
    check('unknown member refused', str(call(a, f"select public.ai_admin_set_plan('{uuid.uuid4()}', 'pro', 7, '')")).startswith('ERR'))
    call(a, f"select public.ai_admin_set_plan('{U['ana']}', 'free', 0, 'ended')")
    check('free takes the plan away', call(ana, 'select public.ai_my_plan()')['plan'] == 'free')

    # block
    check('admins cannot be blocked', str(call(a, f"select public.ai_admin_block('{U['boss']}', 'x', null)")).startswith('ERR'))
    b = call(a, f"select public.ai_admin_block('{U['ana']}', 'spam', 3)")
    check('block for 3 days', b['blocked'] is True and b['until'] is not None, b)
    t = turn(ana, 'aether')
    check('blocked Ana cannot ask', t.get('ok') is False and t.get('reason') == 'blocked' and t.get('note') == 'spam', t)
    m = call(ana, 'select public.ai_my_plan()')
    check('her plan says blocked, with the note', m['blocked'] is True and m['blocked_note'] == 'spam' and m['blocked_until'] is not None, m)
    check('the list shows her blocked', call(a, "select public.ai_admin_users('ana', 5)")[0]['blocked'] is True)
    check('stats count one blocked', call(a, 'select public.ai_admin_stats()')['blocked'] == 1)
    su(f"update public.ai_blocks set until = now() - interval '1 minute' where user_id = '{U['ana']}'")
    check('a block that ended no longer applies', turn(ana, 'aether').get('ok') is True)
    call(a, f"select public.ai_admin_block('{U['ana']}', '', null)")
    check('block until unblocked', turn(ana, 'aether').get('reason') == 'blocked' and q(f"select until is null from public.ai_blocks where user_id = '{U['ana']}'"))
    call(a, f"select public.ai_admin_unblock('{U['ana']}')")
    check('unblock', turn(ana, 'aether').get('ok') is True)

    # reset usage
    used = call(ana, 'select public.ai_my_plan()')['used']
    r = call(a, f"select public.ai_admin_reset_usage('{U['ana']}')")
    check('reset usage gives the full allowance back', used > 0 and r['cleared'] == 3 and call(ana, 'select public.ai_my_plan()')['used'] == 0, (used, r))

    # stats, payments, log
    ref = pay(U['ben'], 'premium', 500); paid(ref, 500)
    s = call(a, 'select public.ai_admin_stats()')
    check('stats: revenue, payments and plans', s['revenue_30d'] == 500 and s['payments_30d'] == 1 and s['plans'].get('premium') == 1 and s['members'] >= 4, s)
    check('stats: questions in 24h', s['questions_24h'] == 0 and 'guest_questions_24h' in s, s)
    p = call(a, 'select public.ai_admin_payments(10)')
    check('payments list shows Ben paid', p[0]['name'] == 'Ben Otieno' and p[0]['status'] == 'paid' and p[0]['amount_kes'] == 500, p)
    log = call(a, 'select public.ai_admin_activity(50)')
    acts = [x['action'] for x in log]
    check('every action is logged, newest first', acts[:3] == ['usage_reset', 'unblocked', 'blocked'] and acts.count('plan_given') == 3 and 'plan_removed' in acts, acts)
    check('the log names admin and member', log[0]['admin_name'] == 'The Boss' and log[0]['target_name'] == 'Ana Wanjiku', log[0])

# ---- blocked in Aurora only: Primegram's own ban list is untouched
check('Primegram bans untouched', q('select count(*) from public.user_bans') == 1)
print(f'{passed} passed, {failed} failed')
