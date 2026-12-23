# Aurora AI: Create image, Create video, Create music (ai_media_models, ai_media_jobs, _ai_media_charge), on a local
# Postgres 16. Builds on the credit migrations as test_ai_credits_db.py does. Uses the psql command, no Python packages.
#   PG_HOST=/tmp PG_PORT=5544 python3 backend/test/test_ai_media_db.py
import json, os, pathlib, subprocess, uuid
HERE = pathlib.Path(__file__).resolve().parent
M = HERE.parent / 'migrations'
FILES = ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql',
         '20261222120000_aurora_ai_models_sync.sql', '20261223130000_aurora_ai_media.sql']
HOST, PORT, USER = os.environ.get('PG_HOST', '/tmp'), os.environ.get('PG_PORT', '5544'), os.environ.get('PG_USER', 'postgres')
NAME = 'ai_media_test'
passed = failed = 0
def check(label, ok, extra=''):
    global passed, failed
    if ok: passed += 1
    else: failed += 1; print('FAIL', label, extra)

def psql(sql, db=NAME, role=None, uid=None):
    pre = ''
    if role: pre += f'set role {role};\n'
    if uid: pre += "select set_config('request.jwt.claims', '{\"sub\":\"%s\",\"is_anonymous\":false}', false) \\g /dev/null\n" % uid
    r = subprocess.run(['psql', '-h', HOST, '-p', PORT, '-U', USER, '-d', db, '-At', '-q', '-v', 'ON_ERROR_STOP=1'], input=pre + sql, capture_output=True, text=True)
    if r.returncode: return 'ERR ' + (r.stderr.strip().splitlines() or [''])[-1]
    out = [l for l in r.stdout.splitlines() if l.strip()]
    return out[-1] if out else ''
def j(sql, **k):
    v = psql(sql, **k)
    try: return json.loads(v)
    except Exception: return v

psql(f'drop database if exists {NAME} with (force)', db='postgres')
psql(f"create database {NAME} encoding 'UTF8' template template0", db='postgres')
for r in ['anon', 'authenticated', 'service_role']:
    psql(f"do $$ begin if not exists (select 1 from pg_roles where rolname = '{r}') then create role {r} nologin; end if; end $$", db='postgres')
check('base', psql((HERE / 'base.sql').read_text()) != 'ERR', psql('select 1'))
psql((HERE / 'live_stub.sql').read_text())
psql('grant usage on schema public, auth, extensions to service_role; grant usage on schema public to anon, authenticated;')
psql('create schema if not exists storage; create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);')
for f in FILES:
    r = psql((M / f).read_text())
    check(f'migration {f}', not r.startswith('ERR'), r)
check('media migration runs twice', not psql((M / FILES[-1]).read_text()).startswith('ERR'))

U = {k: str(uuid.uuid4()) for k in ['boss', 'free', 'lite', 'pro', 'broke']}
for k, v in U.items():
    psql(f"insert into auth.users (id, is_anonymous, email) values ('{v}', false, '{k}@example.com')")
    psql(f"insert into public.profiles (user_id, display_name, username) values ('{v}', '{k.title()}', '{k}')")
psql(f"insert into user_roles values ('{U['boss']}', 'admin')")
for k, plan, bal in [('lite', 'lite', 3000), ('pro', 'pro', 10000), ('broke', 'pro', 100)]:
    psql(f"insert into ai_accounts (user_id, plan, subscription_status, subscription_end_date, next_credit_reset, credits_balance) values "
         f"('{U[k]}', '{plan}', 'active', now() + interval '20 days', now() + interval '20 days', {bal})")
charge = lambda who, model: j(f"select public._ai_media_charge('{U[who]}', '{model}')", role='service_role')
available = lambda who: j(f"select public._ai_account_json(public._ai_account('{U[who]}'))")['available']

# ---- closed to the API
for role, uid in [('anon', None), ('authenticated', U['free'])]:
    check(f'{role} cannot read ai_media_models', psql('select count(*) from public.ai_media_models', role=role, uid=uid).startswith('ERR'))
    check(f'{role} cannot read ai_media_jobs', psql('select count(*) from public.ai_media_jobs', role=role, uid=uid).startswith('ERR'))
    check(f'{role} cannot charge', psql(f"select public._ai_media_charge('{U['free']}', 'muse-image-2')", role=role, uid=uid).startswith('ERR'))
check('bucket is private', psql("select public from storage.buckets where id = 'aurora-ai-media'") == 'f')

# ---- Java Prime's lists, in his order, with his plans
want = {
  'video': [('Grok Imagine Lite', 'lite'), ('Veo Lite', 'lite'), ('Gemini Omni Flash', 'lite'), ('Seedance Mini', 'lite'), ('Wan 3.0', 'lite'),
            ('Hailuo Max', 'lite'), ('Grok Imagine', 'lite'), ('Muse Video 2', 'lite'), ('Hailuo 3', 'pro'), ('Seedance 2.0', 'pro'), ('Veo Fast', 'pro'),
            ('Runway Gen-4.5', 'pro'), ('FLUX Video', 'pro'), ('Seedance 2.5', 'pro'), ('Veo 3.1', 'pro'), ('Astria Video', 'pro')],
  'image': [('Muse Image 2', 'free'), ('FLUX', 'free'), ('Seedream', 'lite'), ('Grok Imagine', 'lite'), ('Ideogram', 'lite'), ('Nano Banana', 'lite'),
            ('GPT Image', 'pro'), ('Nano Banana Pro', 'pro'), ('Astria Image', 'pro')],
  'music': [('Lyria Clip', 'lite'), ('Lyria Pro', 'lite'), ('Lyria 3.5', 'pro'), ('Lyria 4', 'pro'), ('Astria Music', 'pro')],
}
for kind, rows in want.items():
    got = j(f"select json_agg(json_build_array(name, min_plan) order by sort) from ai_media_models where kind = '{kind}'")
    check(f'{kind} list and order', [tuple(x) for x in got] == rows, got)
