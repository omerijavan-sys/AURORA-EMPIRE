-- Aurora Chat: starred and pinned messages, disappearing messages, view-once media and privacy settings.
-- Only adds things or tightens rules; the app that is live today keeps working. Safe to run more than once.
-- Paste into the Supabase SQL editor (project nrtvvddlnreqskzqksss).

-- 1. Starred messages: each person's own bookmarks.
create table if not exists public.ac_message_stars (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  message_id uuid not null references public.ac_messages(id) on delete cascade,
  starred_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
alter table public.ac_message_stars enable row level security;
drop policy if exists stars_read on public.ac_message_stars;
drop policy if exists stars_add on public.ac_message_stars;
drop policy if exists stars_remove on public.ac_message_stars;
create policy stars_read on public.ac_message_stars for select using (user_id = auth.uid());
create policy stars_add on public.ac_message_stars for insert with check (
  user_id = auth.uid() and exists (select 1 from public.ac_messages m where m.id = message_id and public.ac_is_member(m.conversation_id)));
create policy stars_remove on public.ac_message_stars for delete using (user_id = auth.uid());
grant select, insert, delete on public.ac_message_stars to authenticated;

-- 2. Pinned messages: up to 3 per chat, visible to every member. Changed only through ac_pin_message.
create table if not exists public.ac_pinned_messages (
  conversation_id uuid not null references public.ac_conversations(id) on delete cascade,
  message_id uuid not null references public.ac_messages(id) on delete cascade,
  pinned_by uuid not null,
  pinned_at timestamptz not null default now(),
  primary key (conversation_id, message_id)
);
alter table public.ac_pinned_messages enable row level security;
drop policy if exists pins_read on public.ac_pinned_messages;
create policy pins_read on public.ac_pinned_messages for select using (public.ac_is_member(conversation_id));
grant select on public.ac_pinned_messages to authenticated;

create or replace function public.ac_pin_message(msg uuid, pin boolean default true)
returns void language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); conv uuid; grp boolean;
begin
  select m.conversation_id, c.is_group into conv, grp
    from ac_messages m join ac_conversations c on c.id = m.conversation_id
   where m.id = msg and m.deleted_at is null and m.kind <> 'system';
  if conv is null or not public.ac_is_member(conv) then raise exception 'Message not found'; end if;
  if not pin then
    delete from ac_pinned_messages where conversation_id = conv and message_id = msg;
    return;
  end if;
  insert into ac_pinned_messages (conversation_id, message_id, pinned_by) values (conv, msg, me)
    on conflict (conversation_id, message_id) do update set pinned_by = me, pinned_at = now();
  -- Keep the newest 3.
  delete from ac_pinned_messages where conversation_id = conv and message_id in (
    select message_id from ac_pinned_messages where conversation_id = conv order by pinned_at desc offset 3);
  insert into ac_messages (conversation_id, sender_id, kind, body) values (conv, me, 'system', 'pinned a message');
end $$;

-- 3. Disappearing messages: a timer per chat; new messages get expires_at and vanish for everyone after it.
alter table public.ac_conversations add column if not exists disappear_after integer;
alter table public.ac_conversations drop constraint if exists ac_conversations_disappear_after_check;
alter table public.ac_conversations add constraint ac_conversations_disappear_after_check
  check (disappear_after is null or disappear_after in (86400, 604800, 7776000));
alter table public.ac_messages add column if not exists expires_at timestamptz;
create index if not exists ac_messages_expires_at on public.ac_messages (expires_at) where expires_at is not null;
create index if not exists ac_messages_media_path on public.ac_messages (media_path) where media_path is not null;

create or replace function public.ac_stamp_expiry()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare secs integer;
begin
  if new.kind <> 'system' then
    select disappear_after into secs from ac_conversations where id = new.conversation_id;
    new.expires_at := case when secs is null then null else now() + make_interval(secs => secs) end;
  end if;
  return new;
end $$;
drop trigger if exists ac_stamp_expiry on public.ac_messages;
create trigger ac_stamp_expiry before insert on public.ac_messages for each row execute function public.ac_stamp_expiry();

