-- Aurora AI: GPT-6.3 Astra (OpenAI, gpt-6.3-astra) joins the picker, last (featured 25), at the owner's ask (Dec 23, 2026).
-- A hand-made row, so the 12-hourly sync keeps its name. Lite plan, 5 credits, like GPT. Applied live.
update public.ai_models set featured = 25, name = 'GPT-6.3 Astra', tagline = 'By OpenAI', source = 'manual',
  enabled = true, admin_off = false, sort = 2500
where id = 'oa-gpt-6-3-astra';
