-- Aurora AI 3.8: Projects (chats grouped with shared instructions and knowledge files, like Claude's Projects) and
-- search inside saved chats (not only their titles). Additive: nothing existing changes shape except ai_my_chats(),
-- which now also says which project a chat is in.

-- ───────────── Projects ─────────────
create table if not exists public.ai_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  instructions text not null default '' check (char_length(instructions) <= 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_projects_user_idx on public.ai_projects (user_id, updated_at desc);

-- Knowledge files: the text Aurora reads with every chat in the project (the app pulls the text out of PDFs, Word and
-- text files on the device; the file itself isn't kept). 200,000 characters a file, 20 files and 400,000 characters a project.
create table if not exists public.ai_project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ai_projects(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  content text not null check (char_length(content) <= 200000),
  created_at timestamptz not null default now()
);
create index if not exists ai_project_files_project_idx on public.ai_project_files (project_id, created_at);

alter table public.ai_chats add column if not exists project_id uuid references public.ai_projects(id) on delete set null;
create index if not exists ai_chats_project_idx on public.ai_chats (project_id) where project_id is not null;

-- Only these functions read or write projects: nobody reaches the tables directly.
alter table public.ai_projects enable row level security;
alter table public.ai_project_files enable row level security;
revoke all on public.ai_projects, public.ai_project_files from public, anon, authenticated;

-- Every project of mine, newest first, with how many chats and files it has (at most 50 projects a person).
create or replace function public.ai_my_projects() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'instructions', p.instructions, 'updated_at', p.updated_at,
      'chats', (select count(*) from public.ai_chats c where c.project_id = p.id),
      'files', (select count(*) from public.ai_project_files f where f.project_id = p.id)) order by p.updated_at desc)
    from public.ai_projects p where p.user_id = _uid), '[]'::jsonb);
end $$;

-- Makes a project (p_id null) or changes its name and instructions. Returns its id, or null.
create or replace function public.ai_my_project_save(p_id uuid, p_name text, p_instructions text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _id uuid;
  _name text := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 80);
  _ins text := left(coalesce(p_instructions, ''), 8000);
begin
  if _uid is null or _name = '' then return null; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtextextended('ai-project:' || _uid::text, 0));
    if (select count(*) from public.ai_projects where user_id = _uid) >= 50 then raise exception 'You can have up to 50 projects.' using errcode = 'P0001'; end if;
    insert into public.ai_projects (user_id, name, instructions) values (_uid, _name, _ins) returning id into _id;
    return _id;
  end if;
  update public.ai_projects set name = _name, instructions = _ins, updated_at = now() where id = p_id and user_id = _uid returning id into _id;
  return _id;
end $$;

-- Deletes a project and its files. Its chats stay, outside any project.
create or replace function public.ai_my_project_delete(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  delete from public.ai_projects where id = p_id and user_id = _uid;
  return found;
end $$;

-- A project's files with their text (what Aurora reads), oldest first.
create or replace function public.ai_my_project_files(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  if not exists (select 1 from public.ai_projects where id = p_project and user_id = _uid) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'content', f.content, 'chars', char_length(f.content), 'created_at', f.created_at) order by f.created_at)
    from public.ai_project_files f where f.project_id = p_project), '[]'::jsonb);
end $$;

-- Adds a knowledge file. Returns its id, or raises a plain message when a limit is reached.
create or replace function public.ai_my_project_file_add(p_project uuid, p_name text, p_content text) returns uuid
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _id uuid;
  _name text := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]+', ' ', 'g')), 160);
