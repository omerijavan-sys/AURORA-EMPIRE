# Aurora Video Studio (vstudio_* tables and functions) on a local Postgres 16, on top of the credit and media migrations,
# as test_ai_media_db.py does. Uses the psql command, no Python packages.
#   PG_HOST=/tmp PG_PORT=5544 python3 backend/test/test_video_studio_db.py
import json, os, pathlib, subprocess, uuid
HERE = pathlib.Path(__file__).resolve().parent
M = HERE.parent / 'migrations'
FILES = ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql',
         '20261222120000_aurora_ai_models_sync.sql', '20261223130000_aurora_ai_media.sql', '20261223180000_astria_studio.sql', '20261223190000_aurora_video_studio.sql']
HOST, PORT, USER = os.environ.get('PG_HOST', '/tmp'), os.environ.get('PG_PORT', '5544'), os.environ.get('PG_USER', 'postgres')
NAME = 'studio_test'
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
psql((HERE / 'base.sql').read_text())
psql((HERE / 'live_stub.sql').read_text())
psql('grant usage on schema public, auth, extensions to service_role; grant usage on schema public to anon, authenticated;')
psql('create schema if not exists storage; create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);'
     'create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb);')
for f in FILES:
    r = psql((M / f).read_text())
    check(f'migration {f}', not r.startswith('ERR'), r)
check('studio migration runs twice', not psql((M / FILES[-1]).read_text()).startswith('ERR'))
check('bucket is private, 50 MB a part', psql("select public::text || file_size_limit from storage.buckets where id = 'aurora-studio'") == 'false52428800')

U = {k: str(uuid.uuid4()) for k in ['boss', 'free', 'lite', 'pro', 'broke', 'other']}
for k, v in U.items():
    psql(f"insert into auth.users (id, is_anonymous, email) values ('{v}', false, '{k}@example.com')")
    psql(f"insert into public.profiles (user_id, display_name, username) values ('{v}', '{k.title()}', '{k}')")
psql(f"insert into user_roles values ('{U['boss']}', 'admin')")
for k, plan, bal in [('lite', 'lite', 3000), ('pro', 'pro', 10000), ('broke', 'lite', 5)]:
    psql(f"insert into ai_accounts (user_id, plan, subscription_status, subscription_end_date, next_credit_reset, credits_balance) values "
         f"('{U[k]}', '{plan}', 'active', now() + interval '20 days', now() + interval '20 days', {bal})")
as_user = lambda who, sql: j(sql, role='authenticated', uid=U[who])
svc = lambda sql: j(sql, role='service_role')
MB = 1048576

# ---- closed to the API
for role, uid in [('anon', None), ('authenticated', U['free'])]:
    for t in ['vstudio_projects', 'vstudio_media', 'vstudio_versions', 'vstudio_tools', 'vstudio_jobs', 'vstudio_plan_limits']:
        check(f'{role} cannot read {t}', psql(f'select count(*) from public.{t}', role=role, uid=uid).startswith('ERR'))
    for f in [f"_vstudio_limits('{U['free']}')", f"_vstudio_charge('{U['free']}', 'captions', 1, null)", "_vstudio_cleanup(10)", "_vstudio_object_sizes('x')"]:
        check(f'{role} cannot call {f[:16]}', psql(f'select public.{f}', role=role, uid=uid).startswith('ERR'))
check('anon cannot make a project', psql("select public.vstudio_project_create('x', '9:16')", role='anon').startswith('ERR'))
check('anyone may read tool prices', isinstance(j('select public.vstudio_tools_list()', role='anon'), list))

# ---- plan limits
lim = lambda who: svc(f"select public._vstudio_limits('{U[who]}')")
f, l, p, b = lim('free'), lim('lite'), lim('pro'), lim('boss')
check('free limits', (f['file_bytes'], f['max_height'], f['watermark'], f['keep_days'], f['ai_level'], f['versions']) == (100 * MB, 720, True, 7, 0, False), f)
check('lite limits', (l['file_bytes'], l['max_height'], l['watermark'], l['keep_days'], l['ai_level']) == (1024 * MB, 1080, False, 90, 1), l)
check('pro limits', (p['project_bytes'], p['max_height'], p['keep_days'], p['ai_level'], p['versions']) == (5 * 1024 * MB, 2160, None, 2, True), p)
check('admins get max', b['plan'] == 'max' and b['max_height'] == 2160, b)
check('my limits for the app', as_user('lite', 'select public.vstudio_my_limits()')['plan'] == 'lite')

