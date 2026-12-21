# Aurora AI: every model the server's keys reach (aurora-ai-models -> _ai_models_sync_save), on a local Postgres 16.
# Builds on the credit migrations exactly as test_ai_credits_db.py does.
import json, os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = HERE.parent / 'migrations'
FILES = ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql', '20261222120000_aurora_ai_models_sync.sql']
DSN = os.environ.get('PG_DSN', 'host=127.0.0.1 user=postgres password=local-preview-only dbname=')
NAME = 'ai_models_sync_test'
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

U = {k: str(uuid.uuid4()) for k in ['boss', 'free']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in U.items():
        c.execute('insert into auth.users (id, is_anonymous, email) values (%s, false, %s)', [v, f'{k}@example.com'])
        c.execute('insert into public.profiles (user_id, display_name, username) values (%s, %s, %s)', [v, k.title(), k])
    c.execute("insert into user_roles values (%s, 'admin')", [U['boss']])
    c.execute("update ai_models set enabled = true where id in ('haiku','opus','deepseek-free','gpt-5','deepseek-r1')")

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
def as_(who, sql, args=()):
    with conn('authenticated', U[who]) as c: return call(c, sql, args)
def q(sql, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as x:
        cur = x.execute(sql, args)
        return cur.fetchone() if cur.description else None
def listed():
    with conn('anon') as c: return {m['id']: m for m in call(c, 'select public.ai_models_list()')}
def save(provider, models, ok=True, has_key=True, error=None):
    return svc('select public._ai_models_sync_save(%s,%s,%s,%s,%s)', [provider, has_key, ok, error, json.dumps(models)])
def mm(id, pm, plan='free', credits=1, name=None):
    return {'id': id, 'name': name or pm, 'provider_model': pm, 'min_plan': plan, 'credits': credits, 'tagline': 'test', 'sort': 1000}

# ---- who may run it
for role, uid in [('anon', None), ('authenticated', U['boss'])]:
    with conn(role, uid) as c:
        for f in ["_ai_models_sync_save('anthropic',true,true,null,'[]')", '_ai_models_sync_claim(true)', '_ai_models_sync_done()']:
            check(f'{role} cannot call {f.split("(")[0]}', str(call(c, f'select public.{f}')).startswith('ERR'))
        check(f'{role} cannot read ai_model_providers', str(call(c, 'select count(*) from public.ai_model_providers')).startswith('ERR'))
check('non-admin cannot read provider status', str(as_('free', 'select public.ai_admin_model_providers()')).startswith('ERR'))
check('non-admin cannot set a plan', str(as_('free', "select public.ai_admin_set_model_plan('opus','free')")).startswith('ERR'))
check('admin reads provider status', isinstance(as_('boss', 'select public.ai_admin_model_providers()'), dict))

# ---- claiming a sync
check('first ping may sync', svc('select public._ai_models_sync_claim(false)') is True)
check('second ping waits', svc('select public._ai_models_sync_claim(false)') is False)
check('admin waits a minute too', svc('select public._ai_models_sync_claim(true)') is False)
svc('select public._ai_models_sync_done()')
check('fresh list: no ping sync', svc('select public._ai_models_sync_claim(false)') is False)
q("update ai_model_sync_state set started_at = now() - interval '2 minutes'")
check('admin may refresh after a minute', svc('select public._ai_models_sync_claim(true)') is True)
q("update ai_model_sync_state set started_at = now() - interval '13 hours', finished_at = now() - interval '13 hours'")
check('stale list: ping syncs', svc('select public._ai_models_sync_claim(false)') is True)

# ---- before any sync, the hand-made list shows as before
before = listed()
check('hand-made models listed', {'aether', 'haiku', 'opus', 'deepseek-free'} <= set(before), list(before))
check('source shown', before['opus']['source'] == 'manual')

# ---- a provider's list
r = save('anthropic', [mm('cl-claude-haiku-5-5', 'claude-haiku-5-5'), mm('cl-claude-sonnet-4-6', 'claude-sonnet-4-6', 'lite', 5, 'Claude Sonnet 4.6'),
                       mm('cl-claude-opus-4-8', 'claude-opus-4-8', 'pro', 20), mm('cl-claude-opus-4-8', 'claude-opus-4-8', 'pro', 20),
                       mm('BAD ID', 'x'), mm('cl-cheap', 'cheap', 'nope', 1), mm('cl-free-lots', 'lots', 'free', 5000)])
check('saved new ones only (dupes, bad rows and hand-made covered skipped)', r == {'saved': 2, 'switched_off': 0}, r)
L = listed()
check('new Claude models listed', 'cl-claude-sonnet-4-6' in L and 'cl-claude-opus-4-8' in L)
check('hand-made Haiku not doubled', 'cl-claude-haiku-5-5' not in L and 'haiku' in L)
check('plan and credits as sent', L['cl-claude-sonnet-4-6']['min_plan'] == 'lite' and L['cl-claude-sonnet-4-6']['credits'] == 5)
check('synced source', L['cl-claude-opus-4-8']['source'] == 'sync' and L['cl-claude-opus-4-8']['provider'] == 'anthropic')
check('provider model stays on the server', all('provider_model' not in m for m in L.values()))
check('hand-made first in the list', list(L).index('aether') < list(L).index('cl-claude-opus-4-8'))
check('provider status saved', q("select has_key, ok, models from ai_model_providers where provider = 'anthropic'") == (True, True, 4))

# ---- charging a synced model works like any other
ch = svc('select public.ai_credit_charge(%s,%s,%s)', [U['free'], 'cl-claude-opus-4-8', False])
check('Free user blocked from synced Opus', isinstance(ch, dict) and not ch['ok'] and ch['reason'] == 'model', ch)
ch = svc('select public.ai_credit_charge(%s,%s,%s)', [U['boss'], 'cl-claude-sonnet-4-6', False])
check('synced model charges and names its provider model', isinstance(ch, dict) and ch['ok'] and ch['provider'] == 'anthropic' and ch['provider_model'] == 'claude-sonnet-4-6', ch)

# ---- admin changes stick through later syncs
check('admin switches one off', as_('boss', "select public.ai_admin_set_model('cl-claude-opus-4-8', false)")['enabled'] is False)
check('admin sets credits', as_('boss', "select public.ai_admin_set_model('cl-claude-sonnet-4-6', null, 7)")['credits'] == 7)
check('admin sets plan', as_('boss', "select public.ai_admin_set_model_plan('cl-claude-sonnet-4-6', 'pro')")['min_plan'] == 'pro')
check('bad plan refused', str(as_('boss', "select public.ai_admin_set_model_plan('cl-claude-sonnet-4-6', 'gold')")).startswith('ERR'))
r = save('anthropic', [mm('cl-claude-sonnet-4-6', 'claude-sonnet-4-6', 'lite', 5, 'Claude Sonnet 4.6 (new name)'), mm('cl-claude-opus-4-8', 'claude-opus-4-8', 'pro', 20)])
L = listed()
check('admin off stays off', 'cl-claude-opus-4-8' not in L)
check('admin credits and plan kept, name updated', L['cl-claude-sonnet-4-6']['credits'] == 7 and L['cl-claude-sonnet-4-6']['min_plan'] == 'pro' and L['cl-claude-sonnet-4-6']['name'] == 'Claude Sonnet 4.6 (new name)', L.get('cl-claude-sonnet-4-6'))
check('admin switches it back on, sync keeps it on', as_('boss', "select public.ai_admin_set_model('cl-claude-opus-4-8', true)")['enabled'] is True)
save('anthropic', [mm('cl-claude-sonnet-4-6', 'claude-sonnet-4-6'), mm('cl-claude-opus-4-8', 'claude-opus-4-8', 'pro', 20)])
check('back on after sync', 'cl-claude-opus-4-8' in listed())

# ---- a model the provider stops listing goes off; a failed read changes nothing
r = save('anthropic', [mm('cl-claude-sonnet-4-6', 'claude-sonnet-4-6')])
check('dropped model switched off', r['switched_off'] == 1 and 'cl-claude-opus-4-8' not in listed(), r)
check('hand-made rows never switched off by a sync', 'opus' in listed() and 'haiku' in listed())
r = save('anthropic', [], ok=False, error='api.anthropic.com answered 500')
check('failed read keeps the list', 'cl-claude-sonnet-4-6' in listed() and r == {'saved': 0, 'switched_off': 0}, r)
check('failed read noted', q("select ok, error, models from ai_model_providers where provider = 'anthropic'") == (False, 'api.anthropic.com answered 500', 3))

# ---- a provider without a key: its models are hidden
save('openai', [], ok=False, has_key=False)
check('no OpenAI key: GPT-5 hidden', 'gpt-5' not in listed())
check('admin still sees it, marked without key', [m['has_key'] for m in as_('boss', 'select public.ai_admin_models()') if m['id'] == 'gpt-5'] == [False])
save('openai', [mm('oa-gpt-4-1', 'gpt-4.1', 'lite', 5)])
L = listed()
check('key added: GPT-5 and new ones back', 'gpt-5' in L and 'oa-gpt-4-1' in L)
check('Aurora models never hidden', 'aether' in L and 'krypton' in L)
check('one id per provider model (a clash for another provider is skipped)', save('xai', [mm('oa-gpt-4-1', 'grok-4', 'lite', 5)])['saved'] == 0 and q("select provider from ai_models where id = 'oa-gpt-4-1'")[0] == 'openai')
check('unknown provider refused', str(save('astria', [])).startswith('ERR'))

# ---- OpenRouter: the hand-made DeepSeek Free row covers its provider model
pm = q("select provider_model from ai_models where id = 'deepseek-free'")[0]
r = save('openrouter', [mm('or-ds', pm), mm('or-some-model-free', 'some/model:free')])
check('OpenRouter: covered one skipped', r['saved'] == 1 and 'or-ds' not in listed() and 'or-some-model-free' in listed(), r)

# ---- admin view
am = as_('boss', 'select public.ai_admin_models()')
check('admin list has source and usage', all({'source', 'has_key', 'used_30d'} <= set(m) for m in am))
check('admin sees usage of the charge above (admins are not charged)', [m['used_30d'] for m in am if m['id'] == 'cl-claude-sonnet-4-6'] == [0])
st = as_('boss', 'select public.ai_admin_model_providers()')
check('provider status lists each provider read', sorted(p['provider'] for p in st['providers']) == ['anthropic', 'openai', 'openrouter', 'xai'], st)

# ---- running the migration again keeps it all
with psycopg.connect(DSN + NAME, autocommit=True) as c: c.execute((M / FILES[-1]).read_text())
check('rerun keeps synced models', 'cl-claude-sonnet-4-6' in listed() and q("select admin_off from ai_models where id = 'cl-claude-opus-4-8'")[0] is False)

print(f'{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
