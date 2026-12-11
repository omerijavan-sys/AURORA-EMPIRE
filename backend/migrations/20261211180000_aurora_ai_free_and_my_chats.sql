-- Aurora AI 3.1: a free tier for people who aren't signed in, and saved chats for people signed in with their
-- Primegram X account (a normal Supabase session, not the "Sign in with Primegram" key).
-- Additive: the key-based ai_* functions keep working unchanged, and both reach the same ai_chats rows.

-- ───────────── Free tier ─────────────
-- One row per free question. `who` is a salted hash of the device id or the network address, never the address itself.
create table if not exists public.ai_free_turns (
  who text not null,
  at timestamptz not null default now()
);
create index if not exists ai_free_turns_who_idx on public.ai_free_turns (who, at);
create index if not exists ai_free_turns_at_idx on public.ai_free_turns (at);
alter table public.ai_free_turns enable row level security;
revoke all on public.ai_free_turns from public, anon, authenticated;

-- Takes one free question. Returns 'ok:<questions left today>', 'fast' (more than 4 a minute from one device),
-- 'day' (10 a day a device, or 40 a day from one network address, so a shared mobile network still works)
-- or 'busy' (3000 free questions a day in all, so the shared AI allowance can't be used up).
-- Only the aurora-ai-chat function (service role) may call it.
create or replace function public.ai_free_turn(p_device text, p_net text) returns text
language plpgsql security definer set search_path = public as $$
declare _dev text; _net text; _used int;
begin
  if p_device is null or p_net is null or length(p_device) not between 16 and 128 or length(p_net) not between 16 and 128 then return 'day'; end if;
  _dev := 'd:' || p_device; _net := 'n:' || p_net;
  perform pg_advisory_xact_lock(hashtextextended('ai-free', 0));
  delete from public.ai_free_turns where at < clock_timestamp() - interval '24 hours';
  if (select count(*) from public.ai_free_turns where who = _dev and at > clock_timestamp() - interval '1 minute') >= 4 then return 'fast'; end if;
  select count(*) into _used from public.ai_free_turns where who = _dev;
  if _used >= 10 then return 'day'; end if;
  if (select count(*) from public.ai_free_turns where who = _net) >= 40 then return 'day'; end if;
  if (select count(*) from public.ai_free_turns where who like 'd:%') >= 3000 then return 'busy'; end if;
  insert into public.ai_free_turns (who, at) values (_dev, clock_timestamp()), (_net, clock_timestamp());
  return 'ok:' || (9 - _used);
end $$;
revoke all on function public.ai_free_turn(text, text) from public, anon, authenticated;
grant execute on function public.ai_free_turn(text, text) to service_role;

-- ───────────── Saved chats for people signed in with their Primegram X account ─────────────
-- The signed-in person, or null for nobody, guests (anonymous sign-ins) and suspended accounts.
create or replace function public.ai_my_uid() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := auth.uid();
begin
  if _uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then return null; end if;
  if public.connect_banned(_uid) then return null; end if;
  return _uid;
end $$;

create or replace function public.ai_my_chats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'updated_at', c.updated_at) order by c.updated_at desc)
    from (select * from public.ai_chats where user_id = _uid order by updated_at desc limit 100) c), '[]'::jsonb);
end $$;

create or replace function public.ai_my_chat_load(p_chat uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  if not exists (select 1 from public.ai_chats where id = p_chat and user_id = _uid) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content, 'photo', m.had_photo) order by m.id)
    from public.ai_messages m where m.chat_id = p_chat), '[]'::jsonb);
end $$;

-- Keeps one question and its answer, with the same limits as ai_chat_append (100 chats, 400 messages a chat,
-- 12000 characters a message). A new chat id starts a chat. Returns the chat's title, or null.
-- At most 30 saves a minute, so this can't be used to fill the database.
create or replace function public.ai_my_chat_save(p_chat uuid, p_user text, p_assistant text, p_photo boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _title text; _owner uuid;
begin
  if _uid is null or p_chat is null then return null; end if;
  if char_length(btrim(coalesce(p_user, ''))) = 0 or char_length(btrim(coalesce(p_assistant, ''))) = 0 then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-chat:' || _uid::text, 0));
  if (select count(*) from public.ai_messages m join public.ai_chats c on c.id = m.chat_id
      where c.user_id = _uid and m.created_at > now() - interval '1 minute') >= 60 then return null; end if;
  select user_id, title into _owner, _title from public.ai_chats where id = p_chat;
  if _owner is not null and _owner <> _uid then return null; end if;
  if _owner is null then
    _title := left(btrim(regexp_replace(p_user, '[[:space:][:cntrl:]]+', ' ', 'g')), 60);
    if _title = '' then _title := 'New chat'; end if;
    insert into public.ai_chats (id, user_id, title) values (p_chat, _uid, _title);
    delete from public.ai_chats where id in (select id from public.ai_chats where user_id = _uid order by updated_at desc offset 100);
  end if;
  insert into public.ai_messages (chat_id, role, content, had_photo) values
    (p_chat, 'user', left(p_user, 12000), coalesce(p_photo, false)),
    (p_chat, 'assistant', left(p_assistant, 12000), false);
  delete from public.ai_messages where chat_id = p_chat and id in (select id from public.ai_messages where chat_id = p_chat order by id desc offset 400);
  update public.ai_chats set updated_at = now() where id = p_chat;
  return _title;
end $$;

create or replace function public.ai_my_chat_rename(p_chat uuid, p_title text) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _t text := left(btrim(regexp_replace(coalesce(p_title, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 60);
begin
  if _uid is null or _t = '' then return null; end if;
  update public.ai_chats set title = _t where id = p_chat and user_id = _uid;
  return found;
end $$;

create or replace function public.ai_my_chat_delete(p_chat uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  delete from public.ai_chats where id = p_chat and user_id = _uid;
  return found;
end $$;

create or replace function public.ai_my_history_clear() returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  delete from public.ai_chats where user_id = _uid;
  return true;
end $$;

-- Every chat with its messages, for "Export my chats".
create or replace function public.ai_my_export() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'created_at', c.created_at, 'updated_at', c.updated_at,
      'messages', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content, 'at', m.created_at) order by m.id)
        from public.ai_messages m where m.chat_id = c.id), '[]'::jsonb)) order by c.updated_at desc)
    from public.ai_chats c where c.user_id = _uid), '[]'::jsonb);
end $$;

revoke all on function public.ai_my_uid(), public.ai_my_chats(), public.ai_my_chat_load(uuid), public.ai_my_chat_save(uuid, text, text, boolean),
  public.ai_my_chat_rename(uuid, text), public.ai_my_chat_delete(uuid), public.ai_my_history_clear(), public.ai_my_export() from public, anon;
grant execute on function public.ai_my_chats(), public.ai_my_chat_load(uuid), public.ai_my_chat_save(uuid, text, text, boolean),
  public.ai_my_chat_rename(uuid, text), public.ai_my_chat_delete(uuid), public.ai_my_history_clear(), public.ai_my_export() to authenticated;
revoke all on function public.ai_my_uid() from authenticated;
