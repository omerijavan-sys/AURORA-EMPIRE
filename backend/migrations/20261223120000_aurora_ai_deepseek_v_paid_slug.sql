-- Aurora AI: OpenRouter stopped serving DeepSeek V4 Flash for free (its test answered 404 and named the paid slug).
-- The picker's "DeepSeek V" keeps its place, Free plan and 1 credit; it now uses the paid model on OpenRouter.
update public.ai_models set provider_model = 'deepseek/deepseek-v4-flash'
 where id = 'deepseek-free' and provider = 'openrouter' and provider_model = 'deepseek/deepseek-v4-flash:free';
