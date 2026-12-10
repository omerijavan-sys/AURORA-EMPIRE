-- Aurora Chat: privacy lockdown. Removes direct reads of private columns, so about, photo, phone hash and
-- read times can only be seen through ac_people / ac_members, which apply each person's privacy settings.
-- Run ONLY after 2026-12-10_privacy_views.sql AND after the app version that reads through those views is live:
-- older app versions read these columns directly and would stop loading chats.
-- Safe to run more than once. Project nrtvvddlnreqskzqksss.

-- Profiles: about and photo only through ac_people; phone_hash never.
revoke select (about, avatar_url, phone_hash) on public.ac_profiles from anon, authenticated;

-- Chat members: read times only through ac_members. Everything else stays readable, so updates
-- (mute, pin, archive) and Realtime events keep working. Signed-out visitors get nothing.
revoke all on public.ac_conversation_members from anon;
revoke select on public.ac_conversation_members from authenticated;
grant select (conversation_id, user_id, role, joined_at, last_delivered_at, muted, pinned, archived)
  on public.ac_conversation_members to authenticated;

notify pgrst, 'reload schema';
