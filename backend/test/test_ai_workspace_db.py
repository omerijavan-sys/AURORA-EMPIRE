# Aurora AI Workspace (projects, files, chats, permissions, activity) on a local Postgres 16: row level security per
# person, path rules, limits, the steps that always ask, append-only logs, and moving or deleting folders.
# Run: PG_DSN='host=127.0.0.1 user=postgres dbname=' python3 backend/test/test_ai_workspace_db.py
import json, os, pathlib, uuid, psycopg
HERE = pathlib.Path(__file__).resolve().parent
M = HERE.parent / 'migrations'
FILE = '20261223200000_aurora_ai_workspace.sql'
DSN = os.environ.get('PG_DSN', 'host=127.0.0.1 user=postgres password=local-preview-only dbname=')
NAME = 'ai_workspace_test'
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
    c.execute((HERE / 'base.sql').read_text())
    c.execute((M / FILE).read_text())
    c.execute((M / FILE).read_text())  # running it twice is fine

A, B = str(uuid.uuid4()), str(uuid.uuid4())
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    for u in (A, B): c.execute('insert into auth.users (id) values (%s)', [u])

def run(who, q, a=(), fetch=True):
    """Runs q as the signed-in person `who` (role authenticated), or as anon when who is None. Returns rows or raises."""
    with psycopg.connect(DSN + NAME, autocommit=True) as c:
        c.execute('set role ' + ('authenticated' if who else 'anon'))
        if who: c.execute("select set_config('request.jwt.claims', %s, false)", [json.dumps({'sub': who, 'role': 'authenticated'})])
        cur = c.execute(q, a)
        return cur.fetchall() if fetch and cur.description else cur.rowcount

def fails(who, q, a=()):
    try: run(who, q, a); return None
    except Exception as e: return str(e).split('\n')[0]

# ---------- projects ----------
pa = run(A, "insert into ai_ws_projects (name) values ('Site') returning id, user_id, permission_mode")[0]
check('a person makes a project, owned by them, Auto Safe by default', str(pa[1]) == A and pa[2] == 'safe', pa)
P = str(pa[0])
pb = str(run(B, "insert into ai_ws_projects (name) values ('Other') returning id")[0][0])
check('each person sees only their own projects', [str(r[0]) for r in run(A, 'select id from ai_ws_projects')] == [P])
check("nobody can make a project for someone else", fails(A, 'insert into ai_ws_projects (name, user_id) values (%s, %s)', ['x', B]) is not None)
check('anon sees nothing and can make nothing', fails(None, 'select * from ai_ws_projects') is not None and fails(None, "insert into ai_ws_projects (name) values ('x')") is not None)
check('a bad permission mode is refused', fails(A, "update ai_ws_projects set permission_mode = 'yolo' where id = %s", [P]) is not None)
check('modes ask and auto are fine', run(A, "update ai_ws_projects set permission_mode = 'auto' where id = %s", [P], False) == 1)
check("someone else can't change or delete my project", run(B, "update ai_ws_projects set name = 'mine' where id = %s", [P], False) == 0 and run(B, 'delete from ai_ws_projects where id = %s', [P], False) == 0)

# ---------- files ----------
ins = "insert into ai_ws_files (project_id, path, content, kind) values (%s, %s, %s, %s)"
run(A, ins, [P, 'AURORA.md', '# Project memory', 'file'], False)
run(A, ins, [P, 'src/app.ts', 'console.log(1)\n', 'file'], False)
run(A, ins, [P, 'src/lib/util.ts', 'export const x = 1\n', 'file'], False)
run(A, ins, [P, 'src/lib_extra.ts', 'y\n', 'file'], False)
run(A, ins, [P, 'empty', '', 'folder'], False)
check('files and folders are saved, with their size', run(A, "select size from ai_ws_files where path = 'src/app.ts'")[0][0] == 15)
for bad in ['/abs', 'a//b', 'a/../b', '../x', './x', 'a/', '.git/config', 'x/.git/y', 'back\\slash', 'tab\there', '']:
    check(f'a bad path is refused: {bad!r}', fails(A, ins, [P, bad, '', 'file']) is not None)
check('dot files are fine', run(A, ins, [P, '.gitignore', 'node_modules\n', 'file'], False) == 1)
check('a folder holds no content', fails(A, ins, [P, 'f2', 'x', 'folder']) is not None)
check('the same path twice is refused', fails(A, ins, [P, 'src/app.ts', '', 'file']) is not None)
check('a file over 1 MB is refused', fails(A, ins, [P, 'big.txt', 'x' * 1048577, 'file']) is not None)
check("I can't put a file in someone else's project", fails(A, ins, [pb, 'x.txt', '', 'file']) is not None)
check("someone else can't read my files", run(B, 'select count(*) from ai_ws_files')[0][0] == 0)
check("someone else can't put a file in my project as themselves", fails(B, ins, [P, 'evil.txt', '', 'file']) is not None)
upsert = "insert into ai_ws_files (project_id, path, content) values (%s, %s, %s) on conflict (project_id, path) do update set content = excluded.content"
run(A, upsert, [P, 'src/app.ts', 'console.log(2)\n'], False)
check('saving again updates the file', run(A, "select content from ai_ws_files where path = 'src/app.ts'")[0][0] == 'console.log(2)\n')

