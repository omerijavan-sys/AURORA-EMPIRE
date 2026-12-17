# Aurora AI plans: Free, Premium, Pro and Ultra, their models and usage windows, and paying for them.
# Runs on a local Postgres 16 with Supabase's roles stubbed, after the migrations it builds on.
import os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = pathlib.Path(os.environ.get('PRIMEGRAM_MIGRATIONS', '/home/claude/omerijavan-sys/liquid-dream-social/supabase/migrations'))
AI = HERE.parent / 'migrations' / '20261202090000_store_uploads_and_aurora_ai.sql'
PREV = HERE.parent / 'migrations' / '20261211180000_aurora_ai_free_and_my_chats.sql'
MODELS = HERE.parent / 'migrations' / '20261211210000_aurora_ai_models.sql'
NEW = HERE.parent / 'migrations' / '20261211230000_aurora_ai_plans.sql'
GUEST = HERE.parent / 'migrations' / '20261217180000_aurora_ai_guest_two.sql'
DSN = 'host=127.0.0.1 user=postgres password=local-preview-only dbname='
NAME = 'ai_plans_test'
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
    c.execute(NEW.read_text()); c.execute(NEW.read_text())  # twice is fine
    c.execute(GUEST.read_text()); c.execute(GUEST.read_text())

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

# ---- plans are public, everything else is locked
with conn('anon') as c:
    plans = call(c, 'select public.ai_plans_list()')
    check('anyone can read the plans', [p['plan'] for p in plans] == ['free', 'premium', 'pro', 'ultra'] and [p['price_kes'] for p in plans] == [0, 500, 2000, 5000], plans)
    check('free has one model, premium three, pro and ultra all five', [len(p['models']) for p in plans] == [1, 3, 5, 5])
    check('3-hour windows, Ultra weekly', [p['window_hours'] for p in plans] == [3, 3, 3, 168])
    check('Pro is 5x Premium, Ultra 5x Pro over a week', plans[2]['window_units'] == 5 * plans[1]['window_units'] and plans[3]['window_units'] == 5 * plans[2]['window_units'] * 56)
    check('anon cannot take a turn', str(call(c, T, ['aether'])).startswith('ERR'))
    check('anon cannot read subscriptions', str(call(c, 'select count(*) from public.ai_subscriptions')).startswith('ERR'))
    check('anon cannot mark a payment paid', str(call(c, "select public._ai_plan_paid('aai_x', 1, 'x', 0, '{}')")).startswith('ERR'))
with conn('authenticated', U['ana']) as c:
    for t in ['ai_subscriptions', 'ai_plan_payments', 'ai_plans', 'ai_model_turns']:
        check(f'members cannot read {t} directly', str(call(c, f'select count(*) from public.{t}')).startswith('ERR'))
    check('members cannot mark a payment paid', str(call(c, "select public._ai_plan_paid('aai_x', 1, 'x', 0, '{}')")).startswith('ERR'))
    check('members cannot look up others plans', str(call(c, 'select public.ai_plan_of(%s)', [U['ben']])).startswith('ERR'))

# ---- free plan
with conn('authenticated', U['ana']) as c:
    me = call(c, 'select public.ai_my_plan()')
    check('a new account is on Free', me['plan'] == 'free' and me['limit'] == 10 and me['used'] == 0 and me['until'] is None, me)
    r = turn(c, 'krypton'); check('Free cannot use Krypton; Premium can', r['ok'] is False and r['reason'] == 'model' and r['needs'] == 'premium', r)
    r = turn(c, 'apex'); check('Apex-1 needs Pro', r['reason'] == 'model' and r['needs'] == 'pro', r)
    r = turn(c, 'aether'); check('Free can use Aether-V1', r['ok'] is True and r['left'] == 9 and r['plan'] == 'free', r)
    for _ in range(4): turn(c, 'aether')
    age(2)
    got = [turn(c, 'aether') for _ in range(6)]
    check('ten every 3 hours, then the limit', [g['ok'] for g in got] == [True] * 5 + [False] and got[-1]['reason'] == 'limit' and got[-1]['resets_at'], got[-1])
    age(181)
    r = turn(c, 'aether'); check('after 3 hours it comes back', r['ok'] is True, r)
    check('older per-model check follows the plan', call(c, 'select public.ai_my_model_turn(%s)', ['apex']) == 'day')
su('delete from public.ai_model_turns')
with conn('authenticated', U['ana']) as c:
    got = [turn(c, 'aether') for _ in range(11)]
    check('ten a minute at most', got[9]['ok'] is True and got[10]['reason'] == 'fast', got[10])
su('delete from public.ai_model_turns')

