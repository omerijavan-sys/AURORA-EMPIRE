-- Aurora AI: pictures, videos and music made with outside AI models (Create image, Create video, Create music).
-- ai_media_models is Java Prime's list for each kind, in his order and with his plans (Free, Lite, Pro). Each row
-- says which provider makes it (OpenRouter for video and pictures, Google's Gemini API for Lyria music, Ideogram's own
-- API for Ideogram), the provider's own name for the model, the fixed settings it is asked for (length, resolution,
-- sound) and the credits one creation costs. Credits are set to cover what the provider charges for those settings
-- (about 1,500 credits a US dollar, so a Lite credit at about KSh 0.10 keeps a margin). The "Astria" rows are Aurora's
-- flagship names: Astria Video uses Veo 3.1, Astria Image uses Nano Banana Pro, Astria Music uses Lyria 4.
-- ai_media_jobs keeps each creation: who asked, the prompt, the provider's job, the file in the private bucket
-- aurora-ai-media, and the charge (given back with ai_credit_refund when making it fails).
-- Everything here is closed to the API. The edge function aurora-ai-create reads and writes it with the service role.

create table if not exists public.ai_media_models (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  kind text not null check (kind in ('image','video','music')),
  name text not null,
  maker text not null,                          -- whose logo shows beside it (public/logos/<maker>.svg)
  provider text not null check (provider in ('openrouter','google','ideogram')),
  provider_model text not null,
  settings jsonb not null default '{}'::jsonb,  -- video: duration, resolution, aspect_ratio, audio; image: modalities
  min_plan text not null references public.ai_credit_plans(plan),
  credits integer not null check (credits between 0 and 20000),
  enabled boolean not null default true,
  sort integer not null default 0,
  tagline text not null default ''
);
alter table public.ai_media_models enable row level security;
revoke all on public.ai_media_models from public, anon, authenticated;

