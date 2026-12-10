-- Aurora Chat: poll votes, and alerts for @mentions even in muted groups.
-- Only adds things; safe to run more than once. Paste into the Supabase SQL editor (project nrtvvddlnreqskzqksss).

-- 1. Polls are text messages with media_meta.poll = {"options": [...], "multi": bool}; the body is the question,
--    so older apps still show it. In encrypted chats the options are sealed and poll is {"sealed": true}.
--    Votes live here, one row per chosen option.
create table if not exists public.ac_poll_votes (
  message_id uuid not null references public.ac_messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  option smallint not null check (option between 0 and 11),
  voted_at timestamptz not null default now(),
  primary key (message_id, user_id, option)
);
alter table public.ac_poll_votes enable row level security;
drop policy if exists votes_read on public.ac_poll_votes;
drop policy if exists votes_add on public.ac_poll_votes;
drop policy if exists votes_remove on public.ac_poll_votes;
create policy votes_read on public.ac_poll_votes for select using (
  exists (select 1 from public.ac_messages m where m.id = message_id and public.ac_is_member(m.conversation_id)));
create policy votes_add on public.ac_poll_votes for insert with check (
  user_id = auth.uid() and exists (
    select 1 from public.ac_messages m
     where m.id = message_id and public.ac_is_member(m.conversation_id) and m.deleted_at is null
       and m.media_meta ? 'poll' and option < coalesce(jsonb_array_length(m.media_meta->'poll'->'options'), 12)));
create policy votes_remove on public.ac_poll_votes for delete using (user_id = auth.uid());
grant select, insert, delete on public.ac_poll_votes to authenticated;
do $$ begin
  alter publication supabase_realtime add table public.ac_poll_votes;
exception when duplicate_object then null; end $$;

-- 2. Message notifications. FIX: the earlier version had a name clash ("title" was both a variable and a
--    column), so every message notification failed silently; call notifications were fine.
--    Also: polls, locations, contacts and view-once get their own label, and people @mentioned
--    in a group are alerted even if they muted it (like WhatsApp).
create or replace function public.ac_push_message()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_sender text; v_group boolean; v_name text; v_body text; v_title text; m record;
begin
  if new.kind = 'system' then return new; end if;
  select coalesce(p.display_name, 'Someone') into v_sender from ac_profiles p where p.id = new.sender_id;
  select c.is_group, c.title into v_group, v_name from ac_conversations c where c.id = new.conversation_id;
  v_body := case
    when new.media_meta ? 'e2e' and new.kind = 'text' then '🔒 New message'
    when new.media_meta ? 'poll' then '📊 Poll: ' || left(coalesce(new.body, ''), 100)
    when new.media_meta ? 'location' then '📍 Location'
    when new.media_meta ? 'contact' then '👤 Contact: ' || coalesce(new.media_meta->'contact'->>'name', '')
    when new.media_meta->>'view_once' = 'true' then '① View once'
    when new.kind = 'image' then '📷 Photo'
    when new.kind = 'video' then '🎥 Video'
    when new.kind = 'audio' then '🎤 Voice message'
    when new.kind = 'document' then '📄 ' || coalesce(new.media_meta->>'name', 'Document')
    else left(coalesce(new.body, ''), 120) end;
  if v_group then
    v_title := coalesce(v_name, 'Group');
    v_body := coalesce(v_sender, 'Someone') || ': ' || v_body;
  else
    v_title := coalesce(v_sender, 'New message');
  end if;
  for m in
    select cm.user_id from ac_conversation_members cm join ac_profiles p on p.id = cm.user_id
     where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id
       and (not cm.muted or (v_group and p.username is not null and new.body is not null
            and new.body ~* ('(^|[^[:alnum:]_])@' || p.username || '($|[^[:alnum:]_])')))
  loop
    perform public.notify_push(m.user_id, v_title, v_body, 'https://auroraprime.co.ke/chat/?c=' || new.conversation_id);
  end loop;
  return new;
exception when others then
  raise warning 'ac_push_message: %', sqlerrm;
  return new;
end $$;
revoke all on function public.ac_push_message() from public, anon, authenticated;
