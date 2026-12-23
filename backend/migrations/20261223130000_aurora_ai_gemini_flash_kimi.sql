-- Aurora AI: the picker's Gemini Flash and Kimi didn't answer the model test within 45 seconds (Dec 23, 2026).
-- Gemini Flash now uses gemini-2.5-flash (answered in under a second). Kimi moves from Nvidia to OpenRouter
-- (Kimi K3.1 Pro); the Nvidia row goes back to an ordinary synced model.
update public.ai_models set featured = null, source = 'sync', name = 'Kimi K3.1 Pro' where id = 'nv-moonshotai-kimi-k3-1-pro';
update public.ai_models set featured = 13, name = 'Kimi', tagline = 'Moonshot''s model', source = 'manual', min_plan = 'lite', credits = 5, enabled = true, admin_off = false
 where id = 'or-moonshotai-kimi-k3-1-pro';
update public.ai_models set provider_model = 'gemini-2.5-flash' where id = 'gemini-flash' and provider = 'google';
