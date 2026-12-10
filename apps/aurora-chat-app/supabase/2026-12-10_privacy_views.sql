-- Aurora Chat: privacy-aware views, and the grants end-to-end encryption and privacy settings were missing.
-- Only adds things; safe to run more than once, and safe to run before the app update that uses the views.
-- Project nrtvvddlnreqskzqksss.
--
-- Why: signed-in users may read only a fixed list of ac_profiles columns (granted when the chat first went
-- live). Columns added later (e2e_key, privacy) were never granted, so the app could not publish encryption
-- keys or save privacy settings, and the computed columns ac_visible_about / ac_visible_avatar failed
-- (a function that takes the whole row needs every column to be readable). The app then fell back to
-- reading the raw columns, so privacy was not applied.
--
-- The fix: the app reads people and chat members through two views that apply the privacy rules
-- per viewer. Once the app that uses them is live, 2026-12-10_privacy_lockdown.sql removes direct reads
-- of the private columns, so the rules hold for anyone calling the API directly too.

-- 1. Encryption keys are public by design; privacy and the key are yours to change.
grant select (e2e_key) on public.ac_profiles to authenticated;
grant update (e2e_key, privacy) on public.ac_profiles to authenticated;

-- 2. People as the viewer may see them. Runs with the owner's rights (that is the point: the private
--    columns stay unreadable directly), so every rule is applied here.
create or replace view public.ac_people with (security_barrier = true) as
select p.id, p.username, p.display_name,
       case when public.ac_allows(p.id, 'about') then p.about end as about,
       case when public.ac_allows(p.id, 'photo') then p.avatar_url end as avatar_url,
       p.is_verified, p.accent_color,
       case when p.id = auth.uid() or not coalesce(p.hide_last_seen, false) then p.last_seen end as last_seen,
       p.hide_last_seen, p.e2e_key,
       case when p.id = auth.uid() then p.privacy end as privacy
  from public.ac_profiles p
 where auth.uid() is not null;

-- 3. Chat members as the viewer may see them: only chats you are in; read times follow read receipts
--    (same rule as ac_seen_at); mute, pin and archive are yours alone.
create or replace view public.ac_members with (security_barrier = true) as
select m.conversation_id, m.user_id, m.role, m.joined_at, m.last_delivered_at,
       case
         when m.user_id = auth.uid() then m.last_read_at
         when c.is_group then m.last_read_at
         when coalesce((select (privacy->>'read_receipts')::boolean from public.ac_profiles where id = m.user_id), true)
          and coalesce((select (privacy->>'read_receipts')::boolean from public.ac_profiles where id = auth.uid()), true)
           then m.last_read_at
       end as last_read_at,
       case when m.user_id = auth.uid() then m.muted end as muted,
       case when m.user_id = auth.uid() then m.pinned end as pinned,
       case when m.user_id = auth.uid() then m.archived end as archived
  from public.ac_conversation_members m
  join public.ac_conversations c on c.id = m.conversation_id
 where public.ac_is_member(m.conversation_id);

revoke all on public.ac_people, public.ac_members from public, anon;
grant select on public.ac_people, public.ac_members to authenticated;

notify pgrst, 'reload schema';
