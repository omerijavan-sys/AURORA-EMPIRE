-- Prime Store: approved developer apps are listed in the store. Needs 20261202090000. Safe to run twice.

alter table public.store_submissions
  add column if not exists icon text,
  add column if not exists shots jsonb not null default '[]'::jsonb,
  add column if not exists whats_new text,
  add column if not exists age_rating text not null default '3+',
  add column if not exists listed boolean not null default false,
  add column if not exists published_path text,
  add column if not exists published_sha256 text,
  add column if not exists published_at timestamptz,
  add column if not exists version_code bigint,
  add column if not exists min_sdk int,
  add column if not exists permissions jsonb,
  add column if not exists downloads bigint not null default 0;

create table if not exists public.store_app_reports (
  app_id uuid not null references public.store_submissions(id) on delete cascade,
  visitor uuid not null,
  reason text not null check (char_length(reason) between 4 and 300),
  created_at timestamptz not null default now(),
  primary key (app_id, visitor)
);
alter table public.store_app_reports enable row level security;
revoke all on public.store_app_reports from public, anon, authenticated;

-- An app that stops being approved leaves the store at once, whichever screen changed it.
create or replace function public.store_submission_unlist() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status <> 'approved' then new.listed := false; end if;
  return new;
end $$;
drop trigger if exists store_submission_unlist on public.store_submissions;
create trigger store_submission_unlist before update on public.store_submissions
  for each row execute function public.store_submission_unlist();

create or replace function public.store_submission_card(_s public.store_submissions) returns jsonb
language sql immutable as $$
  select jsonb_build_object('id', _s.id, 'name', _s.app_name, 'summary', _s.summary, 'category', _s.category,
    'version', _s.version, 'status', _s.status, 'note', _s.review_note, 'bytes', _s.file_bytes,
    'listed', _s.listed, 'downloads', _s.downloads, 'created_at', _s.created_at, 'updated_at', _s.updated_at)
$$;

create or replace function public.store_is_picture(_v text, _max int) returns boolean
language sql immutable as $$
  select _v is not null and char_length(_v) <= _max and _v ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'
$$;

-- The pictures and release note for a draft, sent before the draft goes to review.
create or replace function public.store_submission_media(p_token text, p_id uuid, p_icon text, p_shots jsonb, p_whats_new text, p_age text)
returns void language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.connect_user(p_token); _new text := btrim(coalesce(p_whats_new, ''));
begin
  if _uid is null then raise exception 'Sign in with Primegram again'; end if;
  if not public.store_is_picture(p_icon, 90000) then raise exception 'Add an app icon'; end if;
  if p_shots is null or jsonb_typeof(p_shots) <> 'array' then raise exception 'Add 2 to 4 screenshots'; end if;
  if jsonb_array_length(p_shots) not between 2 and 4 then raise exception 'Add 2 to 4 screenshots'; end if;
  if exists (select 1 from jsonb_array_elements(p_shots) e where jsonb_typeof(e) <> 'string' or not public.store_is_picture(e #>> '{}', 280000)) then
    raise exception 'A screenshot could not be read. Choose it again.';
  end if;
  if char_length(_new) > 500 then raise exception 'Keep what''s new under 500 characters'; end if;
  if p_age is null or p_age not in ('3+', '12+', '16+', '18+') then raise exception 'Choose an age rating'; end if;
  update public.store_submissions set icon = p_icon, shots = p_shots, whats_new = nullif(_new, ''), age_rating = p_age, updated_at = now()
    where id = p_id and user_id = _uid and status = 'draft';
  if not found then raise exception 'This app was not found. Start again.'; end if;
end $$;

-- A developer takes their own app out of the store.
create or replace function public.store_app_unlist(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.connect_user(p_token);
begin
  if _uid is null then raise exception 'Sign in with Primegram again'; end if;
  update public.store_submissions set listed = false, updated_at = now() where id = p_id and user_id = _uid and listed;
  if not found then raise exception 'That app is not in the store.'; end if;
end $$;

-- ───────────── What everyone can see. No email, user id or file path leaves here. ─────────────
create or replace function public.store_listings() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.app_name, 'summary', s.summary, 'category', s.category, 'developer', d.developer_name,
      'version', s.version, 'version_code', s.version_code, 'package', s.package_name, 'sha256', s.published_sha256,
      'min_sdk', s.min_sdk, 'bytes', s.file_bytes, 'icon', s.icon, 'age', s.age_rating, 'downloads', s.downloads,
      'published_at', s.published_at) order by s.published_at desc), '[]'::jsonb)
  from (select * from public.store_submissions where listed and status = 'approved' order by published_at desc limit 100) s
  join public.store_developers d on d.user_id = s.user_id and d.status = 'approved'
