-- Only people you follow or have an accepted chat with can add you to a group, and two-step verification is
-- enforced by the server, not just the app.

create or replace function public.ac_allows(owner uuid, setting text, viewer uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select owner = viewer or case coalesce((select privacy->>setting from ac_profiles where id = owner), 'everyone')
    when 'nobody' then false
    when 'contacts' then viewer is not null and public.ac_is_contact(owner, viewer)
    -- For groups, "everyone" (the default) still means people you know. Strangers can send the invite link.
    else setting <> 'groups' or (viewer is not null and public.ac_is_contact(owner, viewer)) end;
$$;

-- People are only added to groups, never to a one-to-one chat.
drop policy if exists nuron_members_groups_only on public.ac_conversation_members;
create policy nuron_members_groups_only on public.ac_conversation_members as restrictive for insert to authenticated
  with check (exists (select 1 from public.ac_conversations c where c.id = conversation_id and c.is_group));

-- True unless this account has two-step verification and this session hasn't given the code.
create or replace function public.nuron_mfa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is null or coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke all on function public.nuron_mfa_ok() from public, anon;
grant execute on function public.nuron_mfa_ok() to authenticated;

do $$
declare t text; f text; fn regprocedure;
begin
  -- Every Nuron table.
  for t in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
             and relrowsecurity and (relname like 'ac\_%' or relname like 'nuron\_%') loop
    execute format('drop policy if exists nuron_mfa on public.%I', t);
    execute format('create policy nuron_mfa on public.%I as restrictive for all to authenticated '
                   'using ((select public.nuron_mfa_ok())) with check ((select public.nuron_mfa_ok()))', t);
  end loop;
  -- Functions that read past those policies.
  foreach fn in array array['public.ac_is_member(uuid)'::regprocedure, 'public.ac_is_admin(uuid)'::regprocedure] loop
    f := pg_get_functiondef(fn);
    if f not like '%nuron_mfa_ok%' then
      execute replace(f, 'where conversation_id = conv and user_id = auth.uid()',
                         'where conversation_id = conv and user_id = auth.uid() and public.nuron_mfa_ok()');
    end if;
  end loop;
  f := pg_get_functiondef('public.ac_find_people(text)'::regprocedure);
  if f not like '%nuron_mfa_ok%' then
    execute replace(f, 'where auth.uid() is not null', 'where auth.uid() is not null and public.nuron_mfa_ok()');
  end if;
  f := pg_get_functiondef('public.ac_match_contacts(text[])'::regprocedure);
  if f not like '%nuron_mfa_ok%' then
    execute replace(f, 'if auth.uid() is null then', 'if auth.uid() is null or not public.nuron_mfa_ok() then');
  end if;
end $$;

-- And writes made through other server functions.
create or replace function public.nuron_require_mfa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.nuron_mfa_ok() then raise exception 'Finish two-step verification first'; end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['ac_conversations', 'ac_conversation_members', 'ac_messages', 'ac_calls', 'nuron_push_tokens'] loop
    execute format('drop trigger if exists nuron_require_mfa on public.%I', t);
    execute format('create trigger nuron_require_mfa before insert on public.%I for each row execute function public.nuron_require_mfa()', t);
  end loop;
end $$;

drop policy if exists nuron_media_mfa on storage.objects;
create policy nuron_media_mfa on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('ac-chat-media', 'ac-statuses') or (select public.nuron_mfa_ok()))
  with check (bucket_id not in ('ac-chat-media', 'ac-statuses') or (select public.nuron_mfa_ok()));