check('astria video uses Veo 3.1', psql("select provider_model from ai_media_models where id = 'astria-video'") == 'google/veo-3.1')
check('astria music uses Lyria 4', psql("select provider_model from ai_media_models where id = 'astria-music'") == 'lyria-4')
check('every model has a logo maker', psql("select count(*) from ai_media_models where maker not in ('google','xai','bytedance','alibaba','minimax','meta','runway','bfl','openai','ideogram','aurora')") == '0')

# ---- charging
c = charge('free', 'muse-image-2')
check('free makes a free picture', c.get('ok') is True and c.get('cost') == 20 and c.get('kind') == 'image', c)
check('free daily credits used', available('free') == 30, available('free'))
c = charge('free', 'veo-lite')
check('free is refused a Lite video', c.get('ok') is False and c.get('reason') == 'model' and c.get('needs') == 'lite', c)
c = charge('lite', 'grok-imagine-lite-video')
check('lite makes a Lite video', c.get('ok') is True and c.get('cost') == 270, c)
check('lite balance after', available('lite') == 2730, available('lite'))
check('lite is refused Veo 3.1', charge('lite', 'veo-3-1').get('needs') == 'pro')
check('lite is refused Lyria 4', charge('lite', 'lyria-4').get('reason') == 'model')
c = charge('broke', 'veo-3-1')
check('out of credits', c.get('ok') is False and c.get('reason') == 'credits' and c.get('cost') == 3600, c)
c = charge('boss', 'veo-3-1')
check('admin is not charged', c.get('ok') is True and c.get('cost') == 0, c)
check('unknown model', charge('pro', 'nope').get('reason') == 'bad')
psql("update ai_media_models set enabled = false where id = 'ideogram'")
check('switched-off model refused', charge('pro', 'ideogram').get('reason') == 'bad')
psql("update ai_media_models set enabled = true where id = 'ideogram'")

# ---- refund gives it back
tx = charge('pro', 'nano-banana-pro')
check('pro picture charged', tx.get('cost') == 210, tx)
check('pro balance', available('pro') == 10000 - 210)
r = j(f"select public.ai_credit_refund({tx['tx']}, 'image failed')", role='service_role')
check('refund ok', r.get('ok') is True and r.get('refunded') == 210, r)
check('pro balance back', available('pro') == 10000)
check('refund only once', j(f"select public.ai_credit_refund({tx['tx']}, 'again')", role='service_role').get('duplicate') is True)

# ---- three at a time
for i in range(3):
    psql(f"insert into ai_media_jobs (user_id, model, kind, prompt) values ('{U['pro']}', 'veo-fast', 'video', 'cat {i}')")
check('a fourth waits', charge('pro', 'veo-fast').get('reason') == 'busy')
psql(f"update ai_media_jobs set status = 'done' where user_id = '{U['pro']}'")
check('then it may start', charge('pro', 'veo-fast').get('ok') is True)
check('prompt must not be empty', psql(f"insert into ai_media_jobs (user_id, model, kind, prompt) values ('{U['pro']}', 'veo-fast', 'video', '')").startswith('ERR'))

# ---- admin
check('non-admin cannot list', psql('select public.ai_admin_media_models()', role='authenticated', uid=U['free']).startswith('ERR'))
check('non-admin cannot set', psql("select public.ai_admin_set_media_model('veo-3-1', null, 10)", role='authenticated', uid=U['free']).startswith('ERR'))
lst = j('select public.ai_admin_media_models()', role='authenticated', uid=U['boss'])
check('admin lists 30', isinstance(lst, list) and len(lst) == 30, lst if not isinstance(lst, list) else len(lst))
r = j("select public.ai_admin_set_media_model('veo-3-1', null, 4000, null)", role='authenticated', uid=U['boss'])
check('admin sets credits', r.get('credits') == 4000, r)
check('admin credits capped', psql("select public.ai_admin_set_media_model('veo-3-1', null, 50000, null)", role='authenticated', uid=U['boss']).startswith('ERR'))
check('admin sets plan', j("select public.ai_admin_set_media_model('veo-lite', null, null, 'free')", role='authenticated', uid=U['boss']).get('min_plan') == 'free')
psql((M / FILES[-1]).read_text())
check('rerun keeps admin edits', psql("select credits || min_plan from ai_media_models where id in ('veo-3-1','veo-lite') order by id") == '450free'
      and psql("select credits from ai_media_models where id = 'veo-3-1'") == '4000')
check('service role may ask who is admin', psql(f"select public._ai_credit_admin('{U['boss']}')", role='service_role') == 't')

print(f'{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
