-- Aurora Video Studio: a video editor inside Aurora AI (/ai/video-studio).
--
-- vstudio_plan_limits   what each Aurora AI plan gets in the studio: upload size per project, export height (720, 1080,
--                      2160), the Free watermark, how long untouched projects are kept, which AI tools, version history.
-- vstudio_projects      one row a project: its timeline (data, the editor's JSON), name, aspect ratio, when it expires.
-- vstudio_media         every file of a project (uploads, AI results, voiceovers, exports, frames sent to AI tools) and
--                      where it is stored: Supabase Storage (bucket aurora-studio, files over 45 MB in numbered parts) or
--                      Cloudflare R2 (one object, multipart upload). Files are only reached with short signed links.
-- vstudio_versions      Pro: saved snapshots of a project's timeline (last 30).
-- vstudio_tools         each AI tool, the plan it needs and its credits (per run, per second or per minute).
-- vstudio_jobs          each AI tool run: the charge in ai_credit_transactions (given back when it fails) and its result.
--
-- Tables are closed to the API. The app reads and saves its own projects with the vstudio_* functions below (keyed on
-- auth.uid(); anonymous and banned people get nothing). Uploads, deletes, AI tools and the cleanup of expired projects go
-- through the edge function aurora-studio with the service role (_vstudio_* functions).

-- ---------------------------------------------------------------- plan limits
create table if not exists public.vstudio_plan_limits (
  plan text primary key references public.ai_credit_plans(plan),
  project_bytes bigint not null check (project_bytes > 0),   -- all uploads of one project together
  file_bytes bigint not null check (file_bytes > 0),         -- one upload
  max_height integer not null check (max_height in (720, 1080, 2160)),
  watermark boolean not null,
  keep_days integer check (keep_days is null or keep_days > 0),   -- null: kept until deleted
  ai_level integer not null check (ai_level between 0 and 2), -- 0 none, 1 basic (generate, captions, voice), 2 every tool
  versions boolean not null
);
alter table public.vstudio_plan_limits enable row level security;
revoke all on public.vstudio_plan_limits from public, anon, authenticated;
insert into public.vstudio_plan_limits (plan, project_bytes, file_bytes, max_height, watermark, keep_days, ai_level, versions) values
  ('free',  104857600,   104857600,  720,  true,  7,    0, false),
  ('lite',  1073741824,  1073741824, 1080, false, 90,   1, false),
  ('pro',   5368709120,  5368709120, 2160, false, null, 2, true),
  ('ultra', 5368709120,  5368709120, 2160, false, null, 2, true),
  ('max',   5368709120,  5368709120, 2160, false, null, 2, true)
on conflict (plan) do nothing;

-- ---------------------------------------------------------------- projects and media
create table if not exists public.vstudio_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  aspect text not null default '9:16' check (aspect in ('9:16','16:9','1:1','4:5')),
  data jsonb not null default '{}'::jsonb,
  duration real not null default 0,
  thumb_media uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz
);
create index if not exists vstudio_projects_user on public.vstudio_projects (user_id, updated_at desc);
create index if not exists vstudio_projects_expiry on public.vstudio_projects (expires_at) where expires_at is not null;
alter table public.vstudio_projects enable row level security;
revoke all on public.vstudio_projects from public, anon, authenticated;

create table if not exists public.vstudio_media (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.vstudio_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('video','image','audio')),
  source text not null default 'upload' check (source in ('upload','ai','voice','tts','export','frame')),
  name text not null check (char_length(name) between 1 and 120),
  mime text not null,
  bytes bigint not null check (bytes > 0),
  store text not null check (store in ('supabase','r2')),
  path text not null,                  -- <user>/<project>/<media id>; parts are <path>.p0, .p1 … (Supabase)
  parts integer not null default 1 check (parts between 1 and 200),
  upload_id text,                      -- R2 multipart upload
  proxy_path text, proxy_bytes bigint, -- a small 540p copy for smooth editing
  thumb_path text,
  duration real, width integer, height integer, has_audio boolean,
  peaks jsonb,                         -- waveform: up to 2,000 numbers 0..1
  status text not null default 'uploading' check (status in ('uploading','ready')),
  created_at timestamptz not null default now()
);
create index if not exists vstudio_media_project on public.vstudio_media (project_id, created_at);
create index if not exists vstudio_media_user on public.vstudio_media (user_id, created_at desc);
create index if not exists vstudio_media_path on public.vstudio_media (path);
alter table public.vstudio_media enable row level security;
revoke all on public.vstudio_media from public, anon, authenticated;