# ---- projects
fp = as_user('free', "select public.vstudio_project_create('My reel', '9:16')")
check('free makes a project', fp.get('name') == 'My reel' and fp.get('aspect') == '9:16' and 'user_id' not in fp, fp)
days = float(psql(f"select extract(epoch from expires_at - now()) / 86400 from vstudio_projects where id = '{fp['id']}'"))
check('free project expires in 7 days', 6.9 < days <= 7.01, days)
pp = as_user('pro', "select public.vstudio_project_create('', '16:9')")
check('empty name becomes Untitled', pp.get('name') == 'Untitled project', pp)
check('pro project kept forever', pp.get('expires_at') is None, pp)
check('bad aspect refused', psql("select public.vstudio_project_create('x', '3:2')", role='authenticated', uid=U['pro']).startswith('ERR'))
check('list shows own projects only', [x['id'] for x in as_user('free', 'select public.vstudio_my_projects()')] == [fp['id']])
check('another person cannot open it', as_user('other', f"select public.vstudio_project_get('{fp['id']}')") in ('', None))
data = {'v': 1, 'aspect': '9:16', 'tracks': [], 'markers': []}
r = as_user('free', f"select public.vstudio_project_save('{fp['id']}', '{json.dumps(data)}'::jsonb, 'Renamed', '1:1', 12.5)")
check('save works', isinstance(r, dict) and r.get('expires_at'), r)
check('save renamed and kept length', psql(f"select name || aspect || duration from vstudio_projects where id = '{fp['id']}'") == 'Renamed1:112.5')
check('another person cannot save it', psql(f"select public.vstudio_project_save('{fp['id']}', '{{}}'::jsonb)", role='authenticated', uid=U['other']).startswith('ERR'))
big = json.dumps({'x': 'a' * 2_100_000})
check('timeline over 2 MB refused', psql(f"select public.vstudio_project_save('{fp['id']}', '{big}'::jsonb)", role='authenticated', uid=U['free']).startswith('ERR'))
check('non-object refused', psql(f"select public.vstudio_project_save('{fp['id']}', '[]'::jsonb)", role='authenticated', uid=U['free']).startswith('ERR'))
check('rename', psql(f"select public.vstudio_project_rename('{fp['id']}', 'Again')", role='authenticated', uid=U['free']) == 't')

# ---- versions: Pro only, one a minute, 30 kept
r = as_user('pro', f"select public.vstudio_project_save('{pp['id']}', '{json.dumps(data)}'::jsonb, null, null, null, null, true, 'one')")
check('pro keeps a version', r.get('version') is True, r)
r = as_user('pro', f"select public.vstudio_project_save('{pp['id']}', '{json.dumps(data)}'::jsonb, null, null, null, null, true, 'two')")
check('second within a minute not kept', r.get('version') is False, r)
r = as_user('free', f"select public.vstudio_project_save('{fp['id']}', '{json.dumps(data)}'::jsonb, null, null, null, null, true)")
check('free keeps no versions', r.get('version') is False, r)
vs = as_user('pro', f"select public.vstudio_versions_list('{pp['id']}')")
check('versions listed', len(vs) == 1 and vs[0]['label'] == 'one', vs)
check('version readable by owner', as_user('pro', f"select public.vstudio_version_get({vs[0]['id']})") == data)
check('version not readable by others', as_user('other', f"select public.vstudio_version_get({vs[0]['id']})") in ('', None))
for i in range(35):
    psql(f"insert into vstudio_versions (project_id, user_id, data, created_at) values ('{pp['id']}', '{U['pro']}', '{{}}', now() - interval '{i + 2} minutes')")
psql(f"update vstudio_versions set created_at = created_at - interval '2 minutes' where project_id = '{pp['id']}'")
as_user('pro', f"select public.vstudio_project_save('{pp['id']}', '{json.dumps(data)}'::jsonb, null, null, null, null, true, 'three')")
check('at most 30 versions kept', psql(f"select count(*) from vstudio_versions where project_id = '{pp['id']}'") == '30')