create or replace function public.ac_set_disappearing(conv uuid, seconds integer)
returns void language plpgsql security definer set search_path to 'public' as $$
declare grp boolean; label text;
begin
  select is_group into grp from ac_conversations where id = conv;
  if grp is null or not public.ac_is_member(conv) then raise exception 'Chat not found'; end if;
  if grp and not public.ac_is_admin(conv) then raise exception 'Only group admins can change this'; end if;
  if seconds is not null and seconds not in (86400, 604800, 7776000) then raise exception 'Pick 24 hours, 7 days or 90 days'; end if;
  update ac_conversations set disappear_after = seconds where id = conv;
  label := case seconds when 86400 then '24 hours' when 604800 then '7 days' when 7776000 then '90 days' end;
  insert into ac_messages (conversation_id, sender_id, kind, body) values (conv, auth.uid(), 'system',
    case when seconds is null then 'turned off disappearing messages'
         else 'turned on disappearing messages. New messages will disappear after ' || label end);
end $$;

-- Expired messages are hidden at once and deleted by the app's next call to ac_purge_expired.
drop policy if exists msg_read on public.ac_messages;
create policy msg_read on public.ac_messages for select
  using (public.ac_is_member(conversation_id) and (expires_at is null or expires_at > now()));

create or replace function public.ac_purge_expired()
returns integer language sql security definer set search_path to 'public' as $$
  with gone as (
    delete from ac_messages where id in (
      select id from ac_messages where expires_at < now() order by expires_at limit 500)
    returning 1)
  select count(*)::int from gone;
$$;

