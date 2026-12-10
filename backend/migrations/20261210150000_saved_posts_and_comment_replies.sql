-- Saved posts and replies to comments, for PrimeGram Elite (and PrimeGram X when it wants them).
-- Additive only: existing apps keep working unchanged. Safe to run twice.

/* ---------- Saved posts: private to the person who saved them ---------- */
create table if not exists public.post_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists post_saves_user_created on public.post_saves (user_id, created_at desc);
create index if not exists post_saves_post on public.post_saves (post_id);
alter table public.post_saves enable row level security;
revoke all on public.post_saves from anon;
grant select, insert, delete on public.post_saves to authenticated;

drop policy if exists "own post saves select" on public.post_saves;
drop policy if exists "own post saves insert" on public.post_saves;
drop policy if exists "own post saves delete" on public.post_saves;
create policy "own post saves select" on public.post_saves for select to authenticated using (user_id = (select auth.uid()));
-- Only posts the person can see can be saved (the posts table's own rules decide that).
create policy "own post saves insert" on public.post_saves for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy "own post saves delete" on public.post_saves for delete to authenticated using (user_id = (select auth.uid()));

/* ---------- Replies: a comment can answer another comment on the same post ---------- */
alter table public.post_comments add column if not exists parent_id uuid references public.post_comments(id) on delete cascade;
create index if not exists post_comments_parent on public.post_comments (parent_id) where parent_id is not null;

-- Replies are one level deep, as in PrimeGram X: a reply to a reply hangs under the same top comment.
-- A reply must be on the same post as the comment it answers.
create or replace function public._comment_reply_parent() returns trigger language plpgsql set search_path = public as $$
declare _post uuid; _up uuid;
begin
  if new.parent_id is null then return new; end if;
  select post_id, parent_id into _post, _up from post_comments where id = new.parent_id;
  if _post is null then raise exception 'That comment no longer exists' using errcode = '23503'; end if;
  if _post <> new.post_id then raise exception 'A reply must be on the same post' using errcode = '23514'; end if;
  if _up is not null then new.parent_id := _up; end if;
  return new;
end $$;

drop trigger if exists comment_reply_parent on public.post_comments;
create trigger comment_reply_parent before insert or update of parent_id, post_id on public.post_comments
  for each row execute function public._comment_reply_parent();