# ---- uploads
up = lambda who, proj, kind, src, mime, n, store='supabase', parts=1: svc(f"select public._vstudio_upload_start('{U[who]}', '{proj}', '{kind}', '{src}', '{mime}', {n}, 'clip.mp4', '{store}', {parts})")
r = up('free', fp['id'], 'video', 'upload', 'video/mp4', 60 * MB, parts=2)
check('free 60 MB upload starts', r.get('ok') is True and r['media']['parts'] == 2 and r['media']['status'] == 'uploading', r)
check('path is user/project/media', r['media']['path'] == f"{U['free']}/{fp['id']}/{r['media']['id']}")
r2 = up('free', fp['id'], 'video', 'upload', 'video/mp4', 101 * MB)
check('free file over 100 MB refused', r2.get('ok') is False and r2.get('reason') == 'file' and r2.get('limit') == 100 * MB, r2)
r3 = up('free', fp['id'], 'video', 'upload', 'video/mp4', 50 * MB)
check('free project total over 100 MB refused', r3.get('reason') == 'project_full', r3)
check('export does not count toward uploads', up('free', fp['id'], 'video', 'export', 'video/mp4', 80 * MB).get('ok') is True)
check('frame over 50 MB refused', up('free', fp['id'], 'video', 'frame', 'video/mp4', 51 * MB).get('reason') == 'file')
check('someone else\'s project refused', up('other', fp['id'], 'video', 'upload', 'video/mp4', MB).get('reason') == 'project')
check('bad kind refused', up('free', fp['id'], 'document', 'upload', 'application/pdf', MB).get('reason') == 'type')
check('empty refused', up('free', fp['id'], 'video', 'upload', 'video/mp4', 0).get('reason') == 'empty')
check('lite takes 1 GB', up('lite', as_user('lite', "select public.vstudio_project_create('L', '9:16')")['id'], 'video', 'upload', 'video/mp4', 1024 * MB, parts=23).get('ok') is True)
r = up('pro', pp['id'], 'video', 'upload', 'video/mp4', 3 * 1024 * MB, 'r2', 62)
check('pro takes 3 GB to R2', r.get('ok') is True and r['media']['store'] == 'r2', r)
check('pro project total 5 GB', up('pro', pp['id'], 'video', 'upload', 'video/mp4', 2684354560).get('reason') == 'project_full')
psql(f"insert into vstudio_media (project_id, user_id, kind, name, mime, bytes, store, path, created_at) select '{pp['id']}', '{U['pro']}', 'image', 'x', 'image/png', 1, 'supabase', 'p' || g, now() from generate_series(1, 120) g")
check('120 uploads an hour', up('pro', pp['id'], 'image', 'upload', 'image/png', 10).get('reason') == 'fast')
psql(f"delete from vstudio_media where user_id = '{U['pro']}' and name = 'x'")

# ---- what the app sees of a project
mid = r['media']['id']
psql(f"update vstudio_media set status = 'ready', proxy_path = path || '.proxy' where id = '{mid}'")
fr = up('pro', pp['id'], 'image', 'frame', 'image/jpeg', 1000)
psql(f"update vstudio_media set status = 'ready' where id = '{fr['media']['id']}'")
g = as_user('pro', f"select public.vstudio_project_get('{pp['id']}')")
check('get lists ready media, not frames', [m['id'] for m in g['media']] == [mid], g['media'])
check('no storage paths go to the app', all('path' not in m and 'proxy_path' not in m and 'upload_id' not in m for m in g['media']) and g['media'][0]['proxy'] is True)
check('media rename', psql(f"select public.vstudio_media_rename('{mid}', 'Holiday')", role='authenticated', uid=U['pro']) == 't' and psql(f"select public.vstudio_media_rename('{mid}', 'x')", role='authenticated', uid=U['other']) == 'f')

# ---- duplicate: same files, new ids in the timeline
psql(f"update vstudio_projects set data = '{{\"v\":1,\"tracks\":[{{\"items\":[{{\"mediaId\":\"{mid}\"}}]}}]}}' where id = '{pp['id']}'")
d = as_user('pro', f"select public.vstudio_project_duplicate('{pp['id']}')")
check('duplicate made', d.get('name', '').endswith(' copy'), d)
nm = psql(f"select id from vstudio_media where project_id = '{d['id']}'")
check('duplicate media row points at the same file', psql(f"select count(*) from vstudio_media where path = (select path from vstudio_media where id = '{mid}')") == '2')
check('duplicate timeline uses its own media id', psql(f"select data::text like '%{nm}%' and data::text not like '%{mid}%' from vstudio_projects where id = '{d['id']}'") == 't')
check('frames are not duplicated', psql(f"select count(*) from vstudio_media where project_id = '{d['id']}'") == '1')