-- Inserted once; later edits (credits, plans, switching off) are kept when this migration runs again.
insert into public.ai_media_models (id, kind, name, maker, provider, provider_model, settings, min_plan, credits, sort, tagline) values
  -- Video. Lite
  ('grok-imagine-lite-video', 'video', 'Grok Imagine Lite', 'xai',       'openrouter', 'x-ai/grok-imagine-video-1.5-lite', '{"duration":6,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'lite', 270,  10, 'Quick clips with sound'),
  ('veo-lite',               'video', 'Veo Lite',           'google',    'openrouter', 'google/veo-3.1-lite',              '{"duration":6,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'lite', 450,  20, 'Google''s light video model'),
  ('gemini-omni-flash',      'video', 'Gemini Omni Flash',  'google',    'openrouter', 'google/gemini-omni-1.2-flash',     '{"duration":5,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'lite', 530,  30, 'Fast video with sound'),
  ('seedance-mini',          'video', 'Seedance Mini',      'bytedance', 'openrouter', 'bytedance/seedance-2.0-mini',      '{"duration":5,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'lite', 570,  40, 'ByteDance''s small video model'),
  ('wan-3',                  'video', 'Wan 3.0',            'alibaba',   'openrouter', 'alibaba/wan-3.0',                  '{"duration":5,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'lite', 750,  50, 'Alibaba''s video model'),
  ('hailuo-max',             'video', 'Hailuo Max',         'minimax',   'openrouter', 'minimax/hailuo-3-max',             '{"duration":6,"resolution":"768p","aspect_ratio":"16:9"}',              'lite', 720,  60, 'Smooth motion, no sound'),
  ('grok-imagine-video',     'video', 'Grok Imagine',       'xai',       'openrouter', 'x-ai/grok-imagine-video-1.5',      '{"duration":6,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'lite', 1260, 70, 'xAI''s video model'),
  ('muse-video-2',           'video', 'Muse Video 2',       'meta',      'openrouter', 'meta/muse-video-2',                '{"duration":5,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'lite', 600,  80, 'Meta''s video model'),
  -- Video. Pro
  ('hailuo-3',               'video', 'Hailuo 3',           'minimax',   'openrouter', 'minimax/hailuo-3',                 '{"duration":6,"resolution":"2K","aspect_ratio":"16:9","audio":true}',   'pro',  1170, 110, 'Sharp 2K video'),
  ('seedance-2',             'video', 'Seedance 2.0',       'bytedance', 'openrouter', 'bytedance/seedance-2.0',           '{"duration":5,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'pro',  1140, 120, 'Cinematic scenes'),
  ('veo-fast',               'video', 'Veo Fast',           'google',    'openrouter', 'google/veo-3.1-fast',              '{"duration":6,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'pro',  900,  130, 'Veo 3.1, faster'),
  ('runway-gen-4-5',         'video', 'Runway Gen-4.5',     'runway',    'openrouter', 'runway/gen-4.5',                   '{"duration":5,"resolution":"720p","aspect_ratio":"16:9"}',              'pro',  900,  140, 'Runway''s film model, no sound'),
  ('flux-video',             'video', 'FLUX Video',         'bfl',       'openrouter', 'black-forest-labs/flux-3-1-video', '{"duration":5,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'pro',  900,  150, 'Black Forest Labs'' video model'),
  ('seedance-2-5',           'video', 'Seedance 2.5',       'bytedance', 'openrouter', 'bytedance/seedance-2.5',           '{"duration":5,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'pro',  1740, 160, 'ByteDance''s best video model'),
  ('veo-3-1',                'video', 'Veo 3.1',            'google',    'openrouter', 'google/veo-3.1',                   '{"duration":6,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'pro',  3600, 170, 'Google''s best video model'),
  ('astria-video',           'video', 'Astria Video',       'aurora',    'openrouter', 'google/veo-3.1',                   '{"duration":6,"resolution":"720p","aspect_ratio":"16:9","audio":true}', 'pro',  3600, 180, 'Aurora''s flagship video'),
  -- Pictures
  ('muse-image-2',           'image', 'Muse Image 2',       'meta',      'openrouter', 'meta/muse-image-2',                '{"modalities":["image"]}',                         'free', 20,  10, 'Meta''s picture model'),
  ('flux-image',             'image', 'FLUX',               'bfl',       'openrouter', 'black-forest-labs/flux.2-klein-4b','{"modalities":["image"]}',                         'free', 30,  20, 'Fast, clean pictures'),
  ('seedream',               'image', 'Seedream',           'bytedance', 'openrouter', 'bytedance-seed/seedream-5-0-lite', '{"modalities":["image"]}',                         'lite', 60,  110, 'ByteDance''s picture model'),
  ('grok-imagine-image',     'image', 'Grok Imagine',       'xai',       'openrouter', 'x-ai/grok-imagine-image-2.0',      '{"modalities":["image"]}',                         'lite', 90,  120, 'xAI''s picture model'),
  ('ideogram',               'image', 'Ideogram',           'ideogram',  'ideogram',   'ideogram-v4',                      '{"rendering_speed":"TURBO"}',                      'lite', 90,  130, 'Posters and text'),
  ('nano-banana',            'image', 'Nano Banana',        'google',    'openrouter', 'google/gemini-3.1-flash-image',    '{"modalities":["image","text"]}',                  'lite', 110, 140, 'Google''s fast picture model'),
  ('gpt-image',              'image', 'GPT Image',          'openai',    'openrouter', 'openai/gpt-image-2',               '{"modalities":["image"]}',                         'pro',  120, 210, 'OpenAI''s picture model'),
  ('nano-banana-pro',        'image', 'Nano Banana Pro',    'google',    'openrouter', 'google/gemini-3-pro-image',        '{"modalities":["image","text"]}',                  'pro',  210, 220, 'Google''s best picture model'),
  ('astria-image',           'image', 'Astria Image',       'aurora',    'openrouter', 'google/gemini-3-pro-image',        '{"modalities":["image","text"]}',                  'pro',  210, 230, 'Aurora''s flagship pictures'),
  -- Music (Gemini API)
  ('lyria-clip',             'music', 'Lyria Clip',         'google',    'google',     'lyria-3-clip-preview',             '{}', 'lite', 60,  10, '30 seconds'),
  ('lyria-pro',              'music', 'Lyria Pro',          'google',    'google',     'lyria-3-pro-preview',              '{}', 'lite', 120, 20, 'A full song'),
  ('lyria-3-5',              'music', 'Lyria 3.5',          'google',    'google',     'lyria-3.5',                        '{}', 'pro',  120, 110, 'A full song with your lyrics'),
  ('lyria-4',                'music', 'Lyria 4',            'google',    'google',     'lyria-4',                          '{}', 'pro',  150, 120, 'Up to 5 minutes'),
  ('astria-music',           'music', 'Astria Music',       'aurora',    'google',     'lyria-4',                          '{}', 'pro',  150, 130, 'Aurora''s flagship music')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- creations
create table if not exists public.ai_media_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  model text not null,
  kind text not null check (kind in ('image','video','music')),
  prompt text not null check (char_length(prompt) between 1 and 2000),
  status text not null default 'running' check (status in ('running','saving','done','failed')),
  provider_job text,
  path text,                 -- the file in the bucket aurora-ai-media: <user id>/<job id>.<ext>
  mime text,
  lyrics text,
  tx bigint,                 -- the charge in ai_credit_transactions
  credits integer not null default 0,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_media_jobs_user on public.ai_media_jobs (user_id, created_at desc);
create index if not exists ai_media_jobs_running on public.ai_media_jobs (status) where status in ('running','saving');
alter table public.ai_media_jobs enable row level security;
revoke all on public.ai_media_jobs from public, anon, authenticated;

-- Private: files are shown with short signed links made by aurora-ai-create for their owner only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('aurora-ai-media', 'aurora-ai-media', false, 104857600,
  array['image/png','image/jpeg','image/webp','video/mp4','video/webm','audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------- charging (server only)
-- One creation, before the provider is asked. The same checks and order as ai_credit_charge (sign-in, block, plan,
-- 10 or 20 charges a minute, plan credits first then top-up; Primegram admins are not charged), for a media model.
create or replace function public._ai_media_charge(p_user uuid, p_model text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _a public.ai_accounts; _m public.ai_media_models; _p public.ai_credit_plans; _need public.ai_credit_plans;
  _admin boolean; _cost int; _plan_left int; _fp int; _ft int; _tx bigint; _b public.ai_blocks; _per_min int;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user and coalesce(is_anonymous, false) = false)
     or public.connect_banned(p_user) then
    return jsonb_build_object('ok', false, 'reason', 'signin');
  end if;
  select * into _b from public.ai_blocks where user_id = p_user and (until is null or until > now());
  if found then return jsonb_build_object('ok', false, 'reason', 'blocked', 'until', _b.until, 'note', nullif(_b.reason, '')); end if;
  select * into _m from public.ai_media_models where id = p_model and enabled;
  if not found then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;

  _a := public._ai_account(p_user);   -- locks the row: charges for one person happen one at a time
  _admin := public._ai_credit_admin(p_user);
  select * into _p from public.ai_credit_plans where plan = case when _admin then 'max' else _a.plan end;
  select * into _need from public.ai_credit_plans where plan = _m.min_plan;
  if _need.rank > _p.rank then
    return jsonb_build_object('ok', false, 'reason', 'model', 'plan', _p.plan, 'needs', _need.plan, 'needs_name', _need.name,
      'model', _m.id, 'model_name', _m.name);
  end if;
  _per_min := case when _p.rank >= 3 then 20 else 10 end;
  if (select count(*) from public.ai_credit_transactions where user_id = p_user and kind = 'charge' and at > clock_timestamp() - interval '1 minute') >= _per_min then
    return jsonb_build_object('ok', false, 'reason', 'fast', 'plan', _p.plan);
  end if;
  if (select count(*) from public.ai_media_jobs where user_id = p_user and status in ('running','saving') and created_at > now() - interval '30 minutes') >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;

  _cost := _m.credits;
  if _admin then
    _fp := 0; _ft := 0;
  else
    _plan_left := case when _a.plan = 'free' then greatest(_p.daily_credits - _a.daily_credits_used, 0) else _a.credits_balance end;
    if _plan_left + _a.topup_credits < _cost then
      return jsonb_build_object('ok', false, 'reason', 'credits', 'cost', _cost, 'model', _m.id) || public._ai_account_json(_a);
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
  values (p_user, 'charge', _m.id, -(_fp + _ft), -_fp, -_ft, false, _p.plan, _a.credits_balance, _a.topup_credits,
    case when _admin then 'admin: not charged' else _m.kind end)
  returning id into _tx;
  return jsonb_build_object('ok', true, 'tx', _tx, 'cost', _fp + _ft, 'model', _m.id, 'model_name', _m.name, 'kind', _m.kind)
    || public._ai_account_json(_a);
end $$;
revoke all on function public._ai_media_charge(uuid, text) from public, anon, authenticated;
grant execute on function public._ai_media_charge(uuid, text) to service_role;

-- ---------------------------------------------------------------- admin
-- Every media model with its plan, credits and use in 30 days.
create or replace function public.ai_admin_media_models() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _admin uuid := public._ai_admin();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'name', m.name, 'maker', m.maker, 'provider', m.provider,
      'provider_model', m.provider_model, 'min_plan', m.min_plan, 'credits', m.credits, 'enabled', m.enabled,
      'made_30d', (select count(*) from public.ai_media_jobs j where j.model = m.id and j.status = 'done' and j.created_at > now() - interval '30 days'))
    order by m.kind, m.sort) from public.ai_media_models m), '[]'::jsonb);
end $$;
revoke all on function public.ai_admin_media_models() from public, anon;
grant execute on function public.ai_admin_media_models() to authenticated;

create or replace function public.ai_admin_set_media_model(p_model text, p_enabled boolean default null, p_credits int default null, p_plan text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _admin uuid := public._ai_admin(); _m public.ai_media_models;
begin
  if p_credits is not null and (p_credits < 0 or p_credits > 20000) then raise exception 'Choose 0 to 20000 credits'; end if;
  if p_plan is not null and not exists (select 1 from public.ai_credit_plans where plan = p_plan) then raise exception 'No such plan'; end if;
  update public.ai_media_models set enabled = coalesce(p_enabled, enabled), credits = coalesce(p_credits, credits), min_plan = coalesce(p_plan, min_plan)
  where id = p_model returning * into _m;
  if not found then raise exception 'No such model'; end if;
  insert into public.ai_admin_log (admin_id, action, detail)
  values (_admin, 'media_model_set', jsonb_build_object('model', p_model, 'enabled', _m.enabled, 'credits', _m.credits, 'plan', _m.min_plan));
  return jsonb_build_object('id', _m.id, 'enabled', _m.enabled, 'credits', _m.credits, 'min_plan', _m.min_plan);
end $$;
revoke all on function public.ai_admin_set_media_model(text, boolean, int, text) from public, anon;
grant execute on function public.ai_admin_set_media_model(text, boolean, int, text) to authenticated;

-- aurora-ai-create asks whether the person is a Primegram admin (for the free "check" of the model lists).
grant execute on function public._ai_credit_admin(uuid) to service_role;
