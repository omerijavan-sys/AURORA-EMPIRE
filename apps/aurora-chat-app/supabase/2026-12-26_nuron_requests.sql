-- Message requests: someone you don't follow gets one text message until you accept. Apply together with the web app
-- that shows the Accept button.
alter table public.ac_conversations
  add column if not exists pending_for uuid,
  add column if not exists request_sent boolean not null default false,
  add column if not exists declined boolean not null default false;

-- The request state (and what kind of chat it is) changes only through the functions below.
create or replace function public.nuron_guard_conversation() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and (
    new.pending_for is distinct from old.pending_for or new.request_sent is distinct from old.request_sent or
    new.declined is distinct from old.declined or new.is_group is distinct from old.is_group or
    new.direct_key is distinct from old.direct_key or new.created_by is distinct from old.created_by
  ) then raise exception 'Not allowed'; end if;
  return new;
end $$;
drop trigger if exists nuron_guard_conversation on public.ac_conversations;
create trigger nuron_guard_conversation before update on public.ac_conversations
  for each row execute function public.nuron_guard_conversation();

-- A new chat is a request unless the other person already follows you.
create or replace function public.nuron_new_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare other uuid;
begin
  if not new.is_group and new.direct_key is not null and new.created_by is not null then
    other := case when split_part(new.direct_key, ':', 1)::uuid = new.created_by
                  then split_part(new.direct_key, ':', 2)::uuid else split_part(new.direct_key, ':', 1)::uuid end;
    if not exists (select 1 from public.follows where follower_id = other and following_id = new.created_by) then
      new.pending_for := other;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists nuron_new_request on public.ac_conversations;
create trigger nuron_new_request before insert on public.ac_conversations
  for each row execute function public.nuron_new_request();

-- Until accepted: nothing from the recipient, and a single text from the sender. Runs once per row, so a bulk
-- insert can't slip several through.
create or replace function public.nuron_request_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare waiting uuid;
begin
  if new.kind = 'system' then return new; end if;
  select pending_for into waiting from ac_conversations where id = new.conversation_id;
  if waiting is null then return new; end if;
  if new.sender_id = waiting then raise exception 'Accept the message request first'; end if;
  if new.media_path is not null or new.kind <> 'text' then raise exception 'You can send files once they accept your message request'; end if;
  update ac_conversations set request_sent = true where id = new.conversation_id and not request_sent;
  if not found then raise exception 'Wait until they accept your message request'; end if;
  return new;
end $$;
drop trigger if exists nuron_request_message on public.ac_messages;
create trigger nuron_request_message before insert on public.ac_messages
  for each row execute function public.nuron_request_message();

create or replace function public.nuron_request_call() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from ac_conversations where id = new.conversation_id and pending_for is not null) then
    raise exception 'You can call once the message request is accepted';
  end if;
  return new;
end $$;
drop trigger if exists nuron_request_call on public.ac_calls;
create trigger nuron_request_call before insert on public.ac_calls
  for each row execute function public.nuron_request_call();

create or replace function public.nuron_answer_request(conv uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update ac_conversations
     set pending_for = case when accept then null else pending_for end, declined = not accept
   where id = conv and pending_for = auth.uid();
  if not found then raise exception 'There is no message request here'; end if;
  -- Nudges both people's chat lists to reload.
  update ac_conversation_members set muted = muted where conversation_id = conv;
end $$;
revoke all on function public.nuron_answer_request(uuid, boolean) from public, anon;
grant execute on function public.nuron_answer_request(uuid, boolean) to authenticated;

-- A request doesn't make a stranger a contact, or show either side the other's status.
do $$
declare f text;
begin
  f := pg_get_functiondef('public.ac_is_contact(uuid,uuid)'::regprocedure);
  if f not ilike '%pending_for%' then
    execute replace(f, 'where direct_key = ', 'where pending_for is null and direct_key = ');
  end if;
end $$;

create or replace function public.ac_shares_conversation(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from ac_conversation_members a
    join ac_conversation_members b on b.conversation_id = a.conversation_id
    join ac_conversations c on c.id = a.conversation_id
    where a.user_id = auth.uid() and b.user_id = other and c.pending_for is null);
$$;