create table if not exists public.vstudio_versions (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.vstudio_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default '',
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists vstudio_versions_project on public.vstudio_versions (project_id, created_at desc);
alter table public.vstudio_versions enable row level security;
revoke all on public.vstudio_versions from public, anon, authenticated;

-- ---------------------------------------------------------------- AI tools
create table if not exists public.vstudio_tools (
  id text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  name text not null,
  min_plan text not null references public.ai_credit_plans(plan),
  credits integer not null check (credits between 0 and 20000),  -- per unit; 0 = the chosen video model's credits
  unit text not null check (unit in ('model','second','minute','chars500')),
  max_units integer not null default 1 check (max_units > 0),
  provider text not null check (provider in ('openrouter','groq','google')),
  provider_model text not null default '',
  enabled boolean not null default true,
  sort integer not null default 0
);
alter table public.vstudio_tools enable row level security;
revoke all on public.vstudio_tools from public, anon, authenticated;
-- Credits are about 1,500 a US dollar, as for Create video. FLUX Video Edit costs $0.03 a second (60 credits);
-- FLUX Video Upscale $0.035 a megapixel-second (1080p 150 a second, 4K 600 a second). Captions and voices are cheap.
insert into public.vstudio_tools (id, name, min_plan, credits, unit, max_units, provider, provider_model, sort) values
  ('generate',     'AI generate clip',     'lite', 0,   'model',    1,   'openrouter', '',                                  10),
  ('captions',     'Auto captions',        'lite', 10,  'minute',   30,  'groq',       'whisper-large-v3-turbo',            20),
  ('tts',          'Text to speech',       'lite', 20,  'chars500', 10,  'google',     'gemini-2.5-flash-preview-tts',      30),
  ('image_video',  'Image to video',       'pro',  0,   'model',    1,   'openrouter', '',                                  40),
  ('extend',       'Extend clip',          'pro',  0,   'model',    1,   'openrouter', '',                                  50),
  ('broll',        'AI B-roll',            'pro',  0,   'model',    1,   'openrouter', '',                                  60),
  ('green_screen', 'Remove background',    'pro',  60,  'second',   15,  'openrouter', 'black-forest-labs/flux-video-edit', 70),
  ('replace_bg',   'Replace background',   'pro',  60,  'second',   15,  'openrouter', 'black-forest-labs/flux-video-edit', 80),
  ('enhance',      'Enhance face and quality', 'pro', 60, 'second', 15,  'openrouter', 'black-forest-labs/flux-video-edit', 90),
  ('upscale_1080', 'Upscale to 1080p',     'pro',  150, 'second',   10,  'openrouter', 'black-forest-labs/flux-video-upscale', 100),
  ('upscale_4k',   'Upscale to 4K',        'pro',  600, 'second',   10,  'openrouter', 'black-forest-labs/flux-video-upscale', 110)
on conflict (id) do nothing;

create table if not exists public.vstudio_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.vstudio_projects(id) on delete cascade,
  tool text not null references public.vstudio_tools(id),
  model text,                         -- ai_media_models id for the video models
  prompt text not null default '' check (char_length(prompt) <= 2000),
  units integer not null default 1,
  credits integer not null default 0,
  tx bigint,
  status text not null default 'running' check (status in ('running','saving','done','failed')),
  provider_job text,
  result_media uuid references public.vstudio_media(id) on delete set null,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vstudio_jobs_user on public.vstudio_jobs (user_id, created_at desc);
alter table public.vstudio_jobs enable row level security;
revoke all on public.vstudio_jobs from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('aurora-studio', 'aurora-studio', false, 52428800)
on conflict (id) do nothing;

-- ---------------------------------------------------------------- what a person gets
-- Their plan as it is now (an ended plan is Free again) and its limits; Primegram admins get Max.
create or replace function public._vstudio_limits(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _a public.ai_accounts; _admin boolean; _plan text; _l public.vstudio_plan_limits; _p public.ai_credit_plans;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user and coalesce(is_anonymous, false) = false)
     or public.connect_banned(p_user) then
    return null;
  end if;
  _a := public._ai_account(p_user);
  _admin := public._ai_credit_admin(p_user);
  _plan := case when _admin then 'max' else _a.plan end;
  select * into _l from public.vstudio_plan_limits where plan = _plan;
  select * into _p from public.ai_credit_plans where plan = _plan;
  return jsonb_build_object('plan', _plan, 'plan_name', _p.name, 'rank', _p.rank, 'admin', _admin,
    'project_bytes', _l.project_bytes, 'file_bytes', _l.file_bytes, 'max_height', _l.max_height, 'watermark', _l.watermark,
    'keep_days', _l.keep_days, 'ai_level', _l.ai_level, 'versions', _l.versions,
    'blocked', exists (select 1 from public.ai_blocks where user_id = p_user and (until is null or until > now())));
end $$;
revoke all on function public._vstudio_limits(uuid) from public, anon, authenticated;
grant execute on function public._vstudio_limits(uuid) to service_role;

create or replace function public._vstudio_expiry(p_user uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare _l jsonb := public._vstudio_limits(p_user);
begin
  if _l is null or _l->>'keep_days' is null then return null; end if;
  return now() + make_interval(days => (_l->>'keep_days')::int);
end $$;
revoke all on function public._vstudio_expiry(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- for the app (own projects only)
create or replace function public.vstudio_my_limits() returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return public._vstudio_limits(_uid);
end $$;
revoke all on function public.vstudio_my_limits() from public, anon;
grant execute on function public.vstudio_my_limits() to authenticated;

create or replace function public.vstudio_my_projects() returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'aspect', p.aspect, 'duration', p.duration,
      'thumb_media', p.thumb_media, 'created_at', p.created_at, 'updated_at', p.updated_at, 'expires_at', p.expires_at,
      'bytes', (select coalesce(sum(m.bytes), 0) from public.vstudio_media m where m.project_id = p.id and m.source <> 'export'))
    order by p.updated_at desc)
    from public.vstudio_projects p where p.user_id = _uid and (p.expires_at is null or p.expires_at > now())), '[]'::jsonb);
