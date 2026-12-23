-- Aurora AI Workspace, phase 1: a coding workspace inside Aurora AI (projects, their files, chats, permissions, activity).
--
-- Every row belongs to one person (user_id = auth.uid()); row level security keeps each person to their own projects.
-- The app talks to these tables with the person's own session, so nothing here needs the service role.
--
--   ai_ws_projects        a project: name, permission mode (ask / safe / auto), settings
--   ai_ws_files           the project's files and empty folders (text only, 1 MB a file, 2,000 entries and 50 MB a project)
--   ai_ws_chats           a project's chats with Aurora: the messages, the compacted summary, the files pinned to context
--   ai_ws_rules           "Always allow for this project" for one kind of step (never for the steps that always ask)
--   ai_ws_permission_log  every permission decision (asked, allowed, denied, run on its own), kept as a history
--   ai_ws_activity        the activity timeline (files changed, changes accepted or rejected, chats compacted, …)
--
-- Logs can be added to and read, never changed or deleted by the person; they go when the project is deleted.
-- No secret values are stored here: the app refuses .env files and warns about keys pasted into files.

create table if not exists public.ai_ws_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  permission_mode text not null default 'safe' check (permission_mode in ('ask', 'safe', 'auto')),
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_ws_projects_user on public.ai_ws_projects (user_id, updated_at desc);

create table if not exists public.ai_ws_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ai_ws_projects(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- a relative path: no leading slash, no "." or ".." parts, no empty parts, nothing inside .git
  path text not null check (
    char_length(path) between 1 and 300
    and path !~ '(^/|/$|//|\\)'
    and path !~ '(^|/)\.{1,2}(/|$)'
    and path !~ '(^|/)\.git(/|$)'
    and path !~ '[[:cntrl:]]'
  ),
  kind text not null default 'file' check (kind in ('file', 'folder')),
  content text not null default '' check (octet_length(content) <= 1048576),
  size integer generated always as (octet_length(content)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, path),
  check (kind = 'file' or content = '')
);
create index if not exists ai_ws_files_user on public.ai_ws_files (user_id);

