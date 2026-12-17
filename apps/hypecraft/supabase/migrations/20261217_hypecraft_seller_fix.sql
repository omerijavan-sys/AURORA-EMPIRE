-- Sellers could not register: the app read bz_sellers with select("*"), but clients have no SELECT on
-- kyc_doc_path / is_demo (column grants), so every read failed with "permission denied" and the form came back.
-- These functions give an owner their own row and admins the pending queue, including the private document path.
create or replace function public.bz_my_seller() returns setof public.bz_sellers
language sql stable security definer set search_path = public as $$
  select * from public.bz_sellers where user_id = auth.uid();
$$;
create or replace function public.bz_kyc_queue() returns setof public.bz_sellers
language sql stable security definer set search_path = public as $$
  select * from public.bz_sellers where kyc_status = 'pending' and public.bz_is_admin() order by created_at;
$$;
revoke all on function public.bz_my_seller(), public.bz_kyc_queue() from public, anon;
grant execute on function public.bz_my_seller(), public.bz_kyc_queue() to authenticated;

-- The app sends "national_id" or "business"; the table only allows "individual" or "business".
create or replace function public.bz_submit_kyc(p_kind text, p_doc_path text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_doc_path not like auth.uid()::text || '/%' then raise exception 'BAD_DOC'; end if;
  update public.bz_sellers
     set kyc_kind = case when p_kind = 'business' then 'business' else 'individual' end,
         kyc_doc_path = p_doc_path, kyc_status = 'pending', kyc_note = null
   where user_id = auth.uid() and kyc_status in ('none','rejected');
  if not found then raise exception 'NOT_ALLOWED'; end if;
  return 'pending';
end $$;