end $$;
revoke all on function public.vstudio_my_projects() from public, anon;
grant execute on function public.vstudio_my_projects() to authenticated;

create or replace function public.vstudio_project_create(p_name text, p_aspect text default '9:16') returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _p public.vstudio_projects; _name text := left(btrim(coalesce(p_name, '')), 80);
begin
  if _uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if _name = '' then _name := 'Untitled project'; end if;
  if p_aspect not in ('9:16','16:9','1:1','4:5') then raise exception 'Choose 9:16, 16:9, 1:1 or 4:5'; end if;
  if (select count(*) from public.vstudio_projects where user_id = _uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You made a lot of projects in the last hour. Try again later.';
  end if;
  if (select count(*) from public.vstudio_projects where user_id = _uid) >= 300 then raise exception 'You have 300 projects. Delete some first.'; end if;
  insert into public.vstudio_projects (user_id, name, aspect, expires_at) values (_uid, _name, p_aspect, public._vstudio_expiry(_uid))
  returning * into _p;
  return to_jsonb(_p) - 'user_id';
end $$;
revoke all on function public.vstudio_project_create(text, text) from public, anon;
grant execute on function public.vstudio_project_create(text, text) to authenticated;

-- The project and its ready media (without links: aurora-studio signs those).
create or replace function public.vstudio_project_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _p public.vstudio_projects;
begin
  if _uid is null then return null; end if;
  select * into _p from public.vstudio_projects where id = p_id and user_id = _uid and (expires_at is null or expires_at > now());
  if not found then return null; end if;
  return jsonb_build_object('project', to_jsonb(_p) - 'user_id',
    'media', coalesce((select jsonb_agg(to_jsonb(m) - 'user_id' - 'path' - 'upload_id' - 'proxy_path' - 'thumb_path'
        || jsonb_build_object('proxy', m.proxy_path is not null, 'thumb', m.thumb_path is not null) order by m.created_at)
      from public.vstudio_media m where m.project_id = p_id and m.status = 'ready' and m.source <> 'frame'), '[]'::jsonb));
end $$;
revoke all on function public.vstudio_project_get(uuid) from public, anon;
grant execute on function public.vstudio_project_get(uuid) to authenticated;

-- Autosave: the timeline (at most 2 MB), name, aspect ratio and length. Moves the Free/Lite expiry on.
-- p_version true (Pro) also keeps a snapshot, at most one a minute, the last 30.
create or replace function public.vstudio_project_save(p_id uuid, p_data jsonb, p_name text default null, p_aspect text default null,
  p_duration real default null, p_thumb uuid default null, p_version boolean default false, p_label text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _p public.vstudio_projects; _l jsonb; _kept boolean := false;
begin
  if _uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Bad project'; end if;
  if octet_length(p_data::text) > 2097152 then raise exception 'This project is too big to save (over 2 MB of timeline).'; end if;
  if p_aspect is not null and p_aspect not in ('9:16','16:9','1:1','4:5') then raise exception 'Choose 9:16, 16:9, 1:1 or 4:5'; end if;
  if p_thumb is not null and not exists (select 1 from public.vstudio_media where id = p_thumb and project_id = p_id and user_id = _uid) then p_thumb := null; end if;
  update public.vstudio_projects set data = p_data,
      name = coalesce(nullif(left(btrim(coalesce(p_name, '')), 80), ''), name),
      aspect = coalesce(p_aspect, aspect),
      duration = greatest(0, least(coalesce(p_duration, duration), 86400)),
      thumb_media = coalesce(p_thumb, thumb_media),
      updated_at = now(), expires_at = public._vstudio_expiry(_uid)
    where id = p_id and user_id = _uid and (expires_at is null or expires_at > now())
    returning * into _p;
  if not found then raise exception 'Project not found'; end if;
  if p_version then
    _l := public._vstudio_limits(_uid);
    if coalesce((_l->>'versions')::boolean, false)
       and not exists (select 1 from public.vstudio_versions where project_id = p_id and created_at > now() - interval '1 minute') then
      insert into public.vstudio_versions (project_id, user_id, label, data) values (p_id, _uid, left(coalesce(p_label, ''), 60), p_data);
      delete from public.vstudio_versions where project_id = p_id and id not in
        (select id from public.vstudio_versions where project_id = p_id order by created_at desc limit 30);
      _kept := true;
    end if;
  end if;
  return jsonb_build_object('updated_at', _p.updated_at, 'expires_at', _p.expires_at, 'version', _kept);
end $$;
revoke all on function public.vstudio_project_save(uuid, jsonb, text, text, real, uuid, boolean, text) from public, anon;
grant execute on function public.vstudio_project_save(uuid, jsonb, text, text, real, uuid, boolean, text) to authenticated;

create or replace function public.vstudio_project_rename(p_id uuid, p_name text) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _name text := left(btrim(coalesce(p_name, '')), 80);
begin
  if _uid is null or _name = '' then return false; end if;
  update public.vstudio_projects set name = _name, updated_at = now() where id = p_id and user_id = _uid;
  return found;
end $$;
revoke all on function public.vstudio_project_rename(uuid, text) from public, anon;
grant execute on function public.vstudio_project_rename(uuid, text) to authenticated;

-- A copy with the same timeline; its media rows point at the same files (a file is deleted with its last row).
create or replace function public.vstudio_project_duplicate(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _src public.vstudio_projects; _p public.vstudio_projects; _map jsonb := '{}'::jsonb;
  _m public.vstudio_media; _new uuid; _data text;
begin
  if _uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into _src from public.vstudio_projects where id = p_id and user_id = _uid and (expires_at is null or expires_at > now());
  if not found then raise exception 'Project not found'; end if;
  if (select count(*) from public.vstudio_projects where user_id = _uid) >= 300 then raise exception 'You have 300 projects. Delete some first.'; end if;
  insert into public.vstudio_projects (user_id, name, aspect, data, duration, expires_at)
  values (_uid, left(_src.name || ' copy', 80), _src.aspect, '{}'::jsonb, _src.duration, public._vstudio_expiry(_uid)) returning * into _p;
  _data := _src.data::text;
  for _m in select * from public.vstudio_media where project_id = p_id and status = 'ready' and source <> 'frame' loop
    _new := gen_random_uuid();
    insert into public.vstudio_media (id, project_id, user_id, kind, source, name, mime, bytes, store, path, parts, proxy_path, proxy_bytes,
      thumb_path, duration, width, height, has_audio, peaks, status, created_at)
    values (_new, _p.id, _uid, _m.kind, _m.source, _m.name, _m.mime, _m.bytes, _m.store, _m.path, _m.parts, _m.proxy_path, _m.proxy_bytes,
      _m.thumb_path, _m.duration, _m.width, _m.height, _m.has_audio, _m.peaks, 'ready', _m.created_at);
    _data := replace(_data, _m.id::text, _new::text);
    if _src.thumb_media = _m.id then update public.vstudio_projects set thumb_media = _new where id = _p.id; end if;
  end loop;
  update public.vstudio_projects set data = _data::jsonb where id = _p.id returning * into _p;
  return to_jsonb(_p) - 'user_id' - 'data';
end $$;
revoke all on function public.vstudio_project_duplicate(uuid) from public, anon;
grant execute on function public.vstudio_project_duplicate(uuid) to authenticated;

create or replace function public.vstudio_media_rename(p_id uuid, p_name text) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _name text := left(btrim(coalesce(p_name, '')), 120);
begin
  if _uid is null or _name = '' then return false; end if;
  update public.vstudio_media set name = _name where id = p_id and user_id = _uid;
  return found;
end $$;
revoke all on function public.vstudio_media_rename(uuid, text) from public, anon;
grant execute on function public.vstudio_media_rename(uuid, text) to authenticated;

create or replace function public.vstudio_versions_list(p_project uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'label', v.label, 'created_at', v.created_at) order by v.created_at desc)
    from public.vstudio_versions v where v.project_id = p_project and v.user_id = _uid), '[]'::jsonb);
