# Aurora AI: the Free plan's 10 connected apps (was 2) and an admin's credit reset, on a local Postgres 16.
# Builds on the same migrations as test_ai_connectors_db.py, then 20261223180000_aurora_ai_ten_free_connectors_credit_reset.sql.
import json, os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = HERE.parent / 'migrations'
FILES = ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql',
         '20261222120000_aurora_ai_models_sync.sql', '20261223090000_aurora_ai_connectors.sql', '20261223150000_aurora_ai_connectors_all_apps.sql',
         '20261223180000_aurora_ai_ten_free_connectors_credit_reset.sql']
DSN = os.environ.get('PG_DSN', 'host=127.0.0.1 user=postgres password=local-preview-only dbname=')
NAME = 'ai_ten_connectors_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else: failed += 1; print('FAIL', label, extra)

with psycopg.connect(DSN + 'postgres', autocommit=True) as c:
    for r in ['anon', 'authenticated', 'service_role']:
        if not c.execute('select 1 from pg_roles where rolname = %s', [r]).fetchone(): c.execute(f'create role {r} nologin')
    c.execute(f'drop database if exists {NAME} with (force)')
    c.execute(f"create database {NAME} encoding 'UTF8' template template0 locale 'C.UTF-8'")
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute((HERE / 'base.sql').read_text()); c.execute((HERE / 'live_stub.sql').read_text())
    c.execute('grant usage on schema public, auth, extensions to service_role')
    for f in FILES: c.execute((M / f).read_text())
    c.execute((M / FILES[-1]).read_text())  # twice is fine

