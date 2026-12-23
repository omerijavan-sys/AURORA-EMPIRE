-- Astria Studio: Aurora AI's music studio (a DAW in the browser) for Pro, Ultra and Max members and Primegram admins.
--
-- studio_projects keeps each person's projects: name, tempo, key and scale, time signature, lyrics, and the arrangement
-- (tracks, clips, piano notes, drum steps, mixer settings, markers) as one JSON document checked by the edge function
-- astria-studio. Recordings are files in the private bucket astria-studio under <user id>/<project id>/.
-- studio_generations links a Create music job (ai_media_jobs, made and charged by aurora-ai-create) to the project and
-- track it was made for, and is how studio generations are counted for the hourly limit.
--
-- Tables and functions are closed to the API. The edge function calls the _studio_* functions with the service role;
-- every one of them checks first that the person may use the studio (_ai_studio_access) and only touches their own rows.

-- ---------------------------------------------------------------- who may use the studio
-- Pro or higher (rank of the Pro plan or above, plan time not run out), or a Primegram admin. Not banned or paused.
create or replace function public._ai_studio_access(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _a public.ai_accounts; _admin boolean; _p public.ai_credit_plans; _pro int; _b public.ai_blocks;
begin
  if p_uid is null or not exists (select 1 from auth.users where id = p_uid and coalesce(is_anonymous, false) = false)
     or public.connect_banned(p_uid) then
    return jsonb_build_object('ok', false, 'reason', 'signin');
  end if;
  select * into _b from public.ai_blocks where user_id = p_uid and (until is null or until > now());
  if found then return jsonb_build_object('ok', false, 'reason', 'blocked', 'until', _b.until, 'note', nullif(_b.reason, '')); end if;
  _a := public._ai_account(p_uid);   -- brings the plan up to date (a plan whose time is up is Free again)
  _admin := public._ai_credit_admin(p_uid);
  select * into _p from public.ai_credit_plans where plan = case when _admin then 'max' else _a.plan end;
  select rank into _pro from public.ai_credit_plans where plan = 'pro';
  if not _admin and _p.rank < _pro then
    return jsonb_build_object('ok', false, 'reason', 'pro', 'plan', _p.plan, 'needs', 'pro');
  end if;
  return jsonb_build_object('ok', true, 'plan', _p.plan, 'admin', _admin);
end $$;
revoke all on function public._ai_studio_access(uuid) from public, anon, authenticated;
grant execute on function public._ai_studio_access(uuid) to service_role;

-- ---------------------------------------------------------------- projects
create table if not exists public.studio_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  bpm numeric(5,1) not null default 120 check (bpm between 40 and 300),
  key_root text not null default 'C' check (key_root in ('C','C#','D','D#','E','F','F#','G','G#','A','A#','B')),
  scale text not null default 'major' check (scale in ('major','minor','dorian','phrygian','lydian','mixolydian','locrian',
    'harmonic_minor','pentatonic_major','pentatonic_minor','blues','chromatic')),
  time_sig text not null default '4/4' check (time_sig in ('2/4','3/4','4/4','5/4','6/8','7/8','12/8')),
  doc jsonb not null default '{}'::jsonb check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) <= 2000000),
  lyrics text not null default '' check (char_length(lyrics) <= 20000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_projects_user on public.studio_projects (user_id, updated_at desc);
alter table public.studio_projects enable row level security;
revoke all on public.studio_projects from public, anon, authenticated;

create table if not exists public.studio_generations (
  job_id uuid primary key references public.ai_media_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.studio_projects(id) on delete set null,
  track_id text check (track_id is null or track_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  target text not null default 'song' check (target in ('song','track')),
  placed boolean not null default false,          -- the audio has been put on the project's timeline
  created_at timestamptz not null default now()
);
create index if not exists studio_generations_user on public.studio_generations (user_id, created_at desc);
create index if not exists studio_generations_project on public.studio_generations (project_id, created_at desc);
alter table public.studio_generations enable row level security;
revoke all on public.studio_generations from public, anon, authenticated;

-- Recordings: private, read with short signed links made by astria-studio for their owner only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('astria-studio', 'astria-studio', false, 52428800,
  array['audio/webm','audio/ogg','audio/mp4','audio/aac','audio/mpeg','audio/wav','audio/x-wav'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------- the functions astria-studio calls
create or replace function public._studio_row(p public.studio_projects, p_full boolean) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'bpm', p.bpm, 'key_root', p.key_root, 'scale', p.scale,
    'time_sig', p.time_sig, 'version', p.version, 'created_at', p.created_at, 'updated_at', p.updated_at)
    || case when p_full then jsonb_build_object('doc', p.doc, 'lyrics', p.lyrics) else '{}'::jsonb end
$$;
revoke all on function public._studio_row(public.studio_projects, boolean) from public, anon, authenticated;

create or replace function public._studio_list(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid);
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  return jsonb_build_object('ok', true, 'projects', coalesce((select jsonb_agg(public._studio_row(p, false) order by p.updated_at desc)
    from public.studio_projects p where p.user_id = p_uid), '[]'::jsonb));
end $$;

create or replace function public._studio_get(p_uid uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid); _p public.studio_projects;
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  select * into _p from public.studio_projects where id = p_id and user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  return jsonb_build_object('ok', true, 'project', public._studio_row(_p, true));
end $$;

-- A new project (at most 200 a person).
create or replace function public._studio_create(p_uid uuid, p_name text, p_bpm numeric, p_key text, p_scale text, p_time_sig text,
  p_doc jsonb, p_lyrics text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid); _p public.studio_projects;
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  perform pg_advisory_xact_lock(hashtext('studio:' || p_uid::text));
  if (select count(*) from public.studio_projects where user_id = p_uid) >= 200 then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  insert into public.studio_projects (user_id, name, bpm, key_root, scale, time_sig, doc, lyrics)
  values (p_uid, btrim(p_name), p_bpm, p_key, p_scale, p_time_sig, p_doc, coalesce(p_lyrics, ''))
  returning * into _p;
  return jsonb_build_object('ok', true, 'project', public._studio_row(_p, true));
end $$;

-- Saves the whole project. p_version is the version the app last loaded or saved; when the project changed since (another
-- tab or device), nothing is saved and the newer version is returned as a conflict. p_version null overwrites.
create or replace function public._studio_save(p_uid uuid, p_id uuid, p_version int, p_name text, p_bpm numeric, p_key text,
  p_scale text, p_time_sig text, p_doc jsonb, p_lyrics text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid); _p public.studio_projects;
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  select * into _p from public.studio_projects where id = p_id and user_id = p_uid for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if p_version is not null and _p.version <> p_version then
    return jsonb_build_object('ok', false, 'reason', 'conflict', 'version', _p.version, 'updated_at', _p.updated_at);
  end if;
  update public.studio_projects set name = btrim(p_name), bpm = p_bpm, key_root = p_key, scale = p_scale, time_sig = p_time_sig,
    doc = p_doc, lyrics = coalesce(p_lyrics, ''), version = version + 1, updated_at = now()
  where id = p_id returning * into _p;
  return jsonb_build_object('ok', true, 'version', _p.version, 'updated_at', _p.updated_at);
end $$;

create or replace function public._studio_rename(p_uid uuid, p_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid); _p public.studio_projects;
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  update public.studio_projects set name = btrim(p_name), version = version + 1, updated_at = now()
  where id = p_id and user_id = p_uid returning * into _p;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  return jsonb_build_object('ok', true, 'project', public._studio_row(_p, false));
end $$;

-- A copy named p_name. Recording paths <user>/<old id>/ become <user>/<new id>/; astria-studio copies the files.
create or replace function public._studio_duplicate(p_uid uuid, p_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid); _p public.studio_projects; _n public.studio_projects; _new uuid := gen_random_uuid();
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  perform pg_advisory_xact_lock(hashtext('studio:' || p_uid::text));
  select * into _p from public.studio_projects where id = p_id and user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if (select count(*) from public.studio_projects where user_id = p_uid) >= 200 then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  insert into public.studio_projects (id, user_id, name, bpm, key_root, scale, time_sig, doc, lyrics)
  values (_new, p_uid, btrim(p_name), _p.bpm, _p.key_root, _p.scale, _p.time_sig,
    replace(_p.doc::text, p_uid::text || '/' || p_id::text || '/', p_uid::text || '/' || _new::text || '/')::jsonb, _p.lyrics)
  returning * into _n;
  return jsonb_build_object('ok', true, 'project', public._studio_row(_n, false), 'from', p_id);
end $$;

create or replace function public._studio_delete(p_uid uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid);
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  delete from public.studio_projects where id = p_id and user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Before a generation: the person may use the studio, owns the project, and has made fewer than 30 studio generations in
-- the last hour (Create music's own limits, 10 charges a minute and 3 at once, still apply in aurora-ai-create).
create or replace function public._studio_gen_check(p_uid uuid, p_project uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid); _p public.studio_projects;
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  select * into _p from public.studio_projects where id = p_project and user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  if (select count(*) from public.studio_generations where user_id = p_uid and created_at > now() - interval '1 hour') >= 30 then
    return jsonb_build_object('ok', false, 'reason', 'hourly');
  end if;
  return jsonb_build_object('ok', true, 'lyrics', _p.lyrics, 'bpm', _p.bpm, 'key_root', _p.key_root, 'scale', _p.scale, 'time_sig', _p.time_sig);
end $$;

-- Links a Create music job the person owns to their project.
create or replace function public._studio_gen_link(p_uid uuid, p_job uuid, p_project uuid, p_track text, p_target text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.ai_media_jobs where id = p_job and user_id = p_uid and kind = 'music') then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if not exists (select 1 from public.studio_projects where id = p_project and user_id = p_uid) then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  insert into public.studio_generations (job_id, user_id, project_id, track_id, target)
  values (p_job, p_uid, p_project, p_track, p_target) on conflict (job_id) do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- The project's generations (newest first, last 30), with each job's state. The edge function signs the files.
create or replace function public._studio_gen_list(p_uid uuid, p_project uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid);
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  return jsonb_build_object('ok', true, 'jobs', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object('id', j.id, 'model', j.model, 'prompt', j.prompt, 'status', case when j.status = 'saving' then 'running' else j.status end,
      'path', j.path, 'mime', j.mime, 'lyrics', j.lyrics, 'credits', j.credits, 'error', j.error, 'created_at', j.created_at,
      'track_id', g.track_id, 'target', g.target, 'placed', g.placed) as x
    from public.studio_generations g join public.ai_media_jobs j on j.id = g.job_id
    where g.user_id = p_uid and g.project_id = p_project order by g.created_at desc limit 30) s), '[]'::jsonb));
end $$;

-- Generated audio the person owns and that is done, for signing (only their own, only from studio generations or Create music).
create or replace function public._studio_jobs(p_uid uuid, p_jobs uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid);
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  return jsonb_build_object('ok', true, 'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'path', j.path, 'mime', j.mime))
    from public.ai_media_jobs j where j.id = any(p_jobs[1:500]) and j.user_id = p_uid and j.kind = 'music' and j.status = 'done' and j.path is not null), '[]'::jsonb));
end $$;

create or replace function public._studio_gen_placed(p_uid uuid, p_job uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ok jsonb := public._ai_studio_access(p_uid);
begin
  if not (_ok->>'ok')::boolean then return _ok; end if;
  update public.studio_generations set placed = true where job_id = p_job and user_id = p_uid;
  return jsonb_build_object('ok', found);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public._studio_list(uuid)', 'public._studio_get(uuid, uuid)',
    'public._studio_create(uuid, text, numeric, text, text, text, jsonb, text)',
    'public._studio_save(uuid, uuid, int, text, numeric, text, text, text, jsonb, text)',
    'public._studio_rename(uuid, uuid, text)', 'public._studio_duplicate(uuid, uuid, text)', 'public._studio_delete(uuid, uuid)',
    'public._studio_gen_check(uuid, uuid)', 'public._studio_gen_link(uuid, uuid, uuid, text, text)',
    'public._studio_gen_list(uuid, uuid)', 'public._studio_jobs(uuid, uuid[])', 'public._studio_gen_placed(uuid, uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
