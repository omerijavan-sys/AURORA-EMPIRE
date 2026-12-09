"""AuraTunes in Primegram's database: sign in, catalogue, library and play counts.

Runs on a local Postgres 16 with Supabase's roles stubbed, on top of Primegram's own sign-in migrations.
  PRIMEGRAM_MIGRATIONS=/path/to/liquid-dream-social/supabase/migrations python3 backend/test/test_auratunes_db.py
"""
import base64, hashlib, json, os, pathlib, secrets, sys, uuid
import psycopg

HERE = pathlib.Path(__file__).resolve().parent
M = pathlib.Path(os.environ.get('PRIMEGRAM_MIGRATIONS', '/home/user/omerijavan-sys/liquid-dream-social/supabase/migrations'))
EARLIER = ['20261130150000_prime_store_signin_and_studio_music.sql', '20261130200000_studio_signin_and_aurora_edit.sql',
           '20261202090000_store_uploads_and_aurora_ai.sql', '20261203210000_aurora_chat_signin.sql']
NEW = HERE.parent / 'migrations' / '20261209120000_auratunes.sql'
DSN = os.environ.get('TEST_DSN', 'host=127.0.0.1 user=postgres password=local-preview-only dbname=')
NAME = 'auratunes_test'
passed = failed = 0


def check(label, ok, extra=''):
    global passed, failed
    if ok:
        passed += 1
    else:
        failed += 1
        print('FAIL', label, extra)


SETUP = """
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
"""
STORAGE = """
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, metadata jsonb);
alter table storage.objects enable row level security;
"""

with psycopg.connect(DSN + 'postgres', autocommit=True) as c:
    c.execute(SETUP)
    c.execute(f'drop database if exists {NAME} with (force)')
    c.execute(f"create database {NAME} encoding 'UTF8' template template0 locale 'C.UTF-8'")
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute((HERE / 'base.sql').read_text())
    c.execute(STORAGE)
    for name in EARLIER:
        c.execute((M / name).read_text())
    c.execute(NEW.read_text())
    c.execute(NEW.read_text())  # twice is fine

USERS = {k: str(uuid.uuid4()) for k in ['ana', 'ben', 'guest', 'bad', 'artist']}
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for k, v in USERS.items():
        c.execute('insert into auth.users values (%s, %s)', [v, k == 'guest'])
        c.execute('insert into profiles values (%s, %s, %s, %s, %s)', [v, k.title(), k, 'https://example.com/a.png', k == 'ana'])
    c.execute('insert into user_bans values (%s, null)', [USERS['bad']])


def call(sql, args=(), who=None):
    """Runs one statement as a signed-in Primegram person (who) or as the anonymous API role. Returns (value, error)."""
    try:
        with psycopg.connect(DSN + NAME) as c:
            if who:
                c.execute("select set_config('request.jwt.claims', %s, true)",
                          [json.dumps({'sub': USERS[who], 'is_anonymous': who == 'guest'})])
                c.execute('set local role authenticated')
            else:
                c.execute('set local role anon')
            cur = c.execute(sql, args)
            if cur.description is None:
                return None, None
            got = cur.fetchall()
            return (got[0][0] if got else None), None
    except psycopg.Error as e:
        return None, e.diag.message_primary


def admin(sql, args=()):
    with psycopg.connect(DSN + NAME, autocommit=True) as c:
        cur = c.execute(sql, args)
        return cur.fetchall() if cur.description else None


