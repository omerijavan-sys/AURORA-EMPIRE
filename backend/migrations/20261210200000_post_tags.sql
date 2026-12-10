-- Tagging people in posts, for PrimeGram Elite (and PrimeGram X when it wants them).
-- Additive only: existing apps keep working unchanged. Safe to run twice.
-- The tagged person gets an alert. It uses the existing 'mention' type with the text "tagged you in a post",
-- so PrimeGram X's alerts keep working without a new type.

create table if not exists public.post_tags (
  id uuid not null default gen_random_uuid() unique, -- the alert's reference
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade, -- the person tagged
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_tags_user on public.post_tags (user_id, created_at desc);
alter table public.post_tags enable row level security;
revoke all on public.post_tags from anon;
grant select, insert, delete on public.post_tags to authenticated;

drop policy if exists "members see tags on posts they can see" on public.post_tags;
drop policy if exists "post owner tags people" on public.post_tags;
drop policy if exists "owner or tagged person removes a tag" on public.post_tags;
-- A tag is only visible to people who can see the post (the posts table's own rules decide that).
create policy "members see tags on posts they can see" on public.post_tags for select to authenticated
  using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and exists (select 1 from public.posts p where p.id = post_id));
-- Only the post's owner tags, never themselves, and never someone who blocked them.
create policy "post owner tags people" on public.post_tags for insert to authenticated with check (
  user_id <> (select auth.uid())
  and exists (select 1 from public.posts p where p.id = post_id and p.user_id = (select auth.uid()) and p.media_type <> 'story')
  and not exists (select 1 from public.user_blocks b where b.blocker_id = user_id and b.blocked_id = (select auth.uid())));
-- The post's owner can take a tag off; the tagged person can remove themselves.
create policy "owner or tagged person removes a tag" on public.post_tags for delete to authenticated using (
  user_id = (select auth.uid())
  or exists (select 1 from public.posts p where p.id = post_id and p.user_id = (select auth.uid())));

-- At most 20 people a post. The alert goes to the tagged person and is taken back with the tag.
create or replace function public._post_tag() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from post_tags where post_id = new.post_id) >= 20 then
      raise exception 'You can tag up to 20 people in a post' using errcode = '54000';
    end if;
    return new;
  end if;
  return old;
end $$;
create or replace function public._notif_post_tag() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_op = 'INSERT' then
      perform _notify(new.user_id, (select user_id from posts where id = new.post_id), 'mention', new.post_id, new.id, 'tagged you in a post');
    else
      delete from notifications where type = 'mention' and ref_id = old.id;
    end if;
  exception when others then raise warning 'notifications (tag): %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._post_tag(), public._notif_post_tag() from public, anon, authenticated;
drop trigger if exists post_tag_limit on public.post_tags;
create trigger post_tag_limit before insert on public.post_tags for each row execute function public._post_tag();
drop trigger if exists notif_post_tag on public.post_tags;
create trigger notif_post_tag after insert or delete on public.post_tags for each row execute function public._notif_post_tag();
