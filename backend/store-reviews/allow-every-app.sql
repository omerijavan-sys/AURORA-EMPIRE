-- Applied to the live database on 25 December 2026 as migration store_allow_every_app.
-- Prime Store reviews (the vibe-check Supabase project). store_review_submit keeps its own list of
-- apps, so a new listing needs adding here or its reviews are refused. This swaps in the full list
-- and leaves the rest of the function as it is.
do $$
declare
  old text := pg_get_functiondef('public.store_review_submit(text,uuid,integer,text,text)'::regprocedure);
  new text := regexp_replace(old, 'array\[''store''[^\]]*\]',
    'array[''store'',''primegram'',''elite'',''pixel'',''pixellite'',''xora'',''launcher'',''studio'',''motion'',''dare'',''chase'',''market'',''blocktown'',''fighters'',''vibe'',''aura'',''crush'',''football'',''future'',''ai'',''browser'',''cinema'',''vibelab'',''vibelabx'',''sentinel'',''vault'',''primepass'',''drive'',''auratunes'',''scholar'',''chat'',''veripulse'',''echovault'',''codeforge'',''snapdoc'']');
begin
  if new = old then raise exception 'The app list was not found, or is already up to date.'; end if;
  execute new;
end $$;

-- The visit and download counter has its own list too, and silently drops anything not on it.
do $$
declare
  old text := pg_get_functiondef((select oid from pg_proc where proname = 'aurora_hit' and pronamespace = 'public'::regnamespace));
  new text := regexp_replace(old, 'array\[''empire''[^\]]*\]',
    'array[''empire'',''store'',''primegram'',''elite'',''pixel'',''pixellite'',''xora'',''launcher'',''studio'',''motion'',''dare'',''chase'',''market'',''blocktown'',''fighters'',''vibe'',''aura'',''crush'',''football'',''future'',''ai'',''browser'',''cinema'',''vibelab'',''vibelabx'',''sentinel'',''vault'',''primepass'',''drive'',''auratunes'',''scholar'',''chat'',''veripulse'',''echovault'',''codeforge'',''snapdoc'']');
begin
  if new = old then raise exception 'The app list was not found, or is already up to date.'; end if;
  execute new;
end $$;