# ---- charging AI tools
charge = lambda who, tool, units=1, model=None: svc(f"select public._vstudio_charge('{U[who]}', '{tool}', {units}, {'null' if model is None else repr(model)})")
avail = lambda who: j(f"select public._ai_account_json(public._ai_account('{U[who]}'))")['available']
c = charge('free', 'captions', 1)
check('free gets no AI tools', c.get('ok') is False and c.get('reason') == 'model' and c.get('needs') == 'lite', c)
c = charge('lite', 'captions', 3)
check('lite captions 3 minutes = 30', c.get('ok') is True and c.get('cost') == 30, c)
check('lite balance after captions', avail('lite') == 2970)
c = charge('lite', 'tts', 2)
check('lite voice 1000 chars = 40', c.get('cost') == 40, c)
c = charge('lite', 'generate', 1, 'grok-imagine-lite-video')
check('lite generate with a Lite model costs the model', c.get('ok') is True and c.get('cost') == 270 and c.get('provider_model') == 'x-ai/grok-imagine-video-1.5-lite', c)
check('lite generate with a Pro model refused', charge('lite', 'generate', 1, 'veo-3-1').get('needs') == 'pro')
check('lite image to video refused (Pro tool)', charge('lite', 'image_video', 1, 'grok-imagine-lite-video').get('needs') == 'pro')
check('model tool needs a video model', charge('pro', 'generate', 1, 'muse-image-2').get('reason') == 'bad')
c = charge('pro', 'green_screen', 10)
check('pro green screen 10 s = 600', c.get('ok') is True and c.get('cost') == 600 and c.get('provider_model') == 'black-forest-labs/flux-video-edit', c)
check('over the tool\'s length refused', charge('pro', 'green_screen', 16).get('reason') == 'too_long')
check('upscale 4K per second', charge('pro', 'upscale_4k', 2).get('cost') == 1200)
check('out of credits', charge('broke', 'captions', 1).get('reason') == 'credits')
check('admin not charged', charge('boss', 'upscale_4k', 10).get('cost') == 0)
check('unknown tool', charge('pro', 'nope').get('reason') == 'bad')
tx = charge('pro', 'enhance', 5)
before = avail('pro')
r = svc(f"select public.ai_credit_refund({tx['tx']}, 'studio enhance failed')")
check('refund gives it back', r.get('refunded') == 300 and avail('pro') == before + 300, r)
for i in range(3):
    psql(f"insert into vstudio_jobs (user_id, project_id, tool) values ('{U['pro']}', '{pp['id']}', 'generate')")
check('a fourth AI run waits', charge('pro', 'captions', 1).get('reason') == 'busy')
psql(f"update vstudio_jobs set status = 'done' where user_id = '{U['pro']}'")
psql(f"update ai_credit_transactions set at = at - interval '2 minutes' where user_id = '{U['pro']}'")
check('then it may start', charge('pro', 'captions', 1).get('ok') is True)

# ---- object sizes (Supabase parts)
psql(f"insert into storage.objects (bucket_id, name, metadata) values ('aurora-studio', 'a/b/c.p0', '{{\"size\": 10}}'), ('aurora-studio', 'a/b/c.p1', '{{\"size\": 5}}'), ('other', 'a/b/c.p2', '{{\"size\": 9}}')")
check('object sizes by prefix', svc("select public._vstudio_object_sizes('a/b/c')") == {'a/b/c.p0': 10, 'a/b/c.p1': 5})

# ---- cleanup: expired projects and their files, unfinished uploads
psql(f"update vstudio_projects set expires_at = now() - interval '1 minute' where id = '{fp['id']}'")
check('expired project hidden from its owner', as_user('free', f"select public.vstudio_project_get('{fp['id']}')") in ('', None)
      and as_user('free', 'select public.vstudio_my_projects()') == [])
check('expired project cannot be saved', psql(f"select public.vstudio_project_save('{fp['id']}', '{{}}'::jsonb)", role='authenticated', uid=U['free']).startswith('ERR'))
psql(f"update vstudio_media set created_at = now() - interval '2 days' where id = '{fr['media']['id']}'")
gone = svc('select public._vstudio_cleanup(100)')
paths = sorted(x['path'] for x in gone)
check('cleanup returns the expired project\'s files and old frames', len(gone) >= 3 and any(fp['id'] in p for p in paths) and any(fr['media']['id'] in p for p in paths), paths)
check('expired project removed', psql(f"select count(*) from vstudio_projects where id = '{fp['id']}'") == '0')
check('pro upload kept (still used)', psql(f"select count(*) from vstudio_media where id = '{mid}'") == '1')
psql(f"delete from vstudio_media where id = '{mid}'")
psql(f"update vstudio_projects set expires_at = now() - interval '1 minute' where id = '{d['id']}'")
gone = svc('select public._vstudio_cleanup(100)')
check('a shared file goes with its last row', any(x['path'].endswith(mid) and x['store'] == 'r2' for x in gone), gone)

# ---- admin
check('non-admin cannot list tools', psql('select public.ai_admin_vstudio_tools()', role='authenticated', uid=U['free']).startswith('ERR'))
lst = as_user('boss', 'select public.ai_admin_vstudio_tools()')
check('admin lists 11 tools', isinstance(lst, list) and len(lst) == 11, lst)
check('admin sets a price', as_user('boss', "select public.ai_admin_set_vstudio_tool('captions', null, 15, null)").get('credits') == 15)
psql((M / FILES[-1]).read_text())
check('rerun keeps admin edits', psql("select credits from vstudio_tools where id = 'captions'") == '15')

print(f'{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
