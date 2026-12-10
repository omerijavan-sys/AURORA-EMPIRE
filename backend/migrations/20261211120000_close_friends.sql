-- Close friends stories, for PrimeGram Elite (and PrimeGram X, whose posts already accept visibility 'close_friends').
-- Additive: nothing changes for stories shared to everyone or to followers. Safe to run twice.
--
-- Each person keeps one private list of close friends. A story shared to 'close_friends' is seen only by
-- its owner and the people on their list; taking someone off the list hides those stories from them at once.
-- Nobody can see whose list they are on, only the stories they are shown.

create table if not exists public.close_friends (
  owner_id uuid not null references auth.users(id) on delete cascade,
  friend_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, friend_id),
  check (owner_id <> friend_id)
);
create index if not exists close_friends_friend on public.close_friends (friend_id);
alter table public.close_friends enable row level security;
revoke all on public.close_friends from anon;
grant select, insert, delete on public.close_friends to authenticated;

drop policy if exists "own close friends list" on public.close_friends;
drop policy if exists "add to own close friends" on public.close_friends;
drop policy if exists "remove from own close friends" on public.close_friends;
create policy "own close friends list" on public.close_friends for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "add to own close friends" on public.close_friends for insert to authenticated with check (
  coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  and owner_id = (select auth.uid()));
create policy "remove from own close friends" on public.close_friends for delete to authenticated
  using (owner_id = (select auth.uid()));

-- At most 500 people on a list.
create or replace function public._close_friend() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from close_friends where owner_id = new.owner_id) >= 500 then
    raise exception 'Your close friends list can have up to 500 people' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function public._close_friend() from public, anon, authenticated;
drop trigger if exists close_friend_limit on public.close_friends;
create trigger close_friend_limit before insert on public.close_friends for each row execute function public._close_friend();

-- True when the signed-in person is on this person's list (read past the list's own rules).
create or replace function public.is_close_friend_of(p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from close_friends where owner_id = p_owner and friend_id = auth.uid())
$$;
revoke all on function public.is_close_friend_of(uuid) from public, anon;
grant execute on function public.is_close_friend_of(uuid) to authenticated;

-- Close friends see close-friends stories. Added beside "Members can view posts", which already shows them
-- to their owner; the private-account rule still applies on top.
drop policy if exists "close friends see close friends stories" on public.posts;
create policy "close friends see close friends stories" on public.posts for select to authenticated using (
  visibility = 'close_friends' and media_type = 'story' and not coalesce(is_adult, false)
  and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  and public.is_close_friend_of(user_id));

-- Story comments follow their story's rules: nobody reads or writes on a story they can't see.
drop policy if exists "comments follow their story" on public.story_comments;
create policy "comments follow their story" on public.story_comments as restrictive for select
  using (exists (select 1 from public.posts p where p.id = story_id));
drop policy if exists "comment only on stories you can see" on public.story_comments;
create policy "comment only on stories you can see" on public.story_comments as restrictive for insert
  with check (exists (select 1 from public.posts p where p.id = story_id));
