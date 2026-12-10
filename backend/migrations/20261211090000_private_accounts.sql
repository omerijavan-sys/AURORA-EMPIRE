-- Private accounts and follow requests, for PrimeGram Elite (and PrimeGram X when it wants them).
-- Nobody is private until they turn it on, so existing apps keep working unchanged. Safe to run twice.
--
-- A private account's posts, reels, stories and the comments on them are seen only by the person,
-- their followers and staff. Following a private account sends a request; the person confirms or deletes it.
-- People who already follow someone stay followers when that person goes private.
-- Going public again turns every waiting request into a follow.

alter table public.profiles add column if not exists is_private boolean not null default false;

-- Whether an account is private, read past the profiles table's own rules.
create or replace function public.is_private_account(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_private from profiles where user_id = p_user), false)
$$;
revoke all on function public.is_private_account(uuid) from public, anon;
grant execute on function public.is_private_account(uuid) to authenticated;

-- True when the signed-in person may see what this person posts.
create or replace function public.can_see_user(p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_owner = auth.uid()
    or not is_private_account(p_owner)
    or exists (select 1 from follows where follower_id = auth.uid() and following_id = p_owner)
    or has_role(auth.uid(), 'admin')
    or is_minor_admin(auth.uid())
$$;
revoke all on function public.can_see_user(uuid) from public, anon;
grant execute on function public.can_see_user(uuid) to authenticated;

-- Restrictive: added on top of every existing rule for reading these tables, never loosening one.
drop policy if exists "private accounts: followers only" on public.posts;
create policy "private accounts: followers only" on public.posts as restrictive for select to authenticated
  using (public.can_see_user(user_id));
drop policy if exists "private accounts: followers only" on public.reels;
create policy "private accounts: followers only" on public.reels as restrictive for select to authenticated
  using (public.can_see_user(user_id));
-- Comments are read through their post's own rules, so nobody reads comments on a post they can't see.
drop policy if exists "comments follow their post" on public.post_comments;
create policy "comments follow their post" on public.post_comments as restrictive for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
drop policy if exists "comments follow their reel" on public.reel_comments;
create policy "comments follow their reel" on public.reel_comments as restrictive for select to authenticated
  using (exists (select 1 from public.reels r where r.id = reel_id));

-- Following a private account takes a confirmed request (respond_follow_request), never a plain insert.
drop policy if exists "private accounts approve followers" on public.follows;
create policy "private accounts approve followers" on public.follows as restrictive for insert to authenticated
  with check (not public.is_private_account(following_id));

/* ---------- Follow requests ---------- */
create table if not exists public.follow_requests (
  id uuid not null default gen_random_uuid() unique, -- the alert's reference
  requester_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (requester_id, target_id),
  check (requester_id <> target_id)
);
create index if not exists follow_requests_target on public.follow_requests (target_id, created_at desc);
alter table public.follow_requests enable row level security;
revoke all on public.follow_requests from anon;
grant select, insert, delete on public.follow_requests to authenticated;

drop policy if exists "both sides see a request" on public.follow_requests;
drop policy if exists "ask to follow a private account" on public.follow_requests;
drop policy if exists "either side removes a request" on public.follow_requests;
create policy "both sides see a request" on public.follow_requests for select to authenticated
  using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) in (requester_id, target_id));
-- Only for a private account you don't already follow, and never one that blocked you.
create policy "ask to follow a private account" on public.follow_requests for insert to authenticated with check (
  coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  and requester_id = (select auth.uid())
  and public.is_private_account(target_id)
  and not exists (select 1 from public.follows f where f.follower_id = requester_id and f.following_id = target_id)
  and not exists (select 1 from public.user_blocks b where b.blocker_id = target_id and b.blocked_id = requester_id));
-- The requester cancels; the private account deletes (declines) it.
create policy "either side removes a request" on public.follow_requests for delete to authenticated
  using ((select auth.uid()) in (requester_id, target_id));

-- Alerts: "requested to follow you" to the private account, "accepted your follow request" back to the requester.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type = any (array['follow', 'like', 'comment', 'mention', 'message', 'reel_like', 'follow_request', 'follow_accept']));

-- At most 100 requests a day from one person, so nobody floods private accounts.
create or replace function public._follow_request() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from follow_requests where requester_id = new.requester_id and created_at > now() - interval '1 day') >= 100 then
      raise exception 'Too many follow requests today. Try again tomorrow.' using errcode = '54000';
    end if;
    return new;
  end if;
  return old;