def b64(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip('=')


def sign_in(who, app='auratunes'):
    verifier = b64(secrets.token_bytes(32))
    challenge = b64(hashlib.sha256(verifier.encode()).digest())
    code, err = call('select connect_approve(%s, %s)', [app, challenge], who)
    if err:
        return None, err
    got, err = call('select connect_exchange(%s, %s, %s)', [app, code, verifier])
    return got, err


# ── Signing in ──
ana, err = sign_in('ana')
check('Ana can sign in to AuraTunes', ana and ana.get('token') and not err, err)
check('the card has her profile and no developer details',
      ana and ana['profile']['username'] == 'ana' and ana['profile']['is_verified'] is True and 'developer' not in ana)
TOKEN = ana['token']
_, err = sign_in('guest')
check('a guest account cannot sign in', err == 'Sign in to your Primegram account first', err)
_, err = sign_in('bad')
check('a suspended account cannot sign in', err == 'This account is suspended', err)
_, err = call('select connect_approve(%s, %s)', ['auratunes-fake', 'a' * 43], 'ben')
check('an unknown app is refused', err == 'Unknown app', err)
for other in ['prime-store', 'aurora-studio', 'aurora-ai', 'aurora-chat']:
    _, err = call('select connect_approve(%s, %s)', [other, 'a' * 43], 'ben')
    check(f'{other} can still sign in', err is None, err)

verifier = b64(secrets.token_bytes(32))
code, _ = call('select connect_approve(%s, %s)', ['auratunes', b64(hashlib.sha256(verifier.encode()).digest())], 'ben')
got, _ = call('select connect_exchange(%s, %s, %s)', ['auratunes', code, b64(secrets.token_bytes(32))])
check('a code is useless without the secret the sign-in started with', got is None)
got, _ = call('select connect_exchange(%s, %s, %s)', ['auratunes', code, verifier])
check('and is gone after one try', got is None)

ai, _ = sign_in('ben', 'aurora-ai')
me, _ = call('select auratunes_me(%s)', [ai['token']])
check('an Aurora AI key does not open AuraTunes', me is None)
me, _ = call('select ai_me(%s)', [TOKEN])
check('an AuraTunes key does not open Aurora AI', me is None)
me, _ = call('select connect_me(%s)', [TOKEN])
check('an AuraTunes key does not open Prime Store', me is None)

me, _ = call('select auratunes_me(%s)', [TOKEN])
check('auratunes_me returns the card and an empty library', me and me['profile']['username'] == 'ana' and me['saved'] == [])
for bad in [None, '', 'x' * 101, 'nonsense']:
    got, err = call('select auratunes_me(%s)', [bad])
    check(f'auratunes_me with a bad key ({str(bad)[:8]!r}) gives nothing', got is None and err is None, err)

# ── The catalogue ──
cat, err = call('select auratunes_catalog()')
check('anyone can browse six tracks', cat and len(cat) == 6 and not err, err)
check('the featured track comes first', cat and cat[0]['id'] == 'midnight-matatu' and cat[0]['featured'] is True)
first = cat[0]
check('a track has everything the app shows', set(first) == {'id', 'title', 'artist', 'verified', 'genre', 'bpm', 'key', 'root', 'mode',
                                                             'duration', 'plays', 'priceKes', 'isAi', 'featured', 'blurb', 'palette', 'art', 'seed'}, sorted(first))
check('the palette is three colours', first['palette'] == ['#DC2626', '#F59E0B', '#FDE68A'])
trend, _ = call("select auratunes_catalog(null, null, 'trending')")
check('trending is by plays', [t['id'] for t in trend][:2] == ['chrome-mirage', 'midnight-matatu'])
got, _ = call("select auratunes_catalog(null, 'Drill')")
check('genre filter', [t['id'] for t in got] == ['ngong-road-drill'])
got, _ = call("select auratunes_catalog('kali')")
check('search by artist', [t['id'] for t in got] == ['chrome-mirage'])
got, _ = call('select auratunes_catalog(%s)', ['%'])
check('a % in the search is a plain character', got == [])
got, _ = call("select auratunes_catalog(null, null, 'new', 5)")
check('paging', len(got) == 1)
got, _ = call("select auratunes_catalog(null, 'Gospel')")
check('an unknown genre finds nothing', got == [])

admin("update auratunes_tracks set status = 'hidden' where id = 'velvet-hours'")
admin("update auratunes_tracks set artist_user = %s where id = 'pwani-sunset'", [USERS['bad']])
got, _ = call('select auratunes_catalog()')
ids = [t['id'] for t in got]
check('hidden tracks and tracks by suspended artists are not listed', 'velvet-hours' not in ids and 'pwani-sunset' not in ids and len(ids) == 4)
admin("update auratunes_tracks set artist_user = %s where id = 'pwani-sunset'", [USERS['artist']])
got, _ = call('select auratunes_catalog()')
check('an artist in good standing is listed', 'pwani-sunset' in [t['id'] for t in got])

# ── My Library ──
got, err = call('select auratunes_save(%s, %s, true)', [TOKEN, 'chrome-mirage'])
check('save a track', got is True and not err, err)
got, err = call('select auratunes_save(%s, %s, true)', [TOKEN, 'chrome-mirage'])
check('saving twice is fine', got is True and not err, err)
call('select auratunes_save(%s, %s, true)', [TOKEN, 'neural-savannah'])
me, _ = call('select auratunes_me(%s)', [TOKEN])
check('the library lists the newest first', me['saved'] == ['neural-savannah', 'chrome-mirage'], me['saved'])
got, _ = call('select auratunes_save(%s, %s, false)', [TOKEN, 'neural-savannah'])
me, _ = call('select auratunes_me(%s)', [TOKEN])
check('unsave a track', got is False and me['saved'] == ['chrome-mirage'])
_, err = call('select auratunes_save(%s, %s, true)', [TOKEN, 'velvet-hours'])
check('a hidden track cannot be saved', err == 'This track is no longer available', err)
_, err = call('select auratunes_save(%s, %s, true)', [TOKEN, 'no-such-track'])
check('an unknown track cannot be saved', err == 'This track is no longer available', err)
got, _ = call('select auratunes_save(%s, %s, true)', ['nonsense', 'chrome-mirage'])
check('saving needs a working key', got is None)
ben, _ = sign_in('ben')
me, _ = call('select auratunes_me(%s)', [ben['token']])
check('one person cannot see another person\'s library', me['saved'] == [])

admin('insert into auratunes_tracks (id, title, artist, genre, bpm, music_key, root, mode, duration_seconds, price_kes, palette, art) '
      "select 'filler-' || g, 'Filler ' || g, 'Test', 'Trap', 140, 'C min', 48, 'min', 120, 50, array['#000000','#111111','#222222'], 'grid' "
      'from generate_series(1, 2000) g')
admin("insert into auratunes_saves (user_id, track_id) select %s, 'filler-' || g from generate_series(1, 1999) g", [USERS['ben']])
got, err = call('select auratunes_save(%s, %s, true)', [ben['token'], 'filler-2000'])
check('the 2000th track fits', got is True and not err, err)
_, err = call('select auratunes_save(%s, %s, true)', [ben['token'], 'chrome-mirage'])
check('the 2001st does not', err == 'Your library is full. Remove a few tracks first.', err)
admin("delete from auratunes_tracks where id like 'filler-%%'")

# ── Play counts ──
before = admin("select plays from auratunes_tracks where id = 'chrome-mirage'")[0][0]
got, _ = call('select auratunes_play(%s, %s)', [TOKEN, 'chrome-mirage'])
check('a play is counted', got == before + 1, (before, got))
got, _ = call('select auratunes_play(%s, %s)', [TOKEN, 'chrome-mirage'])
check('playing again within 30 minutes is not counted again', got == before + 1, got)
got, _ = call('select auratunes_play(%s, %s)', [ben['token'], 'chrome-mirage'])
check('another person counts', got == before + 2, got)
admin("update auratunes_plays set at = at - interval '31 minutes'")
got, _ = call('select auratunes_play(%s, %s)', [TOKEN, 'chrome-mirage'])
check('after 30 minutes it counts again', got == before + 3, got)
got, _ = call('select auratunes_play(%s, %s)', [None, 'chrome-mirage'])
check('a play without a key is not counted', got is None)
got, _ = call('select auratunes_play(%s, %s)', [TOKEN, 'velvet-hours'])
check('a hidden track is not counted', got is None)
admin("insert into auratunes_plays (user_id, track_id, at) select %s, 'midnight-matatu', clock_timestamp() - interval '40 minutes' from generate_series(1, 120)", [USERS['ana']])
mm = admin("select plays from auratunes_tracks where id = 'midnight-matatu'")[0][0]
got, _ = call('select auratunes_play(%s, %s)', [TOKEN, 'neural-savannah'])
ns = admin("select plays from auratunes_tracks where id = 'neural-savannah'")[0][0]
check('no more than 120 counted plays an hour', got == ns and admin("select count(*) from auratunes_plays where track_id = 'neural-savannah'")[0][0] == 0)
check('nothing else moved', admin("select plays from auratunes_tracks where id = 'midnight-matatu'")[0][0] == mm)

# ── Nobody reaches the tables directly ──
for table in ['auratunes_tracks', 'auratunes_saves', 'auratunes_plays']:
    for who in [None, 'ana']:
        _, err = call(f'select * from {table}', who=who)
        check(f'{table} is closed to {"signed-in people" if who else "the public"}', err and 'permission denied' in err, err)
_, err = call("update auratunes_tracks set plays = 0", who='ana')
check('nobody can rewrite play counts', err and 'permission denied' in err, err)
for fn in ["auratunes_user('x')", "auratunes_card(null::auratunes_tracks)"]:
    _, err = call(f'select {fn}')
    check(f'{fn.split("(")[0]} is internal', err and 'permission denied' in err, err)

# ── Suspension and signing out ──
admin('insert into user_bans values (%s, null)', [USERS['ben']])
got, _ = call('select auratunes_me(%s)', [ben['token']])
check('a key stops working when the account is suspended', got is None)
call('select auratunes_sign_out(%s)', [TOKEN])
got, _ = call('select auratunes_me(%s)', [TOKEN])
check('signing out ends the key', got is None)
admin("update connect_sessions set expires_at = now() - interval '1 second' where app = 'auratunes'")
again, _ = sign_in('ana')
got, _ = call('select auratunes_me(%s)', [again['token']])
check('signing in again works, and the library is still there', got and got['saved'] == ['chrome-mirage'], got)

print(f'{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
