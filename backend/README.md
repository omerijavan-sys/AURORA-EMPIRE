# Backend for developer uploads and Aurora AI

The Aurora AI and upload parts were applied on 2 December 2026. Aurora AI itself now runs on Primegram X's own Aurora (see `apps/aurora-ai/`), so `test/ai-web.e2e.mjs` tests the old page; the `aurora-ai` sign-in is still used by the other pages' Sign in with Primegram.

When first written, nothing in this folder was live. It changes Primegram X's database and server, so it waits for Java Prime's approval.
This folder is kept out of the website by `.vercelignore`.

## What it adds

| Part | What it does |
|---|---|
| `migrations/20261202090000_store_uploads_and_aurora_ai.sql` | Lets people sign in to **Aurora AI** with Primegram (`aurora-ai`). Keeps their chats (`ai_chats`, `ai_messages`) with limits: 10 questions a minute, 200 a day, 100 chats, 400 messages a chat. Adds `store_submissions` and a private `store-submissions` bucket for developer uploads (50 MB APK, 3 waiting at a time, 8 a day). Every table is closed to the API; people reach their own rows only through functions that check their key. |
| `migrations/20261210150000_saved_posts_and_comment_replies.sql` | For **PrimeGram Elite**: `post_saves` (saved posts, private to whoever saved them; only posts they can see) and `post_comments.parent_id` (replies, one level deep, on the same post). Additive: PrimeGram X keeps working unchanged. Tested by `test/test_saves_replies_db.py` (16 checks). Until it is applied, Elite hides Save and Reply. |
| `migrations/20261210180000_comment_likes_and_story_highlights.sql` | For **PrimeGram Elite**: `post_comment_likes` (likes on comments, counts visible to members) and story highlights (`story_highlights`, `story_highlight_items`: only your own stories, in your own highlights; each story is still read through the posts table's rules; at most 50 highlights a person, 100 stories a highlight). Additive. Tested by `test/test_likes_highlights_db.py` (23 checks). Until it is applied, Elite hides comment hearts and highlights. |
| `migrations/20261210200000_post_tags.sql` | For **PrimeGram Elite**: `post_tags` (tagging people in posts). Only a post's owner tags, never themself, never in a story, never someone who blocked them; at most 20 a post. A tagged person gets a `mention` alert reading "tagged you in a post", removed again with the tag. The tagged person or the post's owner can remove a tag; a tag is read through the posts table's rules. Additive. Tested by `test/test_post_tags_db.py` (16 checks). Until it is applied, Elite hides tagging. |
| `migrations/20261211090000_private_accounts.sql` | For **PrimeGram Elite**: private accounts (`profiles.is_private`) and `follow_requests`. A private account's posts, stories, reels and the comments on them are seen only by the person, their followers and staff (restrictive rules added on top of the existing ones). Following one goes through `follow_or_request`, and the person answers with `respond_follow_request`; going public again turns waiting requests into follows. Adds the alert types `follow_request` and `follow_accept`, and leaves private accounts out of `challenge_leaderboard`. Nobody is private until they turn it on. Tested by `test/test_private_accounts_db.py` (39 checks). Until it is applied, Elite hides all of it. |
| `migrations/20261211120000_close_friends.sql` | For **PrimeGram Elite**: `close_friends` (one private list a person, up to 500). A story shared with visibility `close_friends` (which PrimeGram X's posts already accept) is seen by its owner and the people on their list; removing someone hides those stories from them at once. Nobody can read whose list they are on. Story comments now follow their story's rules, so nobody reads or writes comments on a story they can't see. Additive. Tested by `test/test_close_friends_db.py` (24 checks). Until it is applied, Elite hides close friends. |
| `migrations/20261211180000_aurora_ai_free_and_my_chats.sql` | For **Aurora AI 3.1**: `ai_free_turn` counts free questions (10 a day per hashed device, 40 per hashed network, 4 a minute, 3000 a day in all; rows deleted after 24 hours; service role only), and `ai_my_chats`, `ai_my_chat_load`, `ai_my_chat_save`, `ai_my_chat_rename`, `ai_my_chat_delete`, `ai_my_history_clear`, `ai_my_export` save chats for people signed in with their Primegram X account (keyed on `auth.uid()`; anonymous and banned users get nothing; same limits as before). Applied live. Tested by `test/test_free_my_chats_db.py` (37 checks). |
| `migrations/20261211210000_aurora_ai_models.sql` | For **Aurora AI 3.2**: `ai_my_model_turn(model)` gives each Aurora AI model its own daily allowance a person (Aether-V1 300, Krypton 200, Vortex-Coder 150, Obsidian-1 60, Apex-1 40) and 10 questions a minute in all, keyed on `auth.uid()`; anonymous and banned users get nothing. `ai_model_turns` keeps only the person, model and time, for 24 hours. Applied live. Tested by `test/test_ai_models_db.py` (19 checks). |
| `functions/aurora-ai-chat` | Aurora AI's answers. The same providers, fresh web lookup and photo reading as `prime-ai-chat`, but it checks the Aurora AI key and saves the question and answer to the person's history. Since version 4 it also takes `{free: true, device, messages}` without an account: text only, never saved, limited by `ai_free_turn`, with the questions left in the `X-Free-Left` header; and optional `prefs` (the person's settings) added to Aurora's instructions. Since version 5, `model` picks Aether-V1, Krypton, Vortex-Coder, Obsidian-1 or Apex-1 (each a list of real models tried in order, with its own instructions and wait), and people signed in with Primegram X can send their session as the Authorization header, with up to three leading system notes and `mode: "tool"` for Aura Code; their chats are saved by the app, not here. |
| `functions/store-upload` | Gives a developer one short-lived permission to send an APK into the private bucket, deletes the file when they withdraw, and gives an admin a 10 minute link to download one. |
| `primegram/primegram-aurora-ai-and-uploads.patch` | For `liquid-dream-social`: lets `aurora-ai` sign in (it can only come back to `https://aurora-empire.vercel.app/ai/`), adds the admin panel "Apps sent to Prime Store", and copies the migration, the two functions and `config.toml` entries. |

## To apply (after approval)

1. `git apply backend/primegram/primegram-aurora-ai-and-uploads.patch` in `liquid-dream-social`.
2. Apply the migration to the Supabase project, then deploy `aurora-ai-chat` and `store-upload` (both `verify_jwt = false`).
   The functions use the secrets the project already has (`GROQ_API_KEY`, `GEMINI_API_KEY`, `AI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
3. Deploy the Primegram website, so `/connect?app=aurora-ai` works.
4. Only then publish the Prime Store change (`ai/`, the upload page, the Aurora AI listing). Before step 3 the new sign-in buttons would show "This sign-in link is not complete".

## Tests

- `test/test_uploads_ai_db.py`: the database, on a local Postgres 16 with Supabase's roles stubbed (110 checks).
- `test/functions.test.mjs`: both functions, with the database, storage and AI providers pretended (46 checks).
- `test/ai-web.e2e.mjs`, `test/store-uploads.e2e.mjs`: the Aurora AI page and the upload form in a real browser against a pretend Primegram (38 and 20 checks).

Not tested against the real Supabase: the actual Storage upload from a browser, and the live AI providers.