begin
  if _uid is null or _name = '' or coalesce(btrim(p_content), '') = '' then return null; end if;
  if not exists (select 1 from public.ai_projects where id = p_project and user_id = _uid) then return null; end if;
  if char_length(p_content) > 200000 then raise exception 'That file has too much text (200,000 characters at most).' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-project-files:' || p_project::text, 0));
  if (select count(*) from public.ai_project_files where project_id = p_project) >= 20 then raise exception 'A project can have up to 20 files.' using errcode = 'P0001'; end if;
  if coalesce((select sum(char_length(content)) from public.ai_project_files where project_id = p_project), 0) + char_length(p_content) > 400000 then
    raise exception 'This project is full (400,000 characters of files). Remove a file first.' using errcode = 'P0001';
  end if;
  insert into public.ai_project_files (project_id, name, content) values (p_project, _name, p_content) returning id into _id;
  update public.ai_projects set updated_at = now() where id = p_project;
  return _id;
end $$;

create or replace function public.ai_my_project_file_delete(p_file uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  delete from public.ai_project_files f using public.ai_projects p where f.id = p_file and p.id = f.project_id and p.user_id = _uid;
  return found;
end $$;

-- Puts one of my chats in one of my projects (p_project null takes it out).
create or replace function public.ai_my_chat_set_project(p_chat uuid, p_project uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  if p_project is not null and not exists (select 1 from public.ai_projects where id = p_project and user_id = _uid) then return false; end if;
  update public.ai_chats set project_id = p_project where id = p_chat and user_id = _uid;
  return found;
end $$;

-- The chat list, as before, plus each chat's project.
create or replace function public.ai_my_chats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'updated_at', c.updated_at, 'pinned', c.pinned_at is not null, 'project', c.project_id)
      order by c.pinned_at desc nulls last, c.updated_at desc)
    from (select * from public.ai_chats where user_id = _uid order by pinned_at desc nulls last, updated_at desc limit 100) c), '[]'::jsonb);
end $$;

-- ───────────── Search inside my chats ─────────────
-- Chats whose title or messages contain the words (every word, any case), newest first, with a short piece of the
-- first matching message. At most 30.
create or replace function public.ai_my_chat_search(p_q text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _words text[]; _first text;
begin
  if _uid is null then return null; end if;
  _words := array(select distinct lower(w) from regexp_split_to_table(btrim(left(coalesce(p_q, ''), 100)), '\s+') w where char_length(w) >= 2 limit 6);
  if coalesce(array_length(_words, 1), 0) = 0 then return '[]'::jsonb; end if;
  _first := _words[1];
  return coalesce((select jsonb_agg(r order by r ->> 'updated_at' desc) from (
    select jsonb_build_object('id', c.id, 'title', c.title, 'updated_at', c.updated_at, 'project', c.project_id,
      'snippet', (select regexp_replace(substr(m.content, greatest(1, strpos(lower(m.content), _first) - 60), 180), '[[:space:]]+', ' ', 'g')
        from public.ai_messages m where m.chat_id = c.id and strpos(lower(m.content), _first) > 0 order by m.id limit 1)) r
    from public.ai_chats c
    where c.user_id = _uid
      and (select bool_and(strpos(lower(c.title), w) > 0 or exists (select 1 from public.ai_messages m where m.chat_id = c.id and strpos(lower(m.content), w) > 0)) from unnest(_words) w)
    order by c.updated_at desc limit 30) x), '[]'::jsonb);
end $$;

revoke all on function public.ai_my_projects(), public.ai_my_project_save(uuid, text, text), public.ai_my_project_delete(uuid),
  public.ai_my_project_files(uuid), public.ai_my_project_file_add(uuid, text, text), public.ai_my_project_file_delete(uuid),
  public.ai_my_chat_set_project(uuid, uuid), public.ai_my_chats(), public.ai_my_chat_search(text) from public, anon;
grant execute on function public.ai_my_projects(), public.ai_my_project_save(uuid, text, text), public.ai_my_project_delete(uuid),
  public.ai_my_project_files(uuid), public.ai_my_project_file_add(uuid, text, text), public.ai_my_project_file_delete(uuid),
  public.ai_my_chat_set_project(uuid, uuid), public.ai_my_chats(), public.ai_my_chat_search(text) to authenticated;
