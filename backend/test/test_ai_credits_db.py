# Aurora AI 4.0 credits: plans, per-message charges and refunds, top-ups, payments, expiry and the admin tools.
# Runs on a local Postgres 16 with Supabase's roles stubbed. The Aurora AI functions this migration builds on
# (ai_my_uid, connect_banned, ai_blocks, ai_admin_log, _ai_admin, transactions) are copied here as they are live.
import json, os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
NEW = HERE.parent / 'migrations' / '20261222090000_aurora_ai_credits.sql'
APP = HERE.parent / 'migrations' / '20261222100000_aurora_ai_credits_app.sql'
ADMIN = HERE.parent / 'migrations' / '20261222110000_aurora_ai_credits_admin.sql'
DSN = os.environ.get('PG_DSN', 'host=127.0.0.1 user=postgres password=local-preview-only dbname=')
NAME = 'ai_credits_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else: failed += 1; print('FAIL', label, extra)

LIVE = """
alter table auth.users add column email text;
alter table auth.users add column if not exists created_at timestamptz not null default now();
create table public.transactions (id uuid primary key default gen_random_uuid(), reference text not null unique, payment_type text not null check (payment_type in ('tip','subscription','topup','ppv','group_verify','premium','gift','fundraiser')), buyer_id uuid, creator_id uuid, gross_kes numeric not null, platform_fee_kes numeric not null default 0, creator_net_kes numeric not null default 0, paystack_fee_kes numeric not null default 0, channel text, status text not null default 'pending', track_id uuid, raw jsonb, created_at timestamptz not null default now(), item text);
create function public.connect_banned(_uid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.user_bans where user_id = _uid and (expires_at is null or expires_at > now())) $$;
create or replace function public.ai_my_uid() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := auth.uid();
begin
  if _uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then return null; end if;
  if public.connect_banned(_uid) then return null; end if;
  return _uid;
end $$;
create table public.ai_blocks (user_id uuid primary key references auth.users(id) on delete cascade, reason text not null default '', until timestamptz, by_admin uuid, created_at timestamptz not null default now());
alter table public.ai_blocks enable row level security;
revoke all on public.ai_blocks from public, anon, authenticated;
create table public.ai_admin_log (id bigint generated always as identity primary key, admin_id uuid, action text not null, target uuid, detail jsonb not null default '{}'::jsonb, at timestamptz not null default now());
alter table public.ai_admin_log enable row level security;
revoke all on public.ai_admin_log from public, anon, authenticated;
create or replace function public._ai_admin() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := auth.uid();
begin
  if _uid is null or not public.has_role(_uid, 'admin') then raise exception 'Admins only' using errcode = '42501'; end if;
  return _uid;
end $$;
revoke all on function public._ai_admin() from public, anon, authenticated;
"""

with psycopg.connect(DSN + 'postgres', autocommit=True) as c:
    for r in ['anon', 'authenticated', 'service_role']:
        if not c.execute('select 1 from pg_roles where rolname = %s', [r]).fetchone(): c.execute(f'create role {r} nologin')
    c.execute(f'drop database if exists {NAME} with (force)')
    c.execute(f"create database {NAME} encoding 'UTF8' template template0 locale 'C.UTF-8'")
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute((HERE / 'base.sql').read_text()); c.execute(LIVE)
    c.execute('grant usage on schema public, auth, extensions to service_role')
    c.execute(NEW.read_text()); c.execute(NEW.read_text())  # twice is fine
    c.execute(APP.read_text()); c.execute(APP.read_text())
    c.execute(ADMIN.read_text()); c.execute(ADMIN.read_text())

