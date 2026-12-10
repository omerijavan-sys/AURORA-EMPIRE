-- Comment likes and story highlights, for PrimeGram Elite (and PrimeGram X when it wants them).
-- Additive only: existing apps keep working unchanged. Safe to run twice.

/* ---------- Comment likes ---------- */
create table if not exists public.post_comment_likes (
  user_id uuid not null references auth.users(id) on delete cascade,
  comment_id uuid not null references public.post_comments(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, comment_id)
);
create index if not exists post_comment_likes_comment on public.post_comment_likes (comment_id);
alter table public.post_comment_likes enable row level security;
revoke all on public.post_comment_likes from anon;
grant select, insert, delete on public.post_comment_likes to authenticated;

drop policy if exists "members see comment likes" on public.post_comment_likes;
drop policy if exists "like comments as self" on public.post_comment_likes;
drop policy if exists "unlike own comment likes" on public.post_comment_likes;
-- Like counts are public to members, like post likes. Only comments the person can see can be liked.
create policy "members see comment likes" on public.post_comment_likes for select to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "like comments as self" on public.post_comment_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.post_comments c where c.id = comment_id));
create policy "unlike own comment likes" on public.post_comment_likes for delete to authenticated using (user_id = (select auth.uid()));

/* ---------- Story highlights: your stories, kept on your profile after their 24 hours ---------- */
create table if not exists public.story_highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 30),
  cover_url text check (cover_url is null or cover_url ~ '^https://'),
  created_at timestamptz not null default now()
);
create index if not exists story_highlights_user on public.story_highlights (user_id, created_at);
create table if not exists public.story_highlight_items (
  highlight_id uuid not null references public.story_highlights(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (highlight_id, post_id)
);
create index if not exists story_highlight_items_post on public.story_highlight_items (post_id);
alter table public.story_highlights enable row level security;
alter table public.story_highlight_items enable row level security;
revoke all on public.story_highlights, public.story_highlight_items from anon;
grant select, insert, update, delete on public.story_highlights to authenticated;
grant select, insert, delete on public.story_highlight_items to authenticated;

drop policy if exists "members see highlights" on public.story_highlights;
drop policy if exists "own highlights insert" on public.story_highlights;
drop policy if exists "own highlights update" on public.story_highlights;
drop policy if exists "own highlights delete" on public.story_highlights;
create policy "members see highlights" on public.story_highlights for select to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "own highlights insert" on public.story_highlights for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own highlights update" on public.story_highlights for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own highlights delete" on public.story_highlights for delete to authenticated using (user_id = (select auth.uid()));

-- Which stories are in a highlight is visible to members; each story itself is still only readable through
-- the posts table's own rules (a followers-only story stays hidden from people who don't follow).
drop policy if exists "members see highlight items" on public.story_highlight_items;
drop policy if exists "own highlight items insert" on public.story_highlight_items;
drop policy if exists "own highlight items delete" on public.story_highlight_items;
create policy "members see highlight items" on public.story_highlight_items for select to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
-- Only your own stories go into your own highlights.
create policy "own highlight items insert" on public.story_highlight_items for insert to authenticated with check (
  exists (select 1 from public.story_highlights h where h.id = highlight_id and h.user_id = (select auth.uid()))
  and exists (select 1 from public.posts p where p.id = post_id and p.user_id = (select auth.uid()) and p.media_type = 'story'));
create policy "own highlight items delete" on public.story_highlight_items for delete to authenticated using (
  exists (select 1 from public.story_highlights h where h.id = highlight_id and h.user_id = (select auth.uid())));

-- Limits, so one account can't fill the database: 50 highlights a person, 100 stories a highlight.
create or replace function public._highlight_limits() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'story_highlights' then
    if (select count(*) from story_highlights where user_id = new.user_id) >= 50 then
      raise exception 'You can have up to 50 highlights' using errcode = '54000';
    end if;
  elsif (select count(*) from story_highlight_items where highlight_id = new.highlight_id) >= 100 then
    raise exception 'A highlight can hold up to 100 stories' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function public._highlight_limits() from public, anon, authenticated;
drop trigger if exists highlight_limits on public.story_highlights;
create trigger highlight_limits before insert on public.story_highlights for each row execute function public._highlight_limits();
drop trigger if exists highlight_item_limits on public.story_highlight_items;
create trigger highlight_item_limits before insert on public.story_highlight_items for each row execute function public._highlight_limits();
