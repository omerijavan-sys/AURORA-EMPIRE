-- Aurora AI: the Free-plan picks that weren't answering in the model test (GPT Mini, Claude Haiku: their OpenAI and Anthropic
-- accounts have no credit) move to the Lite plan, at the owner's ask (Dec 23, 2026). Credits stay 1. Applied live.
update public.ai_models set min_plan = 'lite' where id in ('oa-gpt-5-4-mini', 'haiku') and min_plan = 'free';
