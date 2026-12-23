# Aurora AI: the picker's chosen models (featured) and their health checks, on a local Postgres 16.
import json, os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = HERE.parent / 'migrations'
FILES = ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql',
         '20261222120000_aurora_ai_models_sync.sql', '20261223100000_aurora_ai_featured_models.sql']
DSN = os.environ.get('PG_DSN', 'host=127.0.0.1 user=postgres password=local-preview-only dbname=')
NAME = 'ai_featured_test'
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
    for f in FILES[:-1]: c.execute((M / f).read_text())
    # a few synced rows as they are live, so the pick has something to find
    c.execute("""insert into ai_models (id, name, provider, provider_model, kind, min_plan, credits, enabled, sort, tagline, source) values
      ('or-meta-llama-llama-4-maverick','Meta: Llama 4 Maverick','openrouter','meta-llama/llama-4-maverick','chat','lite',1,true,1100,'x','sync'),
      ('oa-gpt-5-5','GPT-5.5','openai','gpt-5.5','chat','pro',20,true,1200,'x','sync'),
      ('or-openai-gpt-5-5-pro','OpenAI: GPT-5.5 Pro','openrouter','openai/gpt-5.5-pro','chat','ultra',50,true,1300,'x','sync'),
      ('or-mistralai-mistral-large-4-0','Mistral Large 4','openrouter','mistralai/mistral-large-4-0','chat','lite',5,false,1100,'x','sync')""")
    c.execute((M / FILES[-1]).read_text()); c.execute((M / FILES[-1]).read_text())  # twice is fine
U = {k: str(uuid.uuid4()) for k in ['boss', 'free']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in U.items():
        c.execute('insert into auth.users (id, is_anonymous, email) values (%s, false, %s)', [v, f'{k}@example.com'])
        c.execute('insert into public.profiles (user_id, display_name, username) values (%s, %s, %s)', [v, k.title(), k])
    c.execute("insert into user_roles values (%s, 'admin')", [U['boss']])
def conn(role, uid=None):
    c = psycopg.connect(DSN + NAME, autocommit=True); c.execute(f'set role {role}')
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
        cur = x.execute(sql, args); return cur.fetchone() if cur.description else None
def listed():
    with conn('anon') as c: return call(c, 'select public.ai_models_list()')

L = listed()
feat = [m for m in L if m['featured'] is not None]
check('featured come first, in order', [m['featured'] for m in L[:len(feat)]] == sorted(m['featured'] for m in feat), [m['featured'] for m in L[:12]])
check('names as asked', [m['name'] for m in feat][:4] == ['Aurora Fast', 'Llama', 'DeepSeek V', 'Gemini Flash'], [m['name'] for m in feat][:6])
by = {m['id']: m for m in L}
check('Aurora Fast free at 1', by['krypton']['min_plan'] == 'free' and by['krypton']['credits'] == 1)
check('Llama made free, kept as a pick', by['or-meta-llama-llama-4-maverick']['min_plan'] == 'free' and q("select source from ai_models where id='or-meta-llama-llama-4-maverick'")[0] == 'manual')
check('GPT Lite at 5, GPT Pro Pro at 50', by['oa-gpt-5-5']['min_plan'] == 'lite' and by['oa-gpt-5-5']['credits'] == 5 and by['or-openai-gpt-5-5-pro']['min_plan'] == 'pro' and by['or-openai-gpt-5-5-pro']['credits'] == 50)
check('a pick that was off is switched on', 'or-mistralai-mistral-large-4-0' in by)
check('Opus Pro at 20, Sonnet Lite at 5', by['opus']['min_plan'] == 'pro' and by['opus']['credits'] == 20 and by['sonnet']['min_plan'] == 'lite')
check('makers for logos', by['or-meta-llama-llama-4-maverick']['maker'] == 'meta-llama' and by['opus']['maker'] == 'anthropic' and by['aether']['maker'] == 'aurora')
check('provider model still private', all('provider_model' not in m for m in L))
check('others not featured', by['obsidian']['featured'] is None)
check('nothing down yet', not any(m['down'] for m in L))
# a later sync doesn't rename a pick
r = svc('select public._ai_models_sync_save(%s,%s,%s,%s,%s)', ['openai', True, True, None, json.dumps([{'id': 'oa-gpt-5-5', 'name': 'GPT-5.5', 'provider_model': 'gpt-5.5', 'min_plan': 'pro', 'credits': 20, 'tagline': 'x', 'sort': 1200}])])
check('sync keeps the pick as named', listed() and {m['id']: m for m in listed()}['oa-gpt-5-5']['name'] == 'GPT' and {m['id']: m for m in listed()}['oa-gpt-5-5']['credits'] == 5, r)
# health
for role, uid in [('anon', None), ('authenticated', U['boss'])]:
    with conn(role, uid) as c:
        check(f'{role} cannot save health', str(call(c, "select public._ai_model_health_save('[]')")).startswith('ERR'))
        check(f'{role} cannot claim a test', str(call(c, 'select public._ai_model_health_claim(true)')).startswith('ERR'))
check('first test may start', svc('select public._ai_model_health_claim(false)') is True)
check('second waits 6 hours', svc('select public._ai_model_health_claim(false)') is False)
check('admin waits a minute', svc('select public._ai_model_health_claim(true)') is False)
n = svc('select public._ai_model_health_save(%s)', [json.dumps([{'id': 'opus', 'ok': False, 'ms': 900, 'error': 'anthropic: answered 401'}, {'id': 'aether', 'ok': True, 'ms': 1200}, {'id': 'nope', 'ok': True}])])
check('saves known models only', n == 2, n)
L = {m['id']: m for m in listed()}
check('failed model marked down', L['opus']['down'] is True and L['aether']['down'] is False)
q("update ai_model_health set tested_at = now() - interval '2 days' where model_id = 'opus'")
check('an old failure no longer shows', {m['id']: m for m in listed()}['opus']['down'] is False)
h = as_('boss', 'select public.ai_admin_model_health()')
check('admin sees each pick with its test', isinstance(h, dict) and any(m['id'] == 'aether' and m['ok'] for m in h['models']), str(h)[:200])
check('non-admin cannot', str(as_('free', 'select public.ai_admin_model_health()')).startswith('ERR'))
print(f'{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
