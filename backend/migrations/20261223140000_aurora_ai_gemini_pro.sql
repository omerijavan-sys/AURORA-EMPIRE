-- Aurora AI: the picker's Gemini Pro (gemini-pro-latest) was over its limit (429) and gemini-2.5-pro answered 404.
-- It now uses gemini-3.1-pro-preview (Dec 23, 2026; applied live). Google still limits it (429) on the current key.
update public.ai_models set provider_model = 'gemini-3.1-pro-preview' where id = 'gemini-pro' and provider = 'google';
