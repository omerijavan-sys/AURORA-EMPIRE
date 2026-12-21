-- Aurora AI 4.0, step 2: credits for what the app sends to Primegram's own Aurora (prime-ai-chat) and makes itself.
--
-- Aether-V1 in the chat and in Voice mode is answered by Primegram's prime-ai-chat, which keeps Voice mode's phone and PC
-- actions, the persona and Forge. Aurora Image pictures are drawn by a free image service in the app. Neither calls a paid
-- AI provider, so the app takes their credits itself, with the person's own session, before it asks:
--   ai_credit_charge_mine(model, long)   Aether-V1 (1 credit, 2 for a long chat) or Aurora Image (30)
--   ai_credit_refund_mine(tx)            gives a charge back when the answer didn't come, within 5 minutes, once
-- Every paid model goes through aurora-ai-chat, which charges on the server (ai_credit_charge) before it calls the provider.

create or replace function public.ai_credit_charge_mine(p_model text, p_long boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid();
begin
  if _uid is null then return jsonb_build_object('ok', false, 'reason', 'signin'); end if;
  if p_model not in ('aether', 'aurora-image') then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;
  return public.ai_credit_charge(_uid, p_model, coalesce(p_long, false) and p_model = 'aether');
end $$;
revoke all on function public.ai_credit_charge_mine(text, boolean) from public, anon;
grant execute on function public.ai_credit_charge_mine(text, boolean) to authenticated;

create or replace function public.ai_credit_refund_mine(p_tx bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _uid uuid := public.ai_my_uid(); _t public.ai_credit_transactions;
begin
  if _uid is null then return jsonb_build_object('ok', false, 'reason', 'signin'); end if;
  select * into _t from public.ai_credit_transactions where id = p_tx;
  if not found or _t.user_id <> _uid or _t.kind <> 'charge' or _t.model not in ('aether', 'aurora-image')
     or _t.at < now() - interval '5 minutes' then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  return public.ai_credit_refund(p_tx, 'No answer came');
end $$;
revoke all on function public.ai_credit_refund_mine(bigint) from public, anon;
grant execute on function public.ai_credit_refund_mine(bigint) to authenticated;

notify pgrst, 'reload schema';