# ---- paying for Premium
ref = pay(U['ana'], 'premium', 500)
r = paid(ref, 300); check('paying less than the price is refused', isinstance(r, dict) and r.get('error') and q(f"select count(*) from ai_subscriptions where user_id = '{U['ana']}'") == 0 and q(f"select status from ai_plan_payments where reference = '{ref}'") == 'failed', r)
ref = pay(U['ana'], 'premium', 500)
r = paid(ref, 500); check('Premium paid: 30 days', r['plan'] == 'premium' and r['duplicate'] is False, r)
check('30 days from now', abs(q(f"select extract(epoch from until - now()) / 86400 from ai_subscriptions where user_id = '{U['ana']}'") - 30) < 0.01)
check('receipt in Primegram transactions', q(f"select item || '|' || payment_type || '|' || gross_kes || '|' || platform_fee_kes || '|' || creator_net_kes || '|' || status || '|' || (raw->>'product') from transactions where reference = '{ref}'") == 'Aurora AI Premium|premium|500|500|0|success|aurora_ai')
r = paid(ref, 500); check('the same payment twice counts once', r['duplicate'] is True and q('select count(*) from transactions where reference = %s' % repr(ref)) == 1 and abs(q(f"select extract(epoch from until - now()) / 86400 from ai_subscriptions where user_id = '{U['ana']}'") - 30) < 0.01)
check('unknown reference', str(paid('aai_' + 'f' * 32, 500)).startswith('ERR'))
with conn('authenticated', U['ana']) as c:
    me = call(c, 'select public.ai_my_plan()')
    check('my plan shows Premium and its end', me['plan'] == 'premium' and me['limit'] == 60 and me['until'] is not None, me)
    r = turn(c, 'vortex'); check('Premium can use Vortex-Coder, which counts 2', r['ok'] and r['used'] == 2 and r['left'] == 58, r)
    r = turn(c, 'krypton'); check('and Krypton', r['ok'])
    r = turn(c, 'obsidian'); check('but not Obsidian-1 (Pro)', r['reason'] == 'model' and r['needs'] == 'pro')
ref2 = pay(U['ana'], 'premium', 500); paid(ref2, 500)
check('paying again adds 30 days', abs(q(f"select extract(epoch from until - now()) / 86400 from ai_subscriptions where user_id = '{U['ana']}'") - 60) < 0.01)

# ---- switching to Pro: 60 Premium days at 500 become 15 Pro days at 2000
ref3 = pay(U['ana'], 'pro', 2000); r = paid(ref3, 2000)
check('switching converts the days left', r['plan'] == 'pro' and abs(q(f"select extract(epoch from until - now()) / 86400 from ai_subscriptions where user_id = '{U['ana']}'") - 45) < 0.01)
with conn('authenticated', U['ana']) as c:
    r = turn(c, 'apex'); check('Pro uses Apex-1, which counts 5, out of 300', r['ok'] and r['limit'] == 300 and r['left'] == 300 - 3 - 5, r)
su(f"update ai_subscriptions set until = now() - interval '1 minute' where user_id = '{U['ana']}'")
with conn('authenticated', U['ana']) as c:
    r = turn(c, 'apex'); check('an ended plan falls back to Free', r['reason'] == 'model' and r['plan'] == 'free', r)

# ---- Ultra: weekly only
ref4 = pay(U['ben'], 'ultra', 5000); paid(ref4, 5000)
with conn('authenticated', U['ben']) as c:
    r = turn(c, 'apex'); check('Ultra: weekly window of 84,000', r['ok'] and r['window_hours'] == 168 and r['limit'] == 84000, r)
    got = [turn(c, 'krypton') for _ in range(20)]
    check('Ultra may ask 20 a minute', sum(1 for g in got if g['ok']) == 19 and got[-1]['reason'] == 'fast')
su(f"insert into public.ai_model_turns (user_id, model, units, at) select '{U['ben']}', 'apex', 5, now() - interval '2 days' from generate_series(1, 16796)")
age(2)
with conn('authenticated', U['ben']) as c:
    r = turn(c, 'krypton'); check('the week runs out', r['ok'] is False and r['reason'] == 'limit', r)
su(f"update public.ai_model_turns set at = now() - interval '8 days' where user_id = '{U['ben']}'")
with conn('authenticated', U['ben']) as c:
    r = turn(c, 'krypton'); check('and comes back after a week', r['ok'] is True, r)
    check('rows older than 8 days are deleted', q(f"select count(*) from ai_model_turns where user_id = '{U['ben']}'") == 1)

# ---- admins are Ultra; anonymous and banned get nothing
with conn('authenticated', U['boss']) as c:
    me = call(c, 'select public.ai_my_plan()'); check('admins are on Ultra', me['plan'] == 'ultra' and me['admin'] is True, me)
with conn('authenticated', U['guest'], anon=True) as c: check('anonymous accounts get nothing', call(c, T, ['aether']) is None and call(c, 'select public.ai_my_plan()') is None)
with conn('authenticated', U['banned']) as c: check('banned accounts get nothing', call(c, T, ['aether']) is None)

# ---- free tier without an account: 2 every 3 hours a device (signed-in Free members keep 10)
dev, net = 'a' * 32, 'b' * 32
with conn('service_role') as c:
    got = [call(c, 'select public.ai_free_turn(%s,%s)', [dev, net]) for _ in range(3)]
    check('guests: two every 3 hours', got == ['ok:1', 'ok:0', 'day'], got)
    su("update public.ai_free_turns set at = at - interval '181 minutes'")
    check('guests: back after 3 hours', call(c, 'select public.ai_free_turn(%s,%s)', [dev, net]) == 'ok:1')
    su("delete from public.ai_free_turns")
    got = [call(c, 'select public.ai_free_turn(%s,%s)', [f'{i:032d}', net]) for i in range(41)]
    check('one network carries 40 guest questions, then waits', got[:40] == ['ok:1'] * 40 and got[40] == 'day', got[38:])
with conn('anon') as c: check('anon still cannot take a free turn', str(call(c, 'select public.ai_free_turn(%s,%s)', [dev, net])).startswith('ERR'))

print(f'{passed} passed, {failed} failed')
with psycopg.connect(DSN + 'postgres', autocommit=True) as c: c.execute(f'drop database if exists {NAME} with (force)')
raise SystemExit(1 if failed else 0)