U = {k: str(uuid.uuid4()) for k in ['free', 'lite', 'pro', 'zero', 'blocked', 'banned', 'guest', 'boss', 'other']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in U.items():
        c.execute('insert into auth.users (id, is_anonymous, email) values (%s, %s, %s)', [v, k == 'guest', f'{k}@example.com'])
        c.execute('insert into public.profiles (user_id, display_name, username) values (%s, %s, %s)', [v, k.title(), k])
    c.execute("insert into user_bans values (%s, now() + interval '1 day')", [U['banned']])
    c.execute("insert into user_roles values (%s, 'admin')", [U['boss']])
    c.execute("insert into ai_blocks (user_id, reason) values (%s, 'spam')", [U['blocked']])
    c.execute("update ai_models set enabled = true where id in ('opus','sonnet','fable')")

def conn(role, uid=None, anon=False):
    c = psycopg.connect(DSN + NAME, autocommit=True)
    c.execute(f'set role {role}')
    if uid: c.execute("select set_config('request.jwt.claims', %s, false)", [f'{{"sub":"{uid}","is_anonymous":{str(anon).lower()}}}'])
    return c
def call(c, sql, args=()):
    try: return c.execute(sql, args).fetchone()[0]
    except psycopg.Error as e: return f'ERR {e.diag.message_primary}'
def svc(sql, args=()):
    with conn('service_role') as c: return call(c, sql, args)
def su(sql, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as x: return x.execute(sql, args).fetchone() if 'select' in sql.lower()[:10] else x.execute(sql, args)
def q(sql, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as x: return x.execute(sql, args).fetchone()[0]
def charge(who, model, long=False): return svc('select public.ai_credit_charge(%s,%s,%s)', [U[who] if who in U else who, model, long])
def refund(tx): return svc('select public.ai_credit_refund(%s)', [tx])
def mine(who):
    with conn('authenticated', U[who]) as c: return call(c, 'select public.ai_my_account()')
def buy(who, kind, plan=None, kes=None, gross=None):
    p = svc('select public.ai_payment_create(%s,%s,%s,%s)', [U[who], kind, plan, kes])
    if isinstance(p, str): return p, None
    return p, svc('select public._ai_payment_paid(%s,%s,%s,%s,%s)', [p['reference'], gross if gross is not None else p['amount_kes'], 'mobile_money', 5, json.dumps({'id': 1})])

# ---- what anyone may see, and what is closed
with conn('anon') as c:
    plans = call(c, 'select public.ai_credit_plans_list()')
    check('five plans in order', [p['plan'] for p in plans] == ['free', 'lite', 'pro', 'ultra', 'max'], plans)
    check('prices', [p['price_kes'] for p in plans] == [0, 299, 799, 1999, 4999])
    check('credits', [p['monthly_credits'] for p in plans] == [0, 3000, 10000, 30000, 80000] and plans[0]['daily_credits'] == 50)
    check('pro is most popular', [p['plan'] for p in plans if p['popular']] == ['pro'])
    models = call(c, 'select public.ai_models_list()')
    ids = [m['id'] for m in models]
    check('switched-on models listed', 'aether' in ids and 'opus' in ids and 'gpt-5' not in ids, ids)
    check('provider model names stay on the server', all('provider_model' not in m for m in models))
    for t in ['ai_accounts', 'ai_payments', 'ai_credit_transactions', 'ai_models', 'ai_credit_plans']:
        check(f'anon cannot read {t}', str(call(c, f'select count(*) from public.{t}')).startswith('ERR'))
    check('anon has no account', call(c, 'select public.ai_my_account()') is None or str(call(c, 'select public.ai_my_account()')).startswith('ERR'))
    for f in ["ai_credit_charge('%s','aether',false)" % U['free'], 'ai_credit_refund(1)', "ai_payment_create('%s','topup',null,100)" % U['free'],
              "_ai_payment_paid('aai_00000000000000000000000000000000',1,'x',0,'{}')", 'ai_credits_maintenance()']:
        check(f'anon cannot call {f.split("(")[0]}', str(call(c, f'select public.{f}')).startswith('ERR'))
with conn('authenticated', U['free']) as c:
    for t in ['ai_accounts', 'ai_payments', 'ai_credit_transactions']:
        check(f'member cannot read {t}', str(call(c, f'select count(*) from public.{t}')).startswith('ERR'))
    check('member cannot charge', str(call(c, "select public.ai_credit_charge(%s,'aether',false)", [U['other']])).startswith('ERR'))
    check('member cannot refund', str(call(c, 'select public.ai_credit_refund(1)')).startswith('ERR'))
    check('member cannot mark a payment paid', str(call(c, "select public._ai_payment_paid('aai_00000000000000000000000000000000',1,'x',0,'{}')")).startswith('ERR'))
    check('member cannot use admin tools', str(call(c, 'select public.ai_admin_credit_stats()')).startswith('ERR'))
    check('member cannot add credits', str(call(c, 'select public.ai_admin_add_credits(%s, 1000)', [U['free']])).startswith('ERR'))

# ---- Free: 50 a day, cheap models only
a = mine('free')
check('new member is on Free with 50 credits', a['plan'] == 'free' and a['available'] == 50 and a['period_credits'] == 50, a)
r = charge('free', 'opus')
check('Free user blocked from Opus', r['ok'] is False and r['reason'] == 'model' and r['needs'] == 'pro', r)
r = charge('free', 'sonnet')
check('Free user blocked from Sonnet (needs Lite)', r['reason'] == 'model' and r['needs'] == 'lite', r)
check('a blocked model costs nothing', mine('free')['available'] == 50)
r = charge('free', 'aether')
check('cheap model costs 1', r['ok'] and r['cost'] == 1 and r['available'] == 49, r)
check('server gets the provider', r['provider'] == 'aurora' and r['kind'] == 'chat')
r = charge('free', 'aether', True)
check('long chat costs double', r['ok'] and r['cost'] == 2 and r['available'] == 47, r)
tx = r['tx']
r = refund(tx)
check('refund gives it back', r['ok'] and r['refunded'] == 2 and r['available'] == 49, r)
check('refund only once', refund(tx).get('duplicate') is True and mine('free')['available'] == 49)
check('refund of something unknown', refund(999999)['ok'] is False)
check('refund log', q("select count(*) from ai_credit_transactions where kind='refund' and user_id=%s", [U['free']]) == 1)
r = charge('free', 'aurora-image')
check('image costs 30', r['ok'] and r['cost'] == 30 and r['available'] == 19, r)
check('unknown model refused', charge('free', 'nope')['reason'] == 'bad')
check('switched-off model refused', charge('free', 'haiku')['reason'] == 'bad')

# ---- 0 credits
mine('zero'); su("update ai_accounts set daily_credits_used = 50 where user_id = %s", [U['zero']])
r = charge('zero', 'aether')
check('user with 0 credits blocked', r['ok'] is False and r['reason'] == 'credits' and r['available'] == 0, r)
check('nothing logged for a refused charge', q("select count(*) from ai_credit_transactions where user_id=%s", [U['zero']]) == 0)
# the next day Free comes back
su("update ai_accounts set daily_reset_date = daily_reset_date - 1 where user_id = %s", [U['zero']])
check('Free resets the next day', charge('zero', 'aether')['available'] == 49)

# ---- top-ups
p, r = buy('zero', 'topup', kes=150)
check('top-up must be in hundreds', isinstance(p, str) and 'hundreds' in p, p)
p, r = buy('zero', 'topup', kes=50)
check('top-up at least KSh 100', isinstance(p, str))
p, r = buy('zero', 'topup', kes=100)
check('KSh 100 gives 1,000 credits', p['credits'] == 1000 and r['status'] == 'success' and r['topup_credits'] == 1000, r)
su("update ai_accounts set daily_credits_used = 49 where user_id = %s", [U['zero']])
r = charge('zero', 'aurora-image')
check('daily credits first, then top-up', r['ok'] and r['plan_left'] == 0 and r['topup_credits'] == 971, r)
t = q("select row_to_json(t) from ai_credit_transactions t where user_id=%s and kind='charge' order by id desc limit 1", [U['zero']])
check('charge split logged', t['from_plan'] == -1 and t['from_topup'] == -29 and t['amount'] == -30, t)
r = refund(t['id'])
check('refund puts both parts back', r['topup_credits'] == 1000 and r['plan_left'] == 1, r)
check('top-up receipt in Primegram transactions', q("select count(*) from transactions where buyer_id=%s and item like 'Aurora AI credits%%'", [U['zero']]) == 1)

# ---- paying for Lite, Sonnet costs 5
p, r = buy('lite', 'plan', plan='free')
check('Free is not for sale', isinstance(p, str))
p, r = buy('lite', 'plan', plan='lite', gross=200)
check('underpaying fails', r['status'] == 'failed' and mine('lite')['plan'] == 'free', r)
p, r = buy('lite', 'plan', plan='lite')
check('paid Lite', r['status'] == 'success' and r['plan'] == 'lite' and r['credits_balance'] == 3000, r)
again = svc('select public._ai_payment_paid(%s,%s,%s,%s,%s)', [p['reference'], 299, 'card', 5, '{}'])
check('the same payment never counts twice', again['duplicate'] is True and mine('lite')['credits_balance'] == 3000, again)
check('one receipt per payment', q('select count(*) from transactions where reference=%s', [p['reference']]) == 1)
r = charge('lite', 'sonnet')
check('Lite user charged 5 credits for Sonnet', r['ok'] and r['cost'] == 5 and r['credits_balance'] == 2995, r)
check('Lite user still blocked from Opus', charge('lite', 'opus')['needs'] == 'pro')
a = mine('lite')
check('Lite lasts 30 days', 29 < (json_ts := (q("select extract(epoch from subscription_end_date - now())/86400 from ai_accounts where user_id=%s", [U['lite']]))) <= 30, json_ts)
check('status active', a['subscription_status'] == 'active')

# paying again for the same plan adds 30 days and keeps this month's credits
p, r = buy('lite', 'plan', plan='lite')
d = q("select extract(epoch from subscription_end_date - now())/86400 from ai_accounts where user_id=%s", [U['lite']])
check('renewing early adds 30 days', 59 < d <= 60 and r['credits_balance'] == 2995, (d, r))
# 30 days on, credits refill to 3,000 and don't roll over
su("update ai_accounts set next_credit_reset = now() - interval '1 minute' where user_id = %s", [U['lite']])
a = mine('lite')
check('monthly refill', a['credits_balance'] == 3000 and a['plan'] == 'lite', a)
check('refill logged', q("select count(*) from ai_credit_transactions where user_id=%s and kind='reset'", [U['lite']]) == 1)

# upgrade to Pro: fresh 30 days, Pro's credits
p, r = buy('lite', 'plan', plan='pro')
check('upgrade to Pro', r['plan'] == 'pro' and r['credits_balance'] == 10000, r)
check('Pro user can use Opus at 20', charge('lite', 'opus')['cost'] == 20)
check('Pro user blocked from Fable (Ultra)', charge('lite', 'fable')['needs'] == 'ultra')

# ---- a plan that isn't paid again falls back to Free; top-ups stay
p, r = buy('pro', 'plan', plan='pro'); buy('pro', 'topup', kes=200)
su("update ai_accounts set subscription_end_date = now() - interval '1 minute' where user_id = %s", [U['pro']])
a = mine('pro')
check('expired plan back to Free', a['plan'] == 'free' and a['subscription_status'] == 'expired' and a['credits_balance'] == 0, a)
check('top-up credits never expire', a['topup_credits'] == 2000)
check('expiry logged', q("select count(*) from ai_credit_transactions where user_id=%s and kind='expire'", [U['pro']]) == 1)
check('expired user blocked from Opus again', charge('pro', 'opus')['reason'] == 'model')
# maintenance does the same for people who don't open the app
p, r = buy('other', 'plan', plan='ultra')
su("update ai_accounts set subscription_end_date = now() - interval '1 minute' where user_id = %s", [U['other']])
m = svc('select public.ai_credits_maintenance()')
check('maintenance downgrades', m['accounts'] >= 1 and q('select plan from ai_accounts where user_id=%s', [U['other']]) == 'free', m)
pend = svc('select public.ai_payment_create(%s,%s,%s,%s)', [U['other'], 'topup', None, 100])
su("update ai_payments set created_at = now() - interval '2 days' where reference = %s", [pend['reference']])
svc('select public.ai_credits_maintenance()')
check('unfinished payments marked abandoned', q('select status from ai_payments where reference=%s', [pend['reference']]) == 'abandoned')
f = svc("select public._ai_payment_failed(%s, 'declined')", [svc('select public.ai_payment_create(%s,%s,%s,%s)', [U['other'], 'topup', None, 100])['reference']])
check('failed payment recorded', f['status'] == 'failed')

# ---- who may not ask
check('blocked person refused', charge('blocked', 'aether')['reason'] == 'blocked')
check('banned person refused', charge('banned', 'aether')['reason'] == 'signin')
check('anonymous account refused', charge('guest', 'aether')['reason'] == 'signin')
check('no person refused', charge(str(uuid.uuid4()), 'aether')['reason'] == 'signin')
with conn('authenticated', U['banned']) as c: check('banned has no account view', call(c, 'select public.ai_my_account()') is None)
with conn('authenticated', U['guest'], anon=True) as c: check('anonymous has no account view', call(c, 'select public.ai_my_account()') is None)
check('blocked shown to them', mine('blocked')['blocked'] is True)

# ---- going too fast
fresh = str(uuid.uuid4()); su('insert into auth.users (id) values (%s)', [fresh]); U['fast'] = fresh
for _ in range(10): charge('fast', 'aether')
check('11th message in a minute refused', charge('fast', 'aether')['reason'] == 'fast')
check('nothing taken for it', mine('fast')['available'] == 40)

# ---- payment limits
for _ in range(5): svc('select public.ai_payment_create(%s,%s,%s,%s)', [U['free'], 'topup', None, 100])
check('at most 5 payments waiting', 'Too many' in str(svc('select public.ai_payment_create(%s,%s,%s,%s)', [U['free'], 'topup', None, 100])))

# ---- history is your own
with conn('authenticated', U['zero']) as c:
    pays = call(c, 'select public.ai_my_payments()'); hist = call(c, 'select public.ai_my_credit_history()')
check('own payments only', len(pays) == 1 and all(x['kind'] == 'topup' for x in pays), pays)
check('own credit history', len(hist) >= 4 and all('user_id' not in x for x in hist))

# ---- admins
r = charge('boss', 'fable', True)
check('admin can use any model without spending', r['ok'] and r['cost'] == 0 and r['plan'] == 'max', r)
with conn('authenticated', U['boss']) as c:
    s = call(c, 'select public.ai_admin_credit_stats()')
    check('revenue counts paid payments', s['revenue_all'] == 299 * 2 + 799 * 2 + 1999 + 100 + 200, s)
    check('credits by model', s['credits_by_model_30d'].get('sonnet') == 5 and s['credits_by_model_30d'].get('opus') == 20, s['credits_by_model_30d'])
    check('refunds subtracted from usage', s['credits_by_model_30d'].get('aether', 0) >= 1)
    check('users by plan', s['users_by_plan'].get('pro') == 1, s['users_by_plan'])
    users = call(c, "select public.ai_admin_credit_users('pro')")
    check('users on a plan', [x['user_id'] for x in users] == [U['lite']], users)
    users = call(c, "select public.ai_admin_credit_users(null, 'zero@')")
    check('search by email', len(users) == 1 and users[0]['topup_credits'] == 1000, users)
    r = call(c, 'select public.ai_admin_add_credits(%s, 500, %s)', [U['zero'], 'thanks'])
    check('admin adds credits', r['topup_credits'] == 1500, r)
    r = call(c, 'select public.ai_admin_add_credits(%s, -5000)', [U['zero']])
    check('taking away stops at 0', r['topup_credits'] == 0, r)
    r = call(c, "select public.ai_admin_set_credit_plan(%s, 'ultra', 7)", [U['free']])
    check('admin gives a plan', r['plan'] == 'ultra' and r['credits_balance'] == 30000, r)
    check('given plan unlocks Fable', charge('free', 'fable')['cost'] == 50)
    r = call(c, "select public.ai_admin_set_credit_plan(%s, 'free')", [U['free']])
    check('admin takes it away', r['plan'] == 'free' and r['credits_balance'] == 0, r)
    r = call(c, "select public.ai_admin_set_model('haiku', true, 2)")
    check('admin switches a model on', r['enabled'] is True and r['credits'] == 2)
    check('admin actions logged', q("select count(*) from ai_admin_log where action in ('credits_added','credit_plan_set','model_set')") == 5)
    # what the admin screen reads (step 5)
    s = call(c, 'select public.ai_admin_credit_stats()')
    check('everyone counted by plan, Free included', sum(s['users_by_plan'].values()) == s['members'] and s['users_by_plan'].get('free', 0) >= 1, s['users_by_plan'])
    check('revenue split by plan', s['revenue_by_plan_30d'].get('lite') == 299 * 2 and s['revenue_plans_30d'] + s['revenue_topups_30d'] == s['revenue_30d'], s)
    check('blocked members counted', s['blocked'] == 1, s)
    check('messages today counted', s['messages_24h'] >= 3 and s['active_24h'] >= 2, s)
    users = call(c, "select public.ai_admin_credit_users(null, 'zero@')")
    z = users[0]
    check('member row has use, payments and block', z['paid_kes'] == 100 and z['used_30d'] >= 1 and z['blocked'] is False and 'avatar' in z, z)
    check('member row says what they can spend', z['available'] == mine('zero')['available'], (z, mine('zero')))
    b = call(c, "select public.ai_admin_credit_users(null, 'blocked@')")[0]
    check('blocked member shows the reason', b['blocked'] is True and b['blocked_note'] == 'spam', b)
    check('search by id', len(call(c, "select public.ai_admin_credit_users(null, %s)", [U['pro']])) == 1)
    frees = call(c, "select public.ai_admin_credit_users('free', '', 200)")
    check('Free filter includes people with no account yet', U['other'] in [x['user_id'] for x in frees] and U['lite'] not in [x['user_id'] for x in frees])
    check('guests left out', U['guest'] not in [x['user_id'] for x in call(c, "select public.ai_admin_credit_users(null, '', 200)")])
    h = call(c, 'select public.ai_admin_credit_history(%s)', [U['zero']])
    check("a member's credit history", any(x['kind'] == 'admin' and x['amount'] == 500 for x in h), h)
    pays = call(c, 'select public.ai_admin_credit_payments(100)')
    check('payments list plans and top-ups', {x['kind'] for x in pays} == {'plan', 'topup'} and all('name' in x for x in pays), pays[:2])
    check('payments filter by status', all(x['status'] == 'paid' for x in call(c, "select public.ai_admin_credit_payments(100, 'paid')")))
    ms = call(c, 'select public.ai_admin_models()')
    check('admin sees every model, switched off too', any(m['id'] == 'gpt-5' and m['enabled'] is False for m in ms) and any(m['id'] == 'sonnet' and m['used_30d'] >= 5 for m in ms), ms[:3])
with conn('authenticated', U['free']) as c:
    for f in ["ai_admin_credit_users()", "ai_admin_credit_history('%s')" % U['zero'], 'ai_admin_credit_payments()', 'ai_admin_models()']:
        check(f'member cannot call {f.split("(")[0]}', str(call(c, f'select public.{f}')).startswith('ERR'))
with conn('anon') as c:
    check('anon cannot list models for admins', str(call(c, 'select public.ai_admin_models()')).startswith('ERR'))
    check('helpers are closed', str(call(c, 'select public._ai_plan_now(a) from public.ai_accounts a limit 1')).startswith('ERR'))
check('switched-on model works', charge('pro', 'haiku')['cost'] == 2)

# ---- the app's own charges (Aether-V1 through Primegram's Aurora, and Aurora Image)
fresh2 = str(uuid.uuid4()); su('insert into auth.users (id) values (%s)', [fresh2]); U['app'] = fresh2
with conn('authenticated', U['app']) as c:
    r = call(c, "select public.ai_credit_charge_mine('aether', true)")
    check('app charges Aether-V1, long chats double', r['ok'] and r['cost'] == 2 and r['available'] == 48, r)
    r2 = call(c, "select public.ai_credit_charge_mine('aurora-image')")
    check('app charges an image 30', r2['ok'] and r2['cost'] == 30 and r2['available'] == 18, r2)
    check('app cannot charge a paid model itself', call(c, "select public.ai_credit_charge_mine('opus')")['reason'] == 'bad')
    check('app cannot charge Krypton itself (the server does)', call(c, "select public.ai_credit_charge_mine('krypton')")['reason'] == 'bad')
    back = call(c, 'select public.ai_credit_refund_mine(%s)', [r2['tx']])
    check('app gives an image charge back', back['ok'] and back['available'] == 48, back)
    check('only once', call(c, 'select public.ai_credit_refund_mine(%s)', [r2['tx']]).get('duplicate') is True)
    other_tx = q("select id from ai_credit_transactions where kind='charge' and user_id=%s and model='sonnet' limit 1", [U['lite']])
    check("cannot refund someone else's charge", call(c, 'select public.ai_credit_refund_mine(%s)', [other_tx])['reason'] == 'unknown')
su("update ai_credit_transactions set at = at - interval '10 minutes' where id = %s", [r['tx']])
with conn('authenticated', U['app']) as c:
    check('cannot refund an old charge', call(c, 'select public.ai_credit_refund_mine(%s)', [r['tx']])['reason'] == 'unknown')
with conn('authenticated', U['lite']) as c:
    t = call(c, "select public.ai_credit_charge_mine('aether')")['tx']
with conn('authenticated', U['app']) as c:
    check("cannot refund another person's Aether charge", call(c, 'select public.ai_credit_refund_mine(%s)', [t])['reason'] == 'unknown')
with conn('anon') as c:
    check('anon cannot charge itself', str(call(c, "select public.ai_credit_charge_mine('aether')")).startswith('ERR'))
with conn('authenticated', U['banned']) as c:
    check('banned cannot charge itself', call(c, "select public.ai_credit_charge_mine('aether')")['reason'] == 'signin')
with conn('authenticated', U['zero']) as c:
    su("update ai_accounts set daily_credits_used = 50, topup_credits = 0 where user_id = %s", [U['zero']])
    check('app charge with no credits refused', call(c, "select public.ai_credit_charge_mine('aether')")['reason'] == 'credits')

# ---- running the migration again keeps admins' changes
with psycopg.connect(DSN + NAME, autocommit=True) as c: c.execute(NEW.read_text())
check('model changes kept', q("select credits from ai_models where id='haiku'") == 2 and q("select enabled from ai_models where id='haiku'") is True)
check('accounts kept', q('select topup_credits from ai_accounts where user_id=%s', [U['pro']]) == 2000)

print(f'{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
