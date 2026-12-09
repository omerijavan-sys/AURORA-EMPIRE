# Backend for developer uploads and Aurora AI (not applied yet)

Nothing in this folder is live. It changes Primegram X's database and server, so it waits for Java Prime's approval.
This folder is kept out of the website by `.vercelignore`.

## What it adds

| Part | What it does |
|---|---|
| `migrations/20261202090000_store_uploads_and_aurora_ai.sql` | Lets people sign in to **Aurora AI** with Primegram (`aurora-ai`). Keeps their chats (`ai_chats`, `ai_messages`) with limits: 10 questions a minute, 200 a day, 100 chats, 400 messages a chat. Adds `store_submissions` and a private `store-submissions` bucket for developer uploads (50 MB APK, 3 waiting at a time, 8 a day). Every table is closed to the API; people reach their own rows only through functions that check their key. |
| `functions/aurora-ai-chat` | Aurora AI's answers. The same providers, fresh web lookup and photo reading as `prime-ai-chat`, but it checks the Aurora AI key and saves the question and answer to the person's history. |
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

## AuraTunes (not applied yet)

| Part | What it does |
|---|---|
| `migrations/20261209120000_auratunes.sql` | Lets people sign in to **AuraTunes** with Primegram (`auratunes`). Adds the catalogue (`auratunes_tracks`, starting with the six tracks the app ships with), My Library on the account (`auratunes_saves`, up to 2000 tracks) and play counts (`auratunes_plays`: once per track every 30 minutes, at most 120 counted plays an hour, kept for a day). Every table is closed to the API; anyone may browse the catalogue through `auratunes_catalog`, and people reach their own library only through functions that check their AuraTunes key. Hidden tracks and tracks by suspended accounts are never listed. No payments. |
| `primegram/primegram-auratunes.patch` | For `liquid-dream-social`: lets `auratunes` sign in (it can only come back to `https://aurora-empire.vercel.app/auratunes/` or the AuraTunes Android app, `auratunes://signin`), tests for that, and a copy of the migration. |

No new edge function or secret: AuraTunes calls the database functions directly with the public key, like Aurora AI's history.

### To apply (after approval)

1. `git apply backend/primegram/primegram-auratunes.patch` in `liquid-dream-social`.
2. Apply the migration to the Supabase project. It needs the four sign-in migrations before it (`20261130150000`, `20261130200000`, `20261202090000`, `20261203210000`), which are already live.
3. Deploy the Primegram website, so `/connect?app=auratunes` works.
4. Only then turn the backend on in AuraTunes and publish it: see "Going live" in `apps/auratunes/README.md`. Until then AuraTunes shows no sign-in and calls nothing.

### Tests

- `test/test_auratunes_db.py`: the migration on a local Postgres 16, on top of Primegram's real sign-in migrations (61 checks).
  `PRIMEGRAM_MIGRATIONS=/path/to/liquid-dream-social/supabase/migrations python3 backend/test/test_auratunes_db.py`
- `apps/auratunes/test/backend.e2e.mjs`: the app with the backend on, in a real browser against a pretend Primegram and database (63 checks), and with it off (5 checks). `npm run test:backend` in `apps/auratunes`.
- `src/test/appSignIn.test.tsx` in `liquid-dream-social` (from the patch): where Primegram sends the answer, and what the person is told.

Not tested against the real Supabase or the real Primegram sign-in page, and the Android sign-in return has not been tried on a phone.