-- 4. View-once photos and videos (media_meta.view_once = true). Opening is recorded; after that the
--    file stays readable for 2 minutes so it can load, then never again for that person.
create table if not exists public.ac_view_once_opened (
  message_id uuid not null references public.ac_messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  opened_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.ac_view_once_opened enable row level security;
drop policy if exists opened_read on public.ac_view_once_opened;
drop policy if exists opened_add on public.ac_view_once_opened;
create policy opened_read on public.ac_view_once_opened for select using (
  user_id = auth.uid() or exists (select 1 from public.ac_messages m where m.id = message_id and m.sender_id = auth.uid()));
create policy opened_add on public.ac_view_once_opened for insert with check (
  user_id = auth.uid() and exists (select 1 from public.ac_messages m where m.id = message_id and public.ac_is_member(m.conversation_id)));
grant select, insert on public.ac_view_once_opened to authenticated;

-- Who may read a chat file: members, while the message that holds it is still there and not expired,
-- and for view-once media, the sender always and others only until shortly after they open it.
create or replace function public.ac_media_readable(path text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from ac_messages m
     where m.media_path = path
       and public.ac_is_member(m.conversation_id)
       and (m.expires_at is null or m.expires_at > now())
       and (coalesce(m.media_meta->>'view_once', 'false') <> 'true'
            or m.sender_id = auth.uid()
            or not exists (select 1 from ac_view_once_opened o
                            where o.message_id = m.id and o.user_id = auth.uid()
                              and o.opened_at < now() - interval '2 minutes')));
$$;
drop policy if exists "ac chat media read" on storage.objects;
create policy "ac chat media read" on storage.objects for select using (
  bucket_id = 'ac-chat-media' and public.ac_is_member(((storage.foldername(name))[1])::uuid) and public.ac_media_readable(name));

-- 5. Privacy settings: privacy = {"photo": "everyone"|"contacts"|"nobody", "about": same,
--    "groups": same, "read_receipts": true|false}. Missing keys mean everyone / on.
alter table public.ac_profiles add column if not exists privacy jsonb not null default '{}'::jsonb;

-- "My contacts": people you follow on Primegram or already have a 1:1 chat with.
create or replace function public.ac_is_contact(owner uuid, viewer uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select owner = viewer
      or exists (select 1 from public.follows where follower_id = owner and following_id = viewer)
      or exists (select 1 from ac_conversations
                  where direct_key = least(owner::text, viewer::text) || ':' || greatest(owner::text, viewer::text));
$$;

create or replace function public.ac_allows(owner uuid, setting text, viewer uuid default auth.uid())
returns boolean language sql stable security definer set search_path to 'public' as $$
  select owner = viewer or case coalesce((select privacy->>setting from ac_profiles where id = owner), 'everyone')
    when 'nobody' then false
    when 'contacts' then viewer is not null and public.ac_is_contact(owner, viewer)
    else true end;
$$;

-- Computed columns the app reads instead of the raw ones: select "about:ac_visible_about, avatar_url:ac_visible_avatar".
create or replace function public.ac_visible_about(p public.ac_profiles)
returns text language sql stable security definer set search_path to 'public' as $$
  select case when public.ac_allows(p.id, 'about') then p.about end;
$$;
create or replace function public.ac_visible_avatar(p public.ac_profiles)
returns text language sql stable security definer set search_path to 'public' as $$
  select case when public.ac_allows(p.id, 'photo') then p.avatar_url end;
$$;

-- Read time as others see it: your own always; in 1:1 chats only when both people have read receipts on.
create or replace function public.ac_seen_at(m public.ac_conversation_members)
returns timestamptz language sql stable security definer set search_path to 'public' as $$
  select case
    when m.user_id = auth.uid() then m.last_read_at
    when (select is_group from ac_conversations where id = m.conversation_id) then m.last_read_at
    when coalesce((select (privacy->>'read_receipts')::boolean from ac_profiles where id = m.user_id), true)
     and coalesce((select (privacy->>'read_receipts')::boolean from ac_profiles where id = auth.uid()), true)
      then m.last_read_at
    else null end;
$$;

-- Who can add you to groups. People who can't be added get an invite link instead.
create or replace function public.ac_cannot_add(ids uuid[])
returns uuid[] language sql stable security definer set search_path to 'public' as $$
  select coalesce(array_agg(i), '{}') from unnest(ids) i where not public.ac_allows(i, 'groups');
$$;

create or replace function public.ac_add_members(conv uuid, member_ids uuid[])
returns integer language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); m uuid; n int := 0;
begin
  if not public.ac_is_admin(conv) then raise exception 'Only group admins can add people'; end if;
  if not exists (select 1 from ac_conversations where id = conv and is_group) then raise exception 'Not a group'; end if;
  foreach m in array coalesce(member_ids[1:256], '{}'::uuid[]) loop
    if m <> me and not public.ac_blocked(me, m) and public.ac_allows(m, 'groups')
       and (public.ac_sync_profile(m) or exists (select 1 from ac_profiles where id = m)) then
      insert into ac_conversation_members (conversation_id, user_id) values (conv, m) on conflict do nothing;
      if found then n := n + 1; end if;
    end if;
  end loop;
  if n > 0 then
    insert into ac_messages (conversation_id, sender_id, kind, body)
    values (conv, me, 'system', case when n = 1 then 'added 1 person' else 'added ' || n || ' people' end);
  end if;
  return n;
end $$;

create or replace function public.ac_create_group(p_title text, member_ids uuid[])
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); cid uuid; m uuid;
begin
  if me is null then raise exception 'AUTH_REQUIRED'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Give the group a name'; end if;
  perform public.ac_sync_profile(me);
  insert into ac_conversations (is_group, title, created_by) values (true, left(p_title, 80), me) returning id into cid;
  insert into ac_conversation_members (conversation_id, user_id, role) values (cid, me, 'owner');
  foreach m in array coalesce(member_ids[1:256], '{}'::uuid[]) loop
    if m <> me and not public.ac_blocked(me, m) and public.ac_allows(m, 'groups')
       and (public.ac_sync_profile(m) or exists (select 1 from ac_profiles where id = m)) then
      insert into ac_conversation_members (conversation_id, user_id) values (cid, m) on conflict do nothing;
    end if;
  end loop;
  insert into ac_messages (conversation_id, sender_id, kind, body) values (cid, me, 'system', 'created the group');
  return cid;
end $$;

drop policy if exists members_add on public.ac_conversation_members;
create policy members_add on public.ac_conversation_members for insert
  with check (public.ac_is_admin(conversation_id) and public.ac_allows(user_id, 'groups'));

-- 6. Live updates for pins.
do $$ begin
  alter publication supabase_realtime add table public.ac_pinned_messages;
exception when duplicate_object then null; end $$;

revoke all on function public.ac_stamp_expiry() from public, anon, authenticated;
revoke all on function public.ac_pin_message(uuid, boolean), public.ac_set_disappearing(uuid, integer), public.ac_purge_expired(),
  public.ac_cannot_add(uuid[]) from public, anon;
grant execute on function public.ac_pin_message(uuid, boolean), public.ac_set_disappearing(uuid, integer), public.ac_purge_expired(),
  public.ac_cannot_add(uuid[]) to authenticated;
