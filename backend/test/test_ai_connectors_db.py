# Aurora AI connectors (Composio links, the Free plan's 2-app limit, write actions that wait for the person), on a local
# Postgres 16. Builds on the credit migrations exactly as test_ai_credits_db.py does.
import json, os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = HERE.parent / 'migrations'
FILES = ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql',
         '20261222120000_aurora_ai_models_sync.sql', '20261223090000_aurora_ai_connectors.sql', '20261223150000_aurora_ai_connectors_all_apps.sql']
DSN = os.environ.get('PG_DSN', 'host=127.0.0.1 user=postgres password=local-preview-only dbname=')
NAME = 'ai_connectors_test'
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

U = {k: str(uuid.uuid4()) for k in ['boss', 'free', 'lite', 'other']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in U.items():
        c.execute('insert into auth.users (id, is_anonymous, email) values (%s, false, %s)', [v, f'{k}@example.com'])
        c.execute('insert into public.profiles (user_id, display_name, username) values (%s, %s, %s)', [v, k.title(), k])
    c.execute("insert into user_roles values (%s, 'admin')", [U['boss']])
ANON = str(uuid.uuid4())
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute('insert into auth.users (id, is_anonymous, email) values (%s, true, null)', [ANON])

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
def q(sql, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as x:
        cur = x.execute(sql, args)
        return cur.fetchone() if cur.description else None
start = lambda who, tk: svc('select public._ai_connector_start(%s,%s)', [U.get(who, who), tk])
sync = lambda who, items: svc('select public._ai_connector_sync(%s,%s)', [U[who], json.dumps(items)])
of = lambda who: svc('select public._ai_connectors_of(%s)', [U[who]])

# ---- nobody but the server
for role, uid in [('anon', None), ('authenticated', U['free'])]:
    with conn(role, uid) as c:
        for t in ['ai_connector_accounts', 'ai_connector_actions']:
            check(f'{role} cannot read {t}', str(call(c, f'select count(*) from public.{t}')).startswith('ERR'))
        for f in [f"_ai_connector_start('{U['free']}','gmail')", f"_ai_connectors_of('{U['free']}')", f"_ai_connector_limit('{U['free']}')",
                  f"_ai_connector_sync('{U['free']}','[]')", f"_ai_connector_remove('{U['free']}','gmail')",
                  f"_ai_connector_action_new('{U['free']}','gmail','GMAIL_SEND_EMAIL','{{}}','x')",
                  f"_ai_connector_action_claim('{U['free']}','{uuid.uuid4()}')"]:
            check(f'{role} cannot call {f.split("(")[0]}', str(call(c, f'select public.{f}')).startswith('ERR'))

# ---- limits
l = svc('select public._ai_connector_limit(%s)', [U['free']])
check('free: limit 2', l['limit'] == 2 and l['plan'] == 'free' and l['count'] == 0, l)
check('admin: no limit', svc('select public._ai_connector_limit(%s)', [U['boss']])['limit'] is None)
q("update ai_accounts set plan = 'lite', subscription_status = 'active', subscription_end_date = now() + interval '20 days' where user_id = %s", [U['lite']])
q("insert into ai_accounts (user_id, plan, subscription_status, subscription_end_date) values (%s, 'lite', 'active', now() + interval '20 days') on conflict (user_id) do update set plan = 'lite', subscription_status = 'active', subscription_end_date = now() + interval '20 days'", [U['lite']])
check('lite (paid): no limit', svc('select public._ai_connector_limit(%s)', [U['lite']])['limit'] is None)
check('anonymous user refused', start(ANON, 'gmail')['reason'] == 'signin')
check('bad toolkit refused', start('free', 'Gmail!')['reason'] == 'bad')

r1 = start('free', 'gmail'); check('free: 1st app ok', r1['ok'] is True, r1)
r2 = start('free', 'googlecalendar'); check('free: 2nd app ok', r2['ok'] is True, r2)
r3 = start('free', 'github'); check('free: 3rd app refused with limit', r3['ok'] is False and r3['reason'] == 'limit' and r3['limit'] == 2 and r3['count'] == 2, r3)
check('free: pressing Connect again on the same app is fine', start('free', 'gmail')['ok'] is True)
check('free: no row for the refused app', q("select count(*) from ai_connector_accounts where user_id = %s and toolkit = 'github'", [U['free']])[0] == 0)
# an abandoned Connect stops counting after 15 minutes
q("update ai_connector_accounts set started_at = now() - interval '20 minutes' where user_id = %s and toolkit = 'googlecalendar'", [U['free']])
check('free: abandoned Connect frees a place', start('free', 'github')['ok'] is True)
for i in range(6): check(f'lite: app {i + 1} ok', start('lite', f'app{i}')['ok'] is True)
for i in range(4): check(f'admin: app {i + 1} ok', start('boss', f'app{i}')['ok'] is True)

# ---- what Composio says
sync('free', [{'toolkit': 'gmail', 'account_id': 'ca_1', 'status': 'active'}, {'toolkit': 'github', 'account_id': 'ca_2', 'status': 'pending'}])
rows = dict(q("select jsonb_object_agg(toolkit, status) from ai_connector_accounts where user_id = %s", [U['free']])[0])
check('sync: gmail active, github pending, abandoned calendar gone', rows == {'gmail': 'active', 'github': 'pending'}, rows)
check('sync: account id kept', q("select composio_account_id from ai_connector_accounts where user_id = %s and toolkit = 'gmail'", [U['free']])[0] == 'ca_1')
o = of('free'); check('chat: gmail usable, pending github listed but not usable', [(a['toolkit'], a['status'], a['usable']) for a in o['apps']] == [('gmail', 'active', True), ('github', 'pending', False)], o)
check('free: a pending Connect counts, so a 3rd app is refused', start('free', 'googlecalendar')['reason'] == 'limit')
sync('free', [{'toolkit': 'gmail', 'account_id': 'ca_1', 'status': 'active'}, {'toolkit': 'github', 'account_id': 'ca_2', 'status': 'active'}])
check('free: 2 active, 3rd refused', start('free', 'notion')['reason'] == 'limit')
# a just-started Connect that Composio doesn't list yet survives a sync
start('boss', 'slack'); sync('boss', [])
check('sync keeps a fresh pending Connect', q("select status from ai_connector_accounts where user_id = %s and toolkit = 'slack'", [U['boss']])[0] == 'pending')
sync('free', [{'toolkit': 'gmail', 'account_id': 'ca_1', 'status': 'active'}, {'toolkit': 'github', 'account_id': 'ca_2', 'status': 'active'}, {'toolkit': 'BAD!', 'status': 'active'}, {'toolkit': 'x1', 'status': 'weird'}])
check('sync ignores bad items', q("select count(*) from ai_connector_accounts where user_id = %s and toolkit in ('BAD!','x1')", [U['free']])[0] == 0)

# ---- expired link
svc("select public._ai_connector_mark(%s,'gmail','reconnect','Token expired')", [U['free']])
o = of('free'); g = [a for a in o['apps'] if a['toolkit'] == 'gmail'][0]
check('reconnect: listed, not usable', g['status'] == 'reconnect' and g['usable'] is False, g)
check('reconnect still counts toward the limit', svc('select public._ai_connector_limit(%s)', [U['free']])['count'] >= 2)
check('reconnecting the same app is allowed at the limit', start('free', 'gmail')['ok'] is True)
check('reconnect turns pending', q("select status from ai_connector_accounts where user_id = %s and toolkit = 'gmail'", [U['free']])[0] == 'pending')
sync('free', [{'toolkit': 'gmail', 'account_id': 'ca_3', 'status': 'active'}, {'toolkit': 'github', 'account_id': 'ca_2', 'status': 'active'}])
check('reconnected: active with the new account', q("select status, composio_account_id, last_error from ai_connector_accounts where user_id = %s and toolkit = 'gmail'", [U['free']]) == ('active', 'ca_3', None))
svc("select public._ai_connector_mark(%s,'gmail','deleted','x')", [U['free']])
check('mark ignores other states', q("select status from ai_connector_accounts where user_id = %s and toolkit = 'gmail'", [U['free']])[0] == 'active')

# ---- a paid plan that ends: chat uses the 2 linked first
sync('lite', [{'toolkit': f'app{i}', 'account_id': f'l{i}', 'status': 'active'} for i in range(4)])
for i in range(4): q("update ai_connector_accounts set connected_at = now() - (%s || ' minutes')::interval where user_id = %s and toolkit = %s", [str(10 - i), U['lite'], f'app{i}'])
check('lite: all 4 usable', [a['usable'] for a in of('lite')['apps'] if a['status'] != 'pending'] == [True] * 4)
q("update ai_accounts set subscription_end_date = now() - interval '1 minute' where user_id = %s", [U['lite']])
o = of('lite'); check('ended plan: first 2 usable only', [(a['toolkit'], a['usable']) for a in o['apps'] if a['status'] != 'pending'] == [('app0', True), ('app1', True), ('app2', False), ('app3', False)] and o['plan'] == 'free', o)
check('ended plan: no new app', start('lite', 'app9')['reason'] == 'limit')

# ---- disconnect touches only that person's app
start('other', 'gmail'); sync('other', [{'toolkit': 'gmail', 'account_id': 'o1', 'status': 'active'}])
svc("select public._ai_connector_remove(%s,'gmail')", [U['free']])
check('disconnect removes my gmail', q("select count(*) from ai_connector_accounts where user_id = %s and toolkit = 'gmail'", [U['free']])[0] == 0)
check("disconnect leaves someone else's gmail", q("select count(*) from ai_connector_accounts where user_id = %s and toolkit = 'gmail'", [U['other']])[0] == 1)

# ---- write actions
aid = svc("select public._ai_connector_action_new(%s,'gmail','GMAIL_SEND_EMAIL',%s,'Send an email')", [U['free'], json.dumps({'recipient_email': 'a@b.co', 'subject': 'Hi'})])
check('action saved pending', q('select status, arguments->>%s from ai_connector_actions where id = %s', ['subject', aid]) == ('pending', 'Hi'))
check("someone else cannot claim it", svc('select public._ai_connector_action_claim(%s,%s)', [U['other'], aid]) is None)
c1 = svc('select public._ai_connector_action_claim(%s,%s)', [U['free'], aid])
check('owner claims it once', c1 and c1['status'] == 'running' and c1['arguments']['recipient_email'] == 'a@b.co', c1)
check('second claim refused (no double send)', svc('select public._ai_connector_action_claim(%s,%s)', [U['free'], aid]) is None)
check('cannot cancel a running action', svc("select public._ai_connector_action_finish(%s,%s,'cancelled','')", [U['free'], aid]) is None)
f1 = svc("select public._ai_connector_action_finish(%s,%s,'done','Sent')", [U['free'], aid])
check('finish marks done', f1 and f1['status'] == 'done' and f1['result'] == 'Sent', f1)
aid2 = svc("select public._ai_connector_action_new(%s,'github','GITHUB_CREATE_AN_ISSUE','{}','Create an issue')", [U['free']])
check('cancel a pending action', svc("select public._ai_connector_action_finish(%s,%s,'cancelled','')", [U['free'], aid2])['status'] == 'cancelled')
check('cancelled cannot be claimed', svc('select public._ai_connector_action_claim(%s,%s)', [U['free'], aid2]) is None)
aid3 = svc("select public._ai_connector_action_new(%s,'github','GITHUB_CREATE_AN_ISSUE','{}','old')", [U['free']])
q("update ai_connector_actions set created_at = now() - interval '31 minutes' where id = %s", [aid3])
check('an action over 30 minutes old cannot be confirmed', svc('select public._ai_connector_action_claim(%s,%s)', [U['free'], aid3]) is None)
check('bad finish status refused', str(svc("select public._ai_connector_action_finish(%s,%s,'pending','')", [U['free'], aid2])).startswith('ERR'))
for i in range(20): svc("select public._ai_connector_action_new(%s,'github','GITHUB_CREATE_AN_ISSUE','{}','x')", [U['other']])
check('at most 20 actions waiting', str(svc("select public._ai_connector_action_new(%s,'github','GITHUB_CREATE_AN_ISSUE','{}','x')", [U['other']])).startswith('ERR'))
check('old pending ones lapse', q("select status from ai_connector_actions where id = %s", [aid3]) is not None)

# ---- every Composio app: names, logos, apps with no sign-in
X = str(uuid.uuid4())
q('insert into auth.users (id, is_anonymous, email) values (%s, false, %s)', [X, 'x@example.com'])
q("insert into public.profiles (user_id, display_name, username) values (%s, 'X', 'xx')", [X])
r = svc("select public._ai_connector_start(%s,'hubspot','HubSpot','https://logos.composio.dev/api/hubspot',false)", [X])
check('start keeps a catalog app pending with its name', r['ok'] and q("select status, app_name, app_logo from ai_connector_accounts where user_id = %s and toolkit = 'hubspot'", [X]) == ('pending', 'HubSpot', 'https://logos.composio.dev/api/hubspot'))
svc("select public._ai_connector_start(%s,'evil','A','javascript:alert(1)',false)", [X])
check('a logo that is not https is dropped', q("select app_logo from ai_connector_accounts where user_id = %s and toolkit = 'evil'", [X]) == (None,))
svc("select public._ai_connector_remove(%s,'evil')", [X])
r = svc("select public._ai_connector_start(%s,'hackernews','Hacker News',null,true)", [X])
check('an app with no sign-in is active at once', r['ok'] and q("select status, no_auth from ai_connector_accounts where user_id = %s and toolkit = 'hackernews'", [X]) == ('active', True))
check('it counts toward Free\'s 2', svc("select public._ai_connector_start(%s,'notion')", [X])['reason'] == 'limit')
o = svc('select public._ai_connectors_of(%s)', [X])
hn = [a for a in o['apps'] if a['toolkit'] == 'hackernews'][0]
check('of: name, no_auth and usable', hn['name'] == 'Hacker News' and hn['no_auth'] is True and hn['usable'] is True, hn)
svc('select public._ai_connector_sync(%s,%s)', [X, json.dumps([{'toolkit': 'hubspot', 'account_id': 'h1', 'status': 'active'}])])
check('a sync with Composio keeps the no-sign-in app', q("select status from ai_connector_accounts where user_id = %s and toolkit = 'hackernews'", [X]) == ('active',))
check('the sync keeps the app name', q("select status, app_name from ai_connector_accounts where user_id = %s and toolkit = 'hubspot'", [X]) == ('active', 'HubSpot'))
svc('select public._ai_connector_sync(%s,%s)', [X, '[]'])
check('a sync removes the Composio app that is gone, not the no-sign-in one', q("select count(*) from ai_connector_accounts where user_id = %s", [X]) == (1,))
check('the old two-argument start still works', svc("select public._ai_connector_start(%s,'gmail')", [U['lite']]) is not None)
with conn('authenticated', X) as c:
    check('people still cannot call start', str(call(c, f"select public._ai_connector_start('{X}','gmail','G',null,true)")).startswith('ERR'))

print(f'{passed} passed, {failed} failed')
