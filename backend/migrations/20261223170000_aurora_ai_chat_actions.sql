-- Aurora AI: chat message buttons (Dec 23, 2026).
-- Saved chats follow an edit, a regenerate or a version switch (ai_my_chat_trim), a reply can start a new chat from that
-- point (ai_my_chat_branch), chats can be pinned to the top of the side menu (ai_chats.pinned_at, ai_my_chat_pin), and
-- answers can be rated Good or Bad (ai_feedback, ai_my_feedback), which admins read in the admin panel (ai_admin_feedback).
-- Additive: ai_my_chats gains a "pinned" field and lists pinned chats first; ai_my_chat_save keeps pinned chats when it
-- trims a person's chats to 100. Everything else is unchanged.

alter table public.ai_chats add column if not exists pinned_at timestamptz;

-- Pinned chats first, then the newest.
create or replace function public.ai_my_chats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'updated_at', c.updated_at, 'pinned', c.pinned_at is not null)
      order by c.pinned_at desc nulls last, c.updated_at desc)
    from (select * from public.ai_chats where user_id = _uid order by pinned_at desc nulls last, updated_at desc limit 100) c), '[]'::jsonb);
end $$;

-- As before (one question and its answer, 100 chats, 400 messages a chat, 12000 characters a message), except that
-- pinned chats are kept when the oldest chats are trimmed.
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
    delete from public.ai_chats where id in (select id from public.ai_chats where user_id = _uid order by pinned_at desc nulls last, updated_at desc offset 100);
  end if;
  insert into public.ai_messages (chat_id, role, content, had_photo) values
    (p_chat, 'user', left(p_user, 12000), coalesce(p_photo, false)),
    (p_chat, 'assistant', left(p_assistant, 12000), false);
  delete from public.ai_messages where chat_id = p_chat and id in (select id from public.ai_messages where chat_id = p_chat order by id desc offset 400);
  update public.ai_chats set updated_at = now() where id = p_chat;
  return _title;
end $$;

-- Keeps the first p_keep messages of one of the person's chats and removes the rest, so an edited question or a
-- regenerated answer replaces the old turn instead of being saved twice. Returns true when the chat is theirs.
create or replace function public.ai_my_chat_trim(p_chat uuid, p_keep int) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null or p_chat is null or p_keep is null or p_keep < 0 then return false; end if;
  if not exists (select 1 from public.ai_chats where id = p_chat and user_id = _uid) then return false; end if;
  delete from public.ai_messages where chat_id = p_chat
    and id not in (select id from public.ai_messages where chat_id = p_chat order by id limit p_keep);
  return true;
end $$;

-- Starts a new chat (p_new) with the first p_keep messages of one of the person's chats. Returns the new chat's title,
-- or null.
create or replace function public.ai_my_chat_branch(p_chat uuid, p_new uuid, p_keep int) returns text
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _title text;
begin
  if _uid is null or p_chat is null or p_new is null or p_keep is null or p_keep < 1 or p_chat = p_new then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-chat:' || _uid::text, 0));
  select title into _title from public.ai_chats where id = p_chat and user_id = _uid;
  if _title is null or exists (select 1 from public.ai_chats where id = p_new) then return null; end if;
  if (select count(*) from public.ai_chats where user_id = _uid and created_at > now() - interval '1 minute') >= 10 then return null; end if;
  _title := left('Branch: ' || _title, 60);
  insert into public.ai_chats (id, user_id, title) values (p_new, _uid, _title);
  insert into public.ai_messages (chat_id, role, content, had_photo, created_at)
    select p_new, m.role, m.content, m.had_photo, m.created_at
    from (select * from public.ai_messages where chat_id = p_chat order by id limit least(p_keep, 400)) m order by m.id;
  delete from public.ai_chats where id in (select id from public.ai_chats where user_id = _uid order by pinned_at desc nulls last, updated_at desc offset 100);
  return _title;
end $$;

-- Pins or unpins one of the person's chats (at most 10 pinned).
create or replace function public.ai_my_chat_pin(p_chat uuid, p_pin boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null or p_chat is null then return false; end if;
  if coalesce(p_pin, false) and (select count(*) from public.ai_chats where user_id = _uid and pinned_at is not null and id <> p_chat) >= 10 then
    raise exception 'You can pin up to 10 chats.';
  end if;
  update public.ai_chats set pinned_at = case when coalesce(p_pin, false) then now() else null end where id = p_chat and user_id = _uid;
  return found;
end $$;

-- ───────────── Good or Bad on an answer ─────────────
create table if not exists public.ai_feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  chat_id uuid,
  model text not null default '' check (char_length(model) <= 80),
  rating smallint not null check (rating in (-1, 1)),
  question text not null default '' check (char_length(question) <= 1000),
  answer text not null default '' check (char_length(answer) <= 2000),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists ai_feedback_at_idx on public.ai_feedback (created_at desc);
create index if not exists ai_feedback_user_idx on public.ai_feedback (user_id, created_at desc);
alter table public.ai_feedback enable row level security;
revoke all on public.ai_feedback from public, anon, authenticated;

-- Keeps one rating (1 Good, -1 Bad) with the start of the question and answer it was about. At most 30 a minute.
create or replace function public.ai_my_feedback(p_chat uuid, p_model text, p_rating int, p_question text, p_answer text, p_note text default '') returns boolean
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null or p_rating not in (-1, 1) then return false; end if;
  if (select count(*) from public.ai_feedback where user_id = _uid and created_at > now() - interval '1 minute') >= 30 then return false; end if;
  insert into public.ai_feedback (user_id, chat_id, model, rating, question, answer, note)
    values (_uid, p_chat, left(coalesce(p_model, ''), 80), p_rating, left(coalesce(p_question, ''), 1000), left(coalesce(p_answer, ''), 2000), left(btrim(coalesce(p_note, '')), 500));
  return true;
end $$;

-- The latest ratings, with who gave them, and the Good and Bad counts for the last 30 days. Admins only.
create or replace function public.ai_admin_feedback(p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._ai_admin();
  return jsonb_build_object(
    'good', (select count(*) from public.ai_feedback where rating = 1 and created_at > now() - interval '30 days'),
    'bad', (select count(*) from public.ai_feedback where rating = -1 and created_at > now() - interval '30 days'),
    'items', coalesce((select jsonb_agg(row_to_json(t)::jsonb order by t.at desc) from (
      select f.id, f.rating, f.model, f.question, f.answer, f.note, f.created_at as at,
        coalesce(p.display_name, p.username, u.email, '') as name
      from public.ai_feedback f
      left join public.profiles p on p.user_id = f.user_id
      left join auth.users u on u.id = f.user_id
      order by f.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) t), '[]'::jsonb));
end $$;

revoke all on function public.ai_my_chat_trim(uuid, int), public.ai_my_chat_branch(uuid, uuid, int), public.ai_my_chat_pin(uuid, boolean),
  public.ai_my_feedback(uuid, text, int, text, text, text), public.ai_admin_feedback(int) from public, anon;
grant execute on function public.ai_my_chat_trim(uuid, int), public.ai_my_chat_branch(uuid, uuid, int), public.ai_my_chat_pin(uuid, boolean),
  public.ai_my_feedback(uuid, text, int, text, text, text), public.ai_admin_feedback(int) to authenticated;
