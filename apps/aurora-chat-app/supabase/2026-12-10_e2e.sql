-- Aurora Chat end-to-end encryption for 1:1 chats, plus a fix for self-verification.
-- Only adds or tightens things; safe to run more than once. Paste into the Supabase SQL editor (project nrtvvddlnreqskzqksss).

-- 1. Each person's public key ({x, y} of an ECDH P-256 key). Private keys never reach the server.
alter table public.ac_profiles add column if not exists e2e_key jsonb;

-- 2. People could set is_verified on their own chat profile. Only Primegram (via ac_sync_profile) may change
--    the verified badge, username and display name now.
create or replace function public.ac_guard_profile_update()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.is_verified := old.is_verified;
    new.username := old.username;
    new.display_name := old.display_name;
    new.phone_hash := old.phone_hash;
  end if;
  return new;
end $$;
drop trigger if exists ac_guard_profile_update on public.ac_profiles;
create trigger ac_guard_profile_update before update on public.ac_profiles
  for each row execute function public.ac_guard_profile_update();

-- 3. Notifications can't show encrypted text, so they say "New message" instead.
create or replace function public.ac_push_message()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  sender text; conv record; m record; body text; title text;
begin
  if new.kind = 'system' then return new; end if;
  select coalesce(display_name, 'Someone') into sender from ac_profiles where id = new.sender_id;
  select is_group, title into conv from ac_conversations where id = new.conversation_id;
  body := case
    when new.media_meta ? 'e2e' and new.kind = 'text' then '🔒 New message'
    when new.kind = 'image' then '📷 Photo'
    when new.kind = 'video' then '🎥 Video'
    when new.kind = 'audio' then '🎤 Voice message'
    when new.kind = 'document' then '📄 ' || coalesce(new.media_meta->>'name', 'Document')
    else left(coalesce(new.body, ''), 120) end;
  if conv.is_group then
    title := coalesce(conv.title, 'Group');
    body := coalesce(sender, 'Someone') || ': ' || body;
  else
    title := coalesce(sender, 'New message');
  end if;
  for m in
    select cm.user_id from ac_conversation_members cm
     where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id and not cm.muted
  loop
    perform public.notify_push(m.user_id, title, body, 'https://auroraprime.co.ke/chat/?c=' || new.conversation_id);
  end loop;
  return new;
exception when others then return new;
end $$;
drop trigger if exists ac_push_message on public.ac_messages;
create trigger ac_push_message after insert on public.ac_messages for each row execute function public.ac_push_message();
revoke all on function public.ac_push_message(), public.ac_guard_profile_update() from public, anon, authenticated;