end $$;
revoke all on function public.vstudio_versions_list(uuid) from public, anon;
grant execute on function public.vstudio_versions_list(uuid) to authenticated;

create or replace function public.vstudio_version_get(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return (select v.data from public.vstudio_versions v where v.id = p_id and v.user_id = _uid);
end $$;
revoke all on function public.vstudio_version_get(bigint) from public, anon;
grant execute on function public.vstudio_version_get(bigint) to authenticated;

-- ---------------------------------------------------------------- uploads (server only)
-- Before an upload: the project is the person's, the type is one the studio takes, the file and the project's total fit
-- the plan, at most 120 uploads an hour. Exports and AI results don't count toward the project's upload total.
create or replace function public._vstudio_upload_start(p_user uuid, p_project uuid, p_kind text, p_source text, p_mime text,
  p_bytes bigint, p_name text, p_store text, p_parts integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _l jsonb := public._vstudio_limits(p_user); _used bigint; _m public.vstudio_media; _id uuid := gen_random_uuid();
begin
  if _l is null then return jsonb_build_object('ok', false, 'reason', 'signin'); end if;
  if (_l->>'blocked')::boolean then return jsonb_build_object('ok', false, 'reason', 'blocked'); end if;
  if not exists (select 1 from public.vstudio_projects where id = p_project and user_id = p_user and (expires_at is null or expires_at > now())) then
    return jsonb_build_object('ok', false, 'reason', 'project');
  end if;
  if p_kind not in ('video','image','audio') or p_source not in ('upload','voice','export','frame') then
    return jsonb_build_object('ok', false, 'reason', 'type');
  end if;
  if p_bytes is null or p_bytes <= 0 then return jsonb_build_object('ok', false, 'reason', 'empty'); end if;
  if (select count(*) from public.vstudio_media where user_id = p_user and created_at > now() - interval '1 hour') >= 120 then
    return jsonb_build_object('ok', false, 'reason', 'fast');
  end if;
  if p_source in ('upload','voice') then
    if p_bytes > (_l->>'file_bytes')::bigint then
      return jsonb_build_object('ok', false, 'reason', 'file', 'limit', (_l->>'file_bytes')::bigint, 'plan', _l->>'plan');
    end if;
    select coalesce(sum(bytes), 0) into _used from public.vstudio_media where project_id = p_project and source in ('upload','voice');
    if _used + p_bytes > (_l->>'project_bytes')::bigint then
      return jsonb_build_object('ok', false, 'reason', 'project_full', 'limit', (_l->>'project_bytes')::bigint, 'used', _used, 'plan', _l->>'plan');
    end if;
  elsif p_source = 'export' then
    if p_bytes > 4294967296 then return jsonb_build_object('ok', false, 'reason', 'file', 'limit', 4294967296, 'plan', _l->>'plan'); end if;
    if (select count(*) from public.vstudio_media where user_id = p_user and source = 'export' and created_at > now() - interval '1 hour') >= 30 then
      return jsonb_build_object('ok', false, 'reason', 'fast');
    end if;
  elsif p_bytes > 52428800 then   -- frames and clips sent to AI tools
    return jsonb_build_object('ok', false, 'reason', 'file', 'limit', 52428800, 'plan', _l->>'plan');
  end if;
  insert into public.vstudio_media (id, project_id, user_id, kind, source, name, mime, bytes, store, path, parts)
  values (_id, p_project, p_user, p_kind, p_source, left(coalesce(nullif(btrim(p_name), ''), 'Untitled'), 120), p_mime, p_bytes, p_store,
    p_user::text || '/' || p_project::text || '/' || _id::text, greatest(1, least(coalesce(p_parts, 1), 200)))
  returning * into _m;
  return jsonb_build_object('ok', true, 'media', to_jsonb(_m), 'limits', _l);
end $$;
revoke all on function public._vstudio_upload_start(uuid, uuid, text, text, text, bigint, text, text, integer) from public, anon, authenticated;
grant execute on function public._vstudio_upload_start(uuid, uuid, text, text, text, bigint, text, text, integer) to service_role;

-- The sizes Supabase Storage has for a path's objects (to check an upload is what was announced).
create or replace function public._vstudio_object_sizes(p_prefix text) returns jsonb
language sql stable security definer set search_path = public, storage as $$
  select coalesce(jsonb_object_agg(o.name, coalesce((o.metadata->>'size')::bigint, 0)), '{}'::jsonb)
  from storage.objects o where o.bucket_id = 'aurora-studio' and o.name like p_prefix || '%';
$$;
revoke all on function public._vstudio_object_sizes(text) from public, anon, authenticated;
grant execute on function public._vstudio_object_sizes(text) to service_role;

-- ---------------------------------------------------------------- charging for AI tools (server only)
-- The same checks and order as _ai_media_charge (sign-in, block, plan, 10 or 20 charges a minute, plan credits first then
-- top-up; Primegram admins are not charged). A tool priced per model costs the chosen video model's credits, and needs
-- both the tool's plan and the model's plan. At most 3 studio AI runs at a time.
create or replace function public._vstudio_charge(p_user uuid, p_tool text, p_units integer default 1, p_model text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _a public.ai_accounts; _t public.vstudio_tools; _m public.ai_media_models; _p public.ai_credit_plans; _need public.ai_credit_plans;
  _admin boolean; _cost int; _plan_left int; _fp int; _ft int; _tx bigint; _b public.ai_blocks; _per_min int; _units int; _lv int;
  _l public.vstudio_plan_limits;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user and coalesce(is_anonymous, false) = false)
     or public.connect_banned(p_user) then
    return jsonb_build_object('ok', false, 'reason', 'signin');
  end if;
  select * into _b from public.ai_blocks where user_id = p_user and (until is null or until > now());
  if found then return jsonb_build_object('ok', false, 'reason', 'blocked', 'until', _b.until, 'note', nullif(_b.reason, '')); end if;
  select * into _t from public.vstudio_tools where id = p_tool and enabled;
  if not found then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;
  _units := greatest(1, coalesce(p_units, 1));
  if _units > _t.max_units then return jsonb_build_object('ok', false, 'reason', 'too_long', 'max', _t.max_units, 'unit', _t.unit); end if;
  if _t.unit = 'model' then
    select * into _m from public.ai_media_models where id = p_model and kind = 'video' and enabled;
    if not found then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;
    _units := 1;
  end if;

  _a := public._ai_account(p_user);   -- locks the row: charges for one person happen one at a time
  _admin := public._ai_credit_admin(p_user);
  select * into _p from public.ai_credit_plans where plan = case when _admin then 'max' else _a.plan end;
  select * into _need from public.ai_credit_plans where plan = _t.min_plan;
  if _t.unit = 'model' and (select rank from public.ai_credit_plans where plan = _m.min_plan) > _need.rank then
    select * into _need from public.ai_credit_plans where plan = _m.min_plan;
  end if;
  if _need.rank > _p.rank then
    return jsonb_build_object('ok', false, 'reason', 'model', 'plan', _p.plan, 'needs', _need.plan, 'needs_name', _need.name,
      'tool', _t.id, 'tool_name', coalesce(_m.name, _t.name));
  end if;
  _per_min := case when _p.rank >= 3 then 20 else 10 end;
  if (select count(*) from public.ai_credit_transactions where user_id = p_user and kind = 'charge' and at > clock_timestamp() - interval '1 minute') >= _per_min then
    return jsonb_build_object('ok', false, 'reason', 'fast', 'plan', _p.plan);
  end if;
  if (select count(*) from public.vstudio_jobs where user_id = p_user and status in ('running','saving') and created_at > now() - interval '30 minutes') >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;

  _cost := case when _t.unit = 'model' then _m.credits else _t.credits * _units end;
  if _admin then
    _fp := 0; _ft := 0;
  else
    _plan_left := case when _a.plan = 'free' then greatest(_p.daily_credits - _a.daily_credits_used, 0) else _a.credits_balance end;
    if _plan_left + _a.topup_credits < _cost then
      return jsonb_build_object('ok', false, 'reason', 'credits', 'cost', _cost, 'tool', _t.id) || public._ai_account_json(_a);
    end if;
    _fp := least(_plan_left, _cost); _ft := _cost - _fp;
    if _a.plan = 'free' then
      update public.ai_accounts set daily_credits_used = daily_credits_used + _fp, topup_credits = topup_credits - _ft, updated_at = now()
        where user_id = p_user returning * into _a;
    else
      update public.ai_accounts set credits_balance = credits_balance - _fp, topup_credits = topup_credits - _ft, updated_at = now()
        where user_id = p_user returning * into _a;
    end if;
  end if;
  insert into public.ai_credit_transactions (user_id, kind, model, amount, from_plan, from_topup, long, plan, balance_after, topup_after, note)
  values (p_user, 'charge', coalesce(_m.id, 'studio-' || _t.id), -(_fp + _ft), -_fp, -_ft, false, _p.plan, _a.credits_balance, _a.topup_credits,
    case when _admin then 'admin: not charged' else 'studio ' || _t.id end)
  returning id into _tx;
  return jsonb_build_object('ok', true, 'tx', _tx, 'cost', _fp + _ft, 'units', _units, 'tool', _t.id,
    'provider_model', coalesce(_m.provider_model, _t.provider_model)) || public._ai_account_json(_a);
end $$;
revoke all on function public._vstudio_charge(uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public._vstudio_charge(uuid, text, integer, text) to service_role;

-- The tools and their prices for the app (no provider names).
create or replace function public.vstudio_tools_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'min_plan', min_plan, 'credits', credits, 'unit', unit, 'max_units', max_units) order by sort), '[]'::jsonb)
  from public.vstudio_tools where enabled;