create table if not exists public.ai_ws_chats (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ai_ws_projects(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'New chat' check (char_length(title) between 1 and 120),
  messages jsonb not null default '[]' check (jsonb_typeof(messages) = 'array' and pg_column_size(messages) <= 4000000),
  summary text not null default '' check (char_length(summary) <= 40000),
  pinned text[] not null default '{}' check (cardinality(pinned) <= 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_ws_chats_project on public.ai_ws_chats (project_id, updated_at desc);

-- The steps that always ask, in every mode. "Always allow" can never be saved for them.
create or replace function public.ai_ws_always_asks(p_tool text) returns boolean language sql immutable as $$
  select p_tool in ('delete_file', 'delete_folder', 'git_push_main', 'deploy_production', 'sql_destructive', 'send_message',
                    'payment', 'change_security', 'delete_table')
$$;

create table if not exists public.ai_ws_rules (
  project_id uuid not null references public.ai_ws_projects(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tool text not null check (tool ~ '^[a-z_]{2,40}$' and not public.ai_ws_always_asks(tool)),
  created_at timestamptz not null default now(),
  primary key (project_id, tool)
);

create table if not exists public.ai_ws_permission_log (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.ai_ws_projects(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tool text not null check (tool ~ '^[a-z_]{2,40}$'),
  summary text not null default '' check (char_length(summary) <= 500),
  decision text not null check (decision in ('allowed', 'denied', 'always', 'auto', 'rule')),
  mode text not null check (mode in ('ask', 'safe', 'auto')),
  created_at timestamptz not null default now()
);
create index if not exists ai_ws_permission_log_project on public.ai_ws_permission_log (project_id, created_at desc);

create table if not exists public.ai_ws_activity (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.ai_ws_projects(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_]{2,40}$'),
  detail text not null default '' check (char_length(detail) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists ai_ws_activity_project on public.ai_ws_activity (project_id, created_at desc);

-- ---------- limits and housekeeping ----------
create or replace function public._ai_ws_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- A child row must sit in a project of the same person (RLS checks the row's own user_id; this checks the project's too).
create or replace function public._ai_ws_same_owner() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from ai_ws_projects p where p.id = new.project_id and p.user_id = new.user_id) then
    raise exception 'That project is not yours.' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public._ai_ws_project_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from ai_ws_projects where user_id = new.user_id) >= 50 then
    raise exception 'You can keep up to 50 workspace projects. Delete one to make another.' using errcode = '54000';
  end if;
  return new;
end $$;

create or replace function public._ai_ws_file_limits() returns trigger language plpgsql security definer set search_path = public as $$
declare n integer; total bigint;
begin
  select count(*), coalesce(sum(size), 0) into n, total from ai_ws_files where project_id = new.project_id and id <> new.id and path <> new.path;
  if n >= 2000 then raise exception 'A workspace project can hold up to 2,000 files and folders.' using errcode = '54000'; end if;
  if total + octet_length(new.content) > 52428800 then raise exception 'A workspace project can hold up to 50 MB of files.' using errcode = '54000'; end if;
  -- the project counts as changed when its files do
  update ai_ws_projects set updated_at = now() where id = new.project_id;
  return new;
end $$;

drop trigger if exists ai_ws_projects_touch on public.ai_ws_projects;
create trigger ai_ws_projects_touch before update on public.ai_ws_projects for each row execute function public._ai_ws_touch();
drop trigger if exists ai_ws_projects_limit on public.ai_ws_projects;
create trigger ai_ws_projects_limit before insert on public.ai_ws_projects for each row execute function public._ai_ws_project_limit();
drop trigger if exists ai_ws_files_touch on public.ai_ws_files;
create trigger ai_ws_files_touch before update on public.ai_ws_files for each row execute function public._ai_ws_touch();
drop trigger if exists ai_ws_files_limits on public.ai_ws_files;
create trigger ai_ws_files_limits before insert or update of content, project_id on public.ai_ws_files for each row execute function public._ai_ws_file_limits();
drop trigger if exists ai_ws_chats_touch on public.ai_ws_chats;
create trigger ai_ws_chats_touch before update on public.ai_ws_chats for each row execute function public._ai_ws_touch();
do $$ declare t text; begin
  foreach t in array array['ai_ws_files', 'ai_ws_chats', 'ai_ws_rules', 'ai_ws_permission_log', 'ai_ws_activity'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_owner', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public._ai_ws_same_owner()', t || '_owner', t);
  end loop;
end $$;
revoke all on function public._ai_ws_touch(), public._ai_ws_same_owner(), public._ai_ws_project_limit(), public._ai_ws_file_limits() from public, anon, authenticated;

-- ---------- row level security: each person sees and changes only their own ----------
alter table public.ai_ws_projects enable row level security;
alter table public.ai_ws_files enable row level security;
alter table public.ai_ws_chats enable row level security;
alter table public.ai_ws_rules enable row level security;
alter table public.ai_ws_permission_log enable row level security;
alter table public.ai_ws_activity enable row level security;
revoke all on public.ai_ws_projects, public.ai_ws_files, public.ai_ws_chats, public.ai_ws_rules, public.ai_ws_permission_log, public.ai_ws_activity from public, anon, authenticated;

grant select, insert, update, delete on public.ai_ws_projects, public.ai_ws_files, public.ai_ws_chats to authenticated;
grant select, insert, delete on public.ai_ws_rules to authenticated;
grant select, insert on public.ai_ws_permission_log, public.ai_ws_activity to authenticated;

do $$ declare t text; begin
  foreach t in array array['ai_ws_projects', 'ai_ws_files', 'ai_ws_chats', 'ai_ws_rules', 'ai_ws_permission_log', 'ai_ws_activity'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- ---------- moving and deleting folders in one step ----------
-- Both run as the person (security invoker), so row level security still applies.

-- Renames a file or a folder (and everything in it). Returns how many entries moved.
create or replace function public.ai_ws_move(p_project uuid, p_from text, p_to text) returns integer language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  if p_from = p_to then return 0; end if;
  if left(p_to, char_length(p_from) + 1) = p_from || '/' then raise exception 'A folder can''t be moved into itself.' using errcode = '22023'; end if;
  if exists (select 1 from ai_ws_files where project_id = p_project and (path = p_to or left(path, char_length(p_to) + 1) = p_to || '/')) then
    raise exception 'Something is already called %.', p_to using errcode = '23505';
  end if;
  update ai_ws_files set path = p_to || substr(path, char_length(p_from) + 1)
   where project_id = p_project and (path = p_from or left(path, char_length(p_from) + 1) = p_from || '/');
  get diagnostics n = row_count;
  return n;
end $$;

-- Deletes a file or a folder (and everything in it). Returns how many entries went.
create or replace function public.ai_ws_remove(p_project uuid, p_path text) returns integer language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  delete from ai_ws_files where project_id = p_project and (path = p_path or left(path, char_length(p_path) + 1) = p_path || '/');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.ai_ws_move(uuid, text, text), public.ai_ws_remove(uuid, text) from public, anon;
grant execute on function public.ai_ws_move(uuid, text, text), public.ai_ws_remove(uuid, text) to authenticated;
grant execute on function public.ai_ws_always_asks(text) to authenticated;
