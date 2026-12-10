-- Aurora Chat: archive, delete for me, invite links, admin roles, adding people, and block enforcement.
-- Only adds things; safe to run more than once. Paste into the Supabase SQL editor (project nrtvvddlnreqskzqksss).
alter table public.ac_conversation_members add column if not exists archived boolean not null default false;

create table if not exists public.ac_message_hidden (
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.ac_messages(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
alter table public.ac_message_hidden enable row level security;
drop policy if exists hidden_own_select on public.ac_message_hidden;
drop policy if exists hidden_own_insert on public.ac_message_hidden;
drop policy if exists hidden_own_delete on public.ac_message_hidden;
create policy hidden_own_select on public.ac_message_hidden for select to authenticated using (user_id = auth.uid());
create policy hidden_own_insert on public.ac_message_hidden for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.ac_messages m where m.id = message_id and public.ac_is_member(m.conversation_id)));
create policy hidden_own_delete on public.ac_message_hidden for delete to authenticated using (user_id = auth.uid());

alter table public.ac_conversations add column if not exists invite_code text unique;

create or replace function public.ac_direct_blocked(conv uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from ac_conversations c join ac_conversation_members m on m.conversation_id = c.id
    where c.id = conv and not c.is_group and m.user_id <> auth.uid() and public.ac_blocked(auth.uid(), m.user_id));
$$;

drop policy if exists msg_insert on public.ac_messages;
create policy msg_insert on public.ac_messages for insert to public with check (
  sender_id = auth.uid() and ac_is_member(conversation_id) and kind <> 'system'::ac_message_kind
  and (media_path is null or split_part(media_path, '/', 1) = conversation_id::text)
  and not ac_direct_blocked(conversation_id));

create or replace function public.ac_set_role(conv uuid, target uuid, new_role text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.ac_is_admin(conv) then raise exception 'Only group admins can do that'; end if;
  if new_role not in ('member', 'admin') then raise exception 'Unknown role'; end if;
  update ac_conversation_members set role = new_role::ac_member_role
   where conversation_id = conv and user_id = target and role <> 'owner';
  if not found then raise exception 'That person is not in the group, or is its owner'; end if;
end $$;

create or replace function public.ac_add_members(conv uuid, member_ids uuid[])
returns int language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); m uuid; n int := 0;
begin
  if not public.ac_is_admin(conv) then raise exception 'Only group admins can add people'; end if;
  if not exists (select 1 from ac_conversations where id = conv and is_group) then raise exception 'Not a group'; end if;
  foreach m in array coalesce(member_ids[1:256], '{}'::uuid[]) loop
    if m <> me and not public.ac_blocked(me, m)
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

create or replace function public.ac_invite_code(conv uuid, reset boolean default false)
returns text language plpgsql security definer set search_path to 'public' as $$
declare code text;
begin
  if not public.ac_is_admin(conv) then raise exception 'Only group admins can share the invite link'; end if;
  select invite_code into code from ac_conversations where id = conv and is_group;
  if not found then raise exception 'Not a group'; end if;
  if code is null or reset then
    code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 22);
    update ac_conversations set invite_code = code where id = conv;
  end if;
  return code;
end $$;

create or replace function public.ac_invite_preview(code text)
returns table (id uuid, title text, avatar_url text, accent_color text, members int, is_member boolean)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.title, c.avatar_url, c.accent_color,
         (select count(*)::int from ac_conversation_members m where m.conversation_id = c.id),
         public.ac_is_member(c.id)
    from ac_conversations c where c.is_group and c.invite_code = code and code is not null and length(code) >= 16;
$$;

create or replace function public.ac_join_by_invite(code text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); cid uuid;
begin
  if me is null then raise exception 'AUTH_REQUIRED'; end if;
  select id into cid from ac_conversations where is_group and invite_code = code and code is not null and length(code) >= 16;
  if cid is null then raise exception 'This invite link is no longer valid'; end if;
  if public.ac_is_member(cid) then return cid; end if;
  if not public.ac_sync_profile(me) then
    insert into ac_profiles (id, display_name) values (me, 'Primegram user') on conflict (id) do nothing;
  end if;
  insert into ac_conversation_members (conversation_id, user_id) values (cid, me) on conflict do nothing;
  insert into ac_messages (conversation_id, sender_id, kind, body) values (cid, me, 'system', 'joined using the invite link');
  return cid;
end $$;

revoke all on function public.ac_direct_blocked(uuid), public.ac_set_role(uuid, uuid, text), public.ac_add_members(uuid, uuid[]),
  public.ac_invite_code(uuid, boolean), public.ac_invite_preview(text), public.ac_join_by_invite(text) from public, anon;
grant execute on function public.ac_direct_blocked(uuid), public.ac_set_role(uuid, uuid, text), public.ac_add_members(uuid, uuid[]),
  public.ac_invite_code(uuid, boolean), public.ac_invite_preview(text), public.ac_join_by_invite(text) to authenticated;
grant select, insert, delete on public.ac_message_hidden to authenticated;
