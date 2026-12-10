-- Aurora Chat push notifications. Uses Primegram's existing web push (notify_push -> send-push edge function).
-- Only adds two triggers; safe to run more than once. Paste into the Supabase SQL editor (project nrtvvddlnreqskzqksss).

-- New message: tell every other member who hasn't muted the chat.
create or replace function public.ac_push_message()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  sender text; conv record; m record; body text; title text;
begin
  if new.kind = 'system' then return new; end if;
  select coalesce(display_name, 'Someone') into sender from ac_profiles where id = new.sender_id;
  select is_group, title into conv from ac_conversations where id = new.conversation_id;
  body := case new.kind
    when 'image' then '📷 Photo'
    when 'video' then '🎥 Video'
    when 'audio' then '🎤 Voice message'
    when 'document' then '📄 ' || coalesce(new.media_meta->>'name', 'Document')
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
exception when others then return new;  -- a push problem must never stop a message
end $$;

drop trigger if exists ac_push_message on public.ac_messages;
create trigger ac_push_message after insert on public.ac_messages
  for each row execute function public.ac_push_message();

-- Incoming call.
create or replace function public.ac_push_call()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare caller text;
begin
  if new.callee_id is null then return new; end if;
  select coalesce(display_name, 'Someone') into caller from ac_profiles where id = new.caller_id;
  perform public.notify_push(new.callee_id,
    case when new.video then 'Incoming video call' else 'Incoming voice call' end,
    coalesce(caller, 'Someone') || ' is calling you',
    'https://auroraprime.co.ke/chat/?c=' || new.conversation_id);
  return new;
exception when others then return new;
end $$;

drop trigger if exists ac_push_call on public.ac_calls;
create trigger ac_push_call after insert on public.ac_calls
  for each row execute function public.ac_push_call();

revoke all on function public.ac_push_message(), public.ac_push_call() from public, anon, authenticated;