$$;
revoke all on function public.vstudio_tools_list() from public;
grant execute on function public.vstudio_tools_list() to anon, authenticated;

-- ---------------------------------------------------------------- cleanup (server only)
-- Takes away expired projects, uploads that never finished (a day), frames sent to AI tools (a day) and jobs over a
-- week old. Returns the stored files no remaining row uses, for aurora-studio to delete.
create or replace function public._vstudio_cleanup(p_limit integer default 200) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _gone jsonb := '[]'::jsonb; _r record;
begin
  create temp table if not exists _vstudio_dead (store text, path text, parts int, upload_id text, proxy_path text, thumb_path text) on commit drop;
  delete from _vstudio_dead;
  with dead_projects as (
    select id from public.vstudio_projects where expires_at is not null and expires_at <= now() limit p_limit
  ), dead as (
    delete from public.vstudio_media m
    where m.project_id in (select id from dead_projects)
       or (m.status = 'uploading' and m.created_at < now() - interval '1 day')
       or (m.source = 'frame' and m.created_at < now() - interval '1 day')
    returning m.store, m.path, m.parts, m.upload_id, m.proxy_path, m.thumb_path
  )
  insert into _vstudio_dead select * from dead;
  delete from public.vstudio_projects where expires_at is not null and expires_at <= now()
    and id not in (select project_id from public.vstudio_media);
  delete from public.vstudio_jobs where created_at < now() - interval '7 days' and status in ('done','failed');
  for _r in select distinct d.* from _vstudio_dead d
            where not exists (select 1 from public.vstudio_media m where m.path = d.path) loop
    _gone := _gone || jsonb_build_array(jsonb_build_object('store', _r.store, 'path', _r.path, 'parts', _r.parts, 'upload_id', _r.upload_id,
      'proxy_path', _r.proxy_path, 'thumb_path', _r.thumb_path));
  end loop;
  return _gone;