end $$;
create or replace function public._notif_follow_request() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_op = 'INSERT' then perform _notify(new.target_id, new.requester_id, 'follow_request', null, new.id, 'requested to follow you');
    else delete from notifications where type = 'follow_request' and ref_id = old.id; end if;
  exception when others then raise warning 'notifications (follow request): %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._follow_request(), public._notif_follow_request() from public, anon, authenticated;
drop trigger if exists follow_request_limit on public.follow_requests;
create trigger follow_request_limit before insert on public.follow_requests for each row execute function public._follow_request();
drop trigger if exists notif_follow_request on public.follow_requests;
create trigger notif_follow_request after insert or delete on public.follow_requests for each row execute function public._notif_follow_request();

/* ---------- Functions the apps call ---------- */
-- Follow someone, or ask to when their account is private. Runs with the caller's own rights.
-- Returns 'following' or 'requested'.
create or replace function public.follow_or_request(p_target uuid) returns text
language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if exists (select 1 from follows where follower_id = me and following_id = p_target) then return 'following'; end if;
  if is_private_account(p_target) then
    insert into follow_requests (requester_id, target_id) values (me, p_target) on conflict do nothing;
    return 'requested';
  end if;
  insert into follows (follower_id, following_id) values (me, p_target) on conflict do nothing;
  return 'following';
end $$;
revoke all on function public.follow_or_request(uuid) from public, anon;
grant execute on function public.follow_or_request(uuid) to authenticated;

-- The private account confirms (p_accept true) or deletes a request.
create or replace function public.respond_follow_request(p_requester uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); req uuid;
begin
  if me is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'Sign in first' using errcode = '42501'; end if;
  delete from follow_requests where requester_id = p_requester and target_id = me returning id into req;
  if req is null then raise exception 'This request is no longer there' using errcode = 'P0002'; end if;
  if p_accept then
    insert into follows (follower_id, following_id) values (p_requester, me) on conflict do nothing;
    begin
      perform _notify(p_requester, me, 'follow_accept', null, req, 'accepted your follow request');
    exception when others then raise warning 'notifications (follow accept): %', sqlerrm;
    end;
  end if;
end $$;
revoke all on function public.respond_follow_request(uuid, boolean) from public, anon;
grant execute on function public.respond_follow_request(uuid, boolean) to authenticated;

-- Going public: everyone who was waiting becomes a follower.
create or replace function public._private_off() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.is_private and not new.is_private then
    insert into follows (follower_id, following_id)
      select requester_id, target_id from follow_requests where target_id = new.user_id
      on conflict do nothing;
    delete from follow_requests where target_id = new.user_id;
  end if;
  return null;
end $$;
revoke all on function public._private_off() from public, anon, authenticated;
drop trigger if exists profiles_private_off on public.profiles;
create trigger profiles_private_off after update of is_private on public.profiles for each row execute function public._private_off();

-- The challenge leaderboard lists entries to everyone, so it leaves out private accounts.
create or replace function public.challenge_leaderboard(_challenge uuid, _limit integer default 20)
returns table(kind text, id uuid, user_id uuid, username text, display_name text, avatar_url text, media_url text, thumbnail_url text, caption text, likes integer)
language sql stable security definer set search_path = public as $$
  with c as (select hashtag, starts_at, ends_at from challenges where id = _challenge)
  select * from (
    select 'post'::text, p.id, p.user_id, pr.username, pr.display_name, pr.avatar_url, p.media_url, p.thumbnail_url, p.caption, coalesce(p.likes_count,0)
    from posts p join c on true join profiles pr on pr.user_id = p.user_id
    where p.caption ilike '%#' || c.hashtag || '%' and p.created_at between c.starts_at and c.ends_at
      and coalesce(p.is_adult,false) = false and coalesce(p.visibility,'public') = 'public' and not pr.is_private
    union all
    select 'reel'::text, r.id, r.user_id, pr.username, pr.display_name, pr.avatar_url, r.video_url, r.thumbnail_url, r.caption, coalesce(r.likes_count,0)
    from reels r join c on true join profiles pr on pr.user_id = r.user_id
    where r.caption ilike '%#' || c.hashtag || '%' and r.created_at between c.starts_at and c.ends_at
      and coalesce(r.visibility,'public') = 'public' and not pr.is_private
  ) e order by 10 desc, 2 limit greatest(1, least(_limit, 50));
$$;
