-- Push notifications for the Nuron Android app (Firebase). Primegram's push_tokens stay separate.
-- Deploy functions/nuron-push before running this.
create table if not exists public.nuron_push_tokens (
  token text primary key check (char_length(token) between 20 and 4096),
  user_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index if not exists nuron_push_tokens_user on public.nuron_push_tokens (user_id);
alter table public.nuron_push_tokens enable row level security;
drop policy if exists nuron_push_read on public.nuron_push_tokens;
create policy nuron_push_read on public.nuron_push_tokens for select to authenticated using (user_id = auth.uid());
drop policy if exists nuron_push_delete on public.nuron_push_tokens;
create policy nuron_push_delete on public.nuron_push_tokens for delete to authenticated using (user_id = auth.uid());

-- A phone belongs to whoever signed in on it last.
create or replace function public.nuron_register_push(_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into public.nuron_push_tokens (token, user_id) values (_token, auth.uid())
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
  delete from public.nuron_push_tokens where user_id = auth.uid() and token not in
    (select token from public.nuron_push_tokens where user_id = auth.uid() order by updated_at desc limit 5);
end $$;
revoke all on function public.nuron_register_push(text) from public, anon;
grant execute on function public.nuron_register_push(text) to authenticated;

-- Web push as before, plus the Android app.
create or replace function public.nuron_notify(_user uuid, _title text, _body text, _url text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare _secret text;
begin
  perform public.notify_push(_user, _title, _body, _url);
  if not exists (select 1 from public.nuron_push_tokens where user_id = _user) then return; end if;
  select value into _secret from public.app_private where key = 'push_secret';
  perform net.http_post(
    url := 'https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/nuron-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', _secret),
    body := jsonb_build_object('user_id', _user, 'title', _title, 'body', _body, 'url', _url));
exception when others then null;
end $$;
revoke all on function public.nuron_notify(uuid, text, text, text) from public, anon, authenticated;

-- Point Nuron's two push triggers at it. Only the function called changes.
do $$
declare f regprocedure;
begin
  foreach f in array array['public.ac_push_message()'::regprocedure, 'public.ac_push_call()'::regprocedure] loop
    execute replace(pg_get_functiondef(f), 'public.notify_push(', 'public.nuron_notify(');
  end loop;
end $$;