end $$;
revoke all on function public._vstudio_cleanup(integer) from public, anon, authenticated;
grant execute on function public._vstudio_cleanup(integer) to service_role;

-- ---------------------------------------------------------------- admin
create or replace function public.ai_admin_vstudio_tools() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _admin uuid := public._ai_admin();
begin
  return coalesce((select jsonb_agg(to_jsonb(t) || jsonb_build_object('runs_30d',
      (select count(*) from public.vstudio_jobs j where j.tool = t.id and j.status = 'done' and j.created_at > now() - interval '30 days')) order by t.sort)
    from public.vstudio_tools t), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_vstudio_tools() from public, anon;
grant execute on function public.ai_admin_vstudio_tools() to authenticated;

create or replace function public.ai_admin_set_vstudio_tool(p_tool text, p_enabled boolean default null, p_credits int default null, p_plan text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _t public.vstudio_tools;
begin
  if p_credits is not null and (p_credits < 0 or p_credits > 20000) then raise exception 'Choose 0 to 20000 credits'; end if;
  if p_plan is not null and not exists (select 1 from public.ai_credit_plans where plan = p_plan) then raise exception 'No such plan'; end if;
  update public.vstudio_tools set enabled = coalesce(p_enabled, enabled), credits = coalesce(p_credits, credits), min_plan = coalesce(p_plan, min_plan)
  where id = p_tool returning * into _t;
  if not found then raise exception 'No such tool'; end if;
  insert into public.ai_admin_log (admin_id, action, detail)
  values (_admin, 'vstudio_tool_set', jsonb_build_object('tool', p_tool, 'enabled', _t.enabled, 'credits', _t.credits, 'plan', _t.min_plan));
  return to_jsonb(_t);
end $$;
revoke all on function public.ai_admin_set_vstudio_tool(text, boolean, int, text) from public, anon;
grant execute on function public.ai_admin_set_vstudio_tool(text, boolean, int, text) to authenticated;