$$;

create or replace function public.store_listing(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('about', s.about, 'whats_new', s.whats_new, 'shots', s.shots, 'privacy_url', s.privacy_url,
    'data_note', s.data_note, 'permissions', coalesce(s.permissions, '[]'::jsonb), 'website', d.website)
  from public.store_submissions s join public.store_developers d on d.user_id = s.user_id and d.status = 'approved'
  where s.id = p_id and s.listed and s.status = 'approved'
$$;

-- For the upload function only: where a listed app's file is, counting the download.
create or replace function public.store_listing_file(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _out jsonb;
begin
  update public.store_submissions s set downloads = s.downloads + 1
    where s.id = p_id and s.listed and s.status = 'approved'
      and exists (select 1 from public.store_developers d where d.user_id = s.user_id and d.status = 'approved')
    returning jsonb_build_object('path', s.published_path, 'name', s.app_name, 'version', s.version) into _out;
  return _out;
end $$;

create or replace function public.store_app_report(p_id uuid, p_reason text, p_visitor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _reason text := btrim(coalesce(p_reason, ''));
begin
  if p_visitor is null or not exists (select 1 from public.store_submissions where id = p_id and listed) then
    raise exception 'That app is not in the store.';
  end if;
  if char_length(_reason) not between 4 and 300 then raise exception 'Say what is wrong in 4 to 300 characters'; end if;
  if (select count(*) from public.store_app_reports where app_id = p_id and created_at > now() - interval '1 day') >= 50 then return; end if;
  insert into public.store_app_reports (app_id, visitor, reason) values (p_id, p_visitor, _reason)
    on conflict (app_id, visitor) do update set reason = excluded.reason, created_at = now();
end $$;

-- ───────────── Review ─────────────
create or replace function public.store_publish_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(to_jsonb(q)) from (
    select s.id, d.developer_name, d.contact_email, d.status as developer_status, s.app_name, s.summary, s.about, s.category,
      s.version, s.package_name, s.privacy_url, s.data_note, s.file_bytes, s.claimed_sha256, s.status, s.review_note,
      s.icon, s.shots, s.whats_new, s.age_rating, s.listed, s.downloads, s.updated_at,
      (select coalesce(jsonb_agg(r.reason order by r.created_at desc), '[]'::jsonb) from public.store_app_reports r where r.app_id = s.id) as reports
    from public.store_submissions s left join public.store_developers d on d.user_id = s.user_id
    where s.status in ('pending', 'approved', 'rejected')
    order by (s.status = 'pending') desc, s.updated_at desc limit 100) q), '[]'::jsonb);
end $$;

-- Lists an app. The upload function has already copied the reviewed file to a place the developer can't write to
-- and checked that the copy has the fingerprint the admin inspected.
create or replace function public.store_publish(
  p_id uuid, p_sha256 text, p_package text, p_version_code bigint, p_version text, p_min_sdk int, p_permissions jsonb, p_seen timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare _s public.store_submissions; _path text := 'published/' || p_id::text || '/' || p_sha256 || '.apk'; _size bigint;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then raise exception 'Admins only'; end if;
  perform pg_advisory_xact_lock(hashtextextended('publish:' || coalesce(p_package, ''), 0));
  select * into _s from public.store_submissions where id = p_id for update;
  if _s.id is null or _s.status not in ('pending', 'approved', 'rejected') or _s.updated_at <> p_seen then
    raise exception 'This app changed. Refresh and read it again.';
  end if;
  if not exists (select 1 from public.store_developers where user_id = _s.user_id and status = 'approved') then
    raise exception 'This developer is not approved.';
  end if;
  if _s.icon is null then raise exception 'This app has no icon or screenshots. Ask the developer to send it again.'; end if;
  if p_package is null or p_package !~ '^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$' or char_length(p_package) > 150 then
    raise exception 'The file has no usable package name.';
  end if;
  if lower(p_package) ~ '^(ke\.co\.(primegramx|auroraprime|aurora)|co\.ke\.(primegramx|auroraprime|aurora)|com\.(primegram|aurora|auroraempire|android|google|whatsapp))(\.|$)' then
    raise exception 'That package name is reserved.';
  end if;
  if _s.package_name is not null and _s.package_name <> p_package then
    raise exception 'The file''s package name is not the one the developer gave.';
  end if;
  if p_version_code is null or p_version_code < 1 then raise exception 'The file has no version code.'; end if;
  if exists (select 1 from public.store_submissions where id <> p_id and listed and package_name = p_package and user_id <> _s.user_id) then
    raise exception 'Another developer already lists that package name.';
  end if;
  if exists (select 1 from public.store_submissions where id <> p_id and listed and package_name = p_package and version_code >= p_version_code) then
    raise exception 'The store already has this version or a newer one.';
  end if;
  select (o.metadata ->> 'size')::bigint into _size from storage.objects o where o.bucket_id = 'store-submissions' and o.name = _path;
  if _size is null then raise exception 'The checked copy of the file is missing.'; end if;
  -- an update replaces the older listing and keeps its download count
  update public.store_submissions set downloads = downloads + coalesce((select sum(o.downloads) from public.store_submissions o
      where o.id <> p_id and o.listed and o.package_name = p_package), 0) where id = p_id;
  update public.store_submissions set listed = false, updated_at = now() where id <> p_id and listed and package_name = p_package;
  update public.store_submissions set status = 'approved', listed = true, package_name = p_package, version_code = p_version_code,
      version = case when p_version ~ '^[0-9]{1,4}(\.[0-9]{1,4}){0,3}$' then p_version else version end, min_sdk = p_min_sdk, permissions = p_permissions,
      published_path = _path, published_sha256 = p_sha256, published_at = now(), file_bytes = _size,
      review_note = null, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    where id = p_id;
  begin
    insert into public.security_audit_log (user_id, category, event, details)
      values (auth.uid(), 'admin', 'store_app_published', jsonb_build_object('target', p_id, 'sha256', p_sha256));
  exception when others then null;
  end;
end $$;

revoke all on function
  public.store_submission_unlist(), public.store_is_picture(text, int),
  public.store_submission_media(text, uuid, text, jsonb, text, text), public.store_app_unlist(text, uuid),
  public.store_listings(), public.store_listing(uuid), public.store_listing_file(uuid), public.store_app_report(uuid, text, uuid),
  public.store_publish_queue(), public.store_publish(uuid, text, text, bigint, text, int, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.store_submission_media(text, uuid, text, jsonb, text, text), public.store_app_unlist(text, uuid),
  public.store_listings(), public.store_listing(uuid), public.store_app_report(uuid, text, uuid)
  to anon, authenticated;
grant execute on function public.store_listing_file(uuid) to service_role;
grant execute on function public.store_publish_queue(), public.store_publish(uuid, text, text, bigint, text, int, jsonb, timestamptz) to authenticated;