U = {k: str(uuid.uuid4()) for k in ['boss', 'free', 'lite', 'pro', 'other']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in U.items():
        c.execute('insert into auth.users (id, is_anonymous, email) values (%s, false, %s)', [v, f'{k}@example.com'])
        c.execute('insert into public.profiles (user_id, display_name, username) values (%s, %s, %s)', [v, k.title(), k])
    c.execute("insert into user_roles values (%s, 'admin')", [U['boss']])

def conn(role, uid=None):
    c = psycopg.connect(DSN + NAME, autocommit=True)
    c.execute(f'set role {role}')
    if uid: c.execute("select set_config('request.jwt.claims', %s, false)", [f'{{"sub":"{uid}","is_anonymous":false}}'])
    return c
def call(c, sql, args=()):
    try: return c.execute(sql, args).fetchone()[0]
    except psycopg.Error as e: return f'ERR {e.diag.message_primary}'
def svc(sql, args=()):
    with conn('service_role') as c: return call(c, sql, args)
def admin(sql, args=()):
    with conn('authenticated', U['boss']) as c: return call(c, sql, args)
def q(sql, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as x:
        cur = x.execute(sql, args)
        return cur.fetchone() if cur.description else None
start = lambda who, tk: svc('select public._ai_connector_start(%s,%s)', [U[who], tk])
sync = lambda who, items: svc('select public._ai_connector_sync(%s,%s)', [U[who], json.dumps(items)])
of = lambda who: svc('select public._ai_connectors_of(%s)', [U[who]])

# ---- 10 apps on Free
l = svc('select public._ai_connector_limit(%s)', [U['free']])
check('free: limit 10', l['limit'] == 10 and l['plan'] == 'free' and l['count'] == 0, l)
check('admin: no limit', svc('select public._ai_connector_limit(%s)', [U['boss']])['limit'] is None)
for i in range(10): check(f'free: app {i + 1} ok', start('free', f'app{i}')['ok'] is True)
r = start('free', 'app10'); check('free: 11th app refused with limit 10', r['ok'] is False and r['reason'] == 'limit' and r['limit'] == 10 and r['count'] == 10, r)
check('free: pressing Connect again on a linked app is fine', start('free', 'app3')['ok'] is True)
sync('free', [{'toolkit': f'app{i}', 'account_id': f'f{i}', 'status': 'active'} for i in range(10)])
check('free: all 10 usable in chat', [a['usable'] for a in of('free')['apps']] == [True] * 10, of('free'))
check('free: 10 active, 11th still refused', start('free', 'app10')['reason'] == 'limit')

# ---- a paid plan that ends: chat uses the 10 linked first
q("insert into ai_accounts (user_id, plan, subscription_status, subscription_end_date) values (%s, 'lite', 'active', now() + interval '20 days') on conflict (user_id) do update set plan = 'lite', subscription_status = 'active', subscription_end_date = now() + interval '20 days'", [U['lite']])
for i in range(12): check(f'lite: app {i + 1} ok', start('lite', f'app{i}')['ok'] is True)
sync('lite', [{'toolkit': f'app{i}', 'account_id': f'l{i}', 'status': 'active'} for i in range(12)])
for i in range(12): q("update ai_connector_accounts set connected_at = now() - (%s || ' minutes')::interval where user_id = %s and toolkit = %s", [str(30 - i), U['lite'], f'app{i}'])
q("update ai_accounts set subscription_end_date = now() - interval '1 minute' where user_id = %s", [U['lite']])
o = of('lite'); use = {a['toolkit']: a['usable'] for a in o['apps']}
check('ended plan: first 10 usable, last 2 not', [use[f'app{i}'] for i in range(12)] == [True] * 10 + [False] * 2 and o['plan'] == 'free', o)

# ---- credit reset: who may
with conn('authenticated', U['other']) as c:
    check('member cannot reset credits', str(call(c, 'select public.ai_admin_reset_credits(%s)', [U['free']])).startswith('ERR'))
with conn('anon') as c:
    check('anon cannot reset credits', str(call(c, 'select public.ai_admin_reset_credits(%s)', [U['free']])).startswith('ERR'))
check('no such member', str(admin('select public.ai_admin_reset_credits(%s)', [str(uuid.uuid4())])).startswith('ERR'))

# ---- Free: today's 50 come back, top-ups untouched
q("update ai_accounts set daily_credits_used = 42, topup_credits = 7 where user_id = %s", [U['free']])
r = admin('select public.ai_admin_reset_credits(%s, %s)', [U['free'], 'outage'])
check('free: reset gives the daily 50 back', r['plan_left'] == 50 and r['reset'] == 42 and r['topup_credits'] == 7 and r['available'] == 57, r)
check('free: used today is 0', q('select daily_credits_used from ai_accounts where user_id = %s', [U['free']])[0] == 0)
t = q("select kind, amount, from_plan, note from ai_credit_transactions where user_id = %s order by id desc limit 1", [U['free']])
check('free: logged as an admin credit change', t[0] == 'admin' and t[1] == 42 and t[2] == 42 and 'reset' in t[3] and 'outage' in t[3], t)
lg = q("select action, detail from ai_admin_log where target = %s order by id desc limit 1", [U['free']])
check('free: in the admin log', lg[0] == 'credits_reset' and lg[1]['credits'] == 42 and lg[1]['plan'] == 'free', lg)
r = admin('select public.ai_admin_reset_credits(%s)', [U['free']])
check('free: a second reset gives nothing more', r['reset'] == 0 and r['plan_left'] == 50, r)

# ---- a paid plan: this period's credits go back to full, reset date kept
q("insert into ai_accounts (user_id, plan, subscription_status, subscription_end_date, next_credit_reset, credits_balance, topup_credits) values (%s, 'pro', 'active', now() + interval '20 days', now() + interval '12 days', 1500, 300) on conflict (user_id) do update set plan = 'pro', subscription_status = 'active', subscription_end_date = now() + interval '20 days', next_credit_reset = now() + interval '12 days', credits_balance = 1500, topup_credits = 300", [U['pro']])
before = q('select next_credit_reset from ai_accounts where user_id = %s', [U['pro']])[0]
r = admin('select public.ai_admin_reset_credits(%s)', [U['pro']])
check('pro: back to 10,000', r['credits_balance'] == 10000 and r['reset'] == 8500 and r['topup_credits'] == 300 and r['plan'] == 'pro', r)
check('pro: next monthly reset unchanged', q('select next_credit_reset from ai_accounts where user_id = %s', [U['pro']])[0] == before)
q("update ai_accounts set credits_balance = 12000 where user_id = %s", [U['pro']])
r = admin('select public.ai_admin_reset_credits(%s)', [U['pro']])
check('pro: never lowers a balance above the plan amount', r['credits_balance'] == 12000 and r['reset'] == 0, r)
r = admin('select public.ai_admin_reset_credits(%s)', [U['lite']])
check('ended plan: reset as Free', r['plan'] == 'free' and r['plan_left'] == 50, r)

print(f'{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