# ---------- move and remove ----------
check('a folder moves with everything in it', run(A, "select ai_ws_move(%s, 'src/lib', 'src/core')", [P])[0][0] == 1)
paths = sorted(r[0] for r in run(A, 'select path from ai_ws_files where project_id = %s', [P]))
check('only that folder moved (not src/lib_extra.ts)', 'src/core/util.ts' in paths and 'src/lib_extra.ts' in paths and 'src/lib/util.ts' not in paths, paths)
check("a folder can't move into itself", fails(A, "select ai_ws_move(%s, 'src', 'src/inner')", [P]) is not None)
check("a move onto an existing name is refused", fails(A, "select ai_ws_move(%s, 'src/app.ts', 'AURORA.md')", [P]) is not None)
check('a file is renamed', run(A, "select ai_ws_move(%s, 'src/app.ts', 'src/main.ts')", [P])[0][0] == 1)
check("someone else's move changes nothing", run(B, "select ai_ws_move(%s, 'src', 'gone')", [P])[0][0] == 0)
check("someone else's remove changes nothing", run(B, "select ai_ws_remove(%s, 'src')", [P])[0][0] == 0)
check('a folder is removed with everything in it, and nothing next to it', run(A, "select ai_ws_remove(%s, 'src/core')", [P])[0][0] == 1
      and run(A, "select count(*) from ai_ws_files where path = 'src/lib_extra.ts'")[0][0] == 1)
check('anon may not call move', fails(None, "select ai_ws_move(%s, 'a', 'b')", [P]) is not None)

# ---------- chats ----------
c1 = run(A, "insert into ai_ws_chats (project_id, messages, pinned) values (%s, %s, %s) returning id, title", [P, json.dumps([{'role': 'user', 'content': 'hi'}]), ['AURORA.md']])[0]
check('a chat is saved, titled New chat', c1[1] == 'New chat')
check("someone else can't read my chats", run(B, 'select count(*) from ai_ws_chats')[0][0] == 0)
check('messages must be a list', fails(A, "insert into ai_ws_chats (project_id, messages) values (%s, '{}')", [P]) is not None)

# ---------- permissions ----------
check('Always allow is saved for a safe kind of step', run(A, "insert into ai_ws_rules (project_id, tool) values (%s, 'write_file')", [P], False) == 1)
for t in ['delete_file', 'git_push_main', 'deploy_production', 'sql_destructive', 'send_message', 'payment', 'change_security']:
    check(f'Always allow can never be saved for {t}', fails(A, 'insert into ai_ws_rules (project_id, tool) values (%s, %s)', [P, t]) is not None)
check("someone else can't add a rule to my project", fails(B, "insert into ai_ws_rules (project_id, tool) values (%s, 'read_file')", [P]) is not None)
check('a rule can be taken off', run(A, "delete from ai_ws_rules where project_id = %s and tool = 'write_file'", [P], False) == 1)
log = "insert into ai_ws_permission_log (project_id, tool, summary, decision, mode) values (%s, %s, %s, %s, %s)"
check('a decision is logged', run(A, log, [P, 'write_file', 'Write src/main.ts', 'allowed', 'safe'], False) == 1)
check('a bad decision word is refused', fails(A, log, [P, 'write_file', '', 'maybe', 'safe']) is not None)
check("the log can't be changed", fails(A, "update ai_ws_permission_log set decision = 'denied'") is not None)
check("the log can't be deleted", fails(A, 'delete from ai_ws_permission_log') is not None)
check("someone else can't write to my log", fails(B, log, [P, 'write_file', '', 'allowed', 'safe']) is not None)
check('activity is logged and read back', run(A, "insert into ai_ws_activity (project_id, kind, detail) values (%s, 'accepted', 'src/main.ts')", [P], False) == 1
      and run(A, 'select kind from ai_ws_activity')[0][0] == 'accepted')
check("activity can't be changed", fails(A, "update ai_ws_activity set detail = 'x'") is not None)
check("someone else can't read my activity", run(B, 'select count(*) from ai_ws_activity')[0][0] == 0)

# ---------- limits ----------
for i in range(49): run(B, "insert into ai_ws_projects (name) values (%s)", [f'p{i}'], False)
check('up to 50 projects a person', fails(B, "insert into ai_ws_projects (name) values ('one too many')") is not None)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    c.execute("insert into ai_ws_files (project_id, user_id, path) select %s, %s, 'f' || g from generate_series(1, 2000) g", [pb, B])
check('up to 2,000 entries a project', fails(B, ins, [pb, 'g1', '', 'file']) is not None)

# ---------- deleting a project takes everything with it ----------
run(A, 'delete from ai_ws_projects where id = %s', [P], False)
with psycopg.connect(DSN + NAME, autocommit=True) as c:
    left = [c.execute(f'select count(*) from {t} where project_id = %s', [P]).fetchone()[0] for t in ['ai_ws_files', 'ai_ws_chats', 'ai_ws_permission_log', 'ai_ws_activity']]
check('deleting a project deletes its files, chats and logs', left == [0, 0, 0, 0], left)

print(f'{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
