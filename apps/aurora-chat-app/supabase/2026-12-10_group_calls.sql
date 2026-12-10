-- Aurora Chat group calls (up to 8 people, peer to peer). Only adds things; safe to run more than once.
-- Paste into the Supabase SQL editor (project nrtvvddlnreqskzqksss).

-- A group call has no single callee.
alter table public.ac_calls alter column callee_id drop not null;

-- Who is in a group call right now.
create table if not exists public.ac_call_participants (
  call_id uuid not null references public.ac_calls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (call_id, user_id)
);
alter table public.ac_call_participants enable row level security;

create or replace function public.ac_group_call_member(call uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from ac_calls c where c.id = call and c.callee_id is null and public.ac_is_member(c.conversation_id));
$$;
revoke all on function public.ac_group_call_member(uuid) from public, anon;
grant execute on function public.ac_group_call_member(uuid) to authenticated;

drop policy if exists participants_read on public.ac_call_participants;
drop policy if exists participants_join on public.ac_call_participants;
drop policy if exists participants_update on public.ac_call_participants;
create policy participants_read on public.ac_call_participants for select to authenticated using (public.ac_group_call_member(call_id));
create policy participants_join on public.ac_call_participants for insert to authenticated
  with check (user_id = auth.uid() and public.ac_group_call_member(call_id));
create policy participants_update on public.ac_call_participants for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.ac_call_participants to authenticated;

-- Group members can see, start and end group calls in their groups.
drop policy if exists calls_read_group on public.ac_calls;
drop policy if exists calls_insert_group on public.ac_calls;
drop policy if exists calls_update_group on public.ac_calls;
create policy calls_read_group on public.ac_calls for select to authenticated
  using (callee_id is null and public.ac_is_member(conversation_id));
create policy calls_insert_group on public.ac_calls for insert to authenticated
  with check (caller_id = auth.uid() and callee_id is null and public.ac_is_member(conversation_id)
              and exists (select 1 from public.ac_conversations c where c.id = conversation_id and c.is_group));
create policy calls_update_group on public.ac_calls for update to authenticated
  using (callee_id is null and public.ac_is_member(conversation_id))
  with check (callee_id is null and public.ac_is_member(conversation_id));

-- Call signals between any two members of the group.
drop policy if exists signals_insert_group on public.ac_call_signals;
create policy signals_insert_group on public.ac_call_signals for insert to authenticated
  with check (from_user = auth.uid() and exists (
    select 1 from public.ac_calls c
     where c.id = call_id and c.callee_id is null and c.conversation_id = ac_call_signals.conversation_id
       and public.ac_is_member(c.conversation_id)
       and exists (select 1 from public.ac_conversation_members m where m.conversation_id = c.conversation_id and m.user_id = ac_call_signals.to_user)));

-- Push for incoming calls: one person, or everyone in the group except the caller.
create or replace function public.ac_push_call()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare caller text; title text; gname text; m record;
begin
  select coalesce(display_name, 'Someone') into caller from ac_profiles where id = new.caller_id;
  title := case when new.video then 'Incoming video call' else 'Incoming voice call' end;
  if new.callee_id is not null then
    perform public.notify_push(new.callee_id, title, coalesce(caller, 'Someone') || ' is calling you',
      'https://auroraprime.co.ke/chat/?c=' || new.conversation_id);
  else
    select coalesce(c.title, 'your group') into gname from ac_conversations c where c.id = new.conversation_id;
    for m in select user_id from ac_conversation_members where conversation_id = new.conversation_id and user_id <> new.caller_id and not muted loop
      perform public.notify_push(m.user_id, 'Group ' || lower(title), coalesce(caller, 'Someone') || ' started a call in ' || gname,
        'https://auroraprime.co.ke/chat/?c=' || new.conversation_id);
    end loop;
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists ac_push_call on public.ac_calls;
create trigger ac_push_call after insert on public.ac_calls for each row execute function public.ac_push_call();
revoke all on function public.ac_push_call() from public, anon, authenticated;
