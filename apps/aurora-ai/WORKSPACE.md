# Aurora Workspace

Aurora AI's coding workspace, like Claude Code, Cursor or Replit: projects and chats on the left, Aurora in the middle,
and a side panel on the right (Files, Preview, Browser, Terminal, Connectors, Context) that you can resize or hide. On
phones the side panel is a sheet that slides up from the bottom (swipe it down to close), and projects open from the menu.

Open it from the home screen (Workspace), the side menu, or `/ai/?workspace`. Chat, images, video, music, Aura Code and
Connectors are unchanged.

## Phase 1 (this release): files, editor, permissions, context

- **Projects and files** in Supabase (`ai_ws_projects`, `ai_ws_files`), each person's own by row level security. Text and
  code files up to 1 MB, 2,000 entries and 50 MB a project, 50 projects a person. Until the migration is applied the
  Workspace keeps projects on the device and says so ("On this device").
- **File tree**: new file, new folder, rename and move (folders too), delete, upload, find by name or search inside files.
- **Editor**: Monaco (the editor of VS Code), loaded from jsDelivr when the Workspace opens; a plain editor takes over if it
  can't load. Tabs, a dot on unsaved tabs, Ctrl+S (Cmd+S) saves. Syntax for HTML, CSS, JS, TS, TSX, Python, JSON,
  Markdown, SQL and more.
- **Aurora's changes as diffs**: Accept or Reject each file, or all at once. In Full Auto they apply at once, with Undo.
- **Tool calls**: Aurora plans (a checklist), reads, lists and searches files, writes and edits many files in one answer
  (find and replace blocks, or whole files), renames, makes folders, asks before deleting, and reads public web pages.
  Each call shows as a card with its input, status and result. Steps from later phases say they aren't set up, and run
  nothing.
- **Agent loop**: Aurora carries on until the task is done (up to 10 steps), retries a failing step at most 3 times, then
  reports. Answers stream; Stop and Resume. Every step goes in the activity timeline. Each step is one message to
  Aurora and uses credits like one.
- **Permissions** (Workspace settings): Ask Always, Auto Safe (default), Full Auto; Allow / Deny / Always allow for this
  project; a permission history. Always asks, even in Full Auto: deleting, pushing to main, production deploys, SQL that
  drops, truncates or deletes, sending email or messages, payments, and sign-in or security changes. The database
  refuses "Always allow" for those too.
- **Context**: a meter (tokens used of 60k), a warning at 80%, Compact now and automatic compacting at 90% (a summary that
  keeps goals, decisions and the file list), Clear context, pinned files, @file mentions in the chat, and smart context
  (the project is indexed and only the best-matching files and parts go with each question; "Aurora read" shows which).
- **AURORA.md**: every project starts with it, and Aurora reads it first, every time: stack, rules, where keys are kept
  (names only), deployment.
- **Security**: `.env` files are refused, text that looks like a key gets a warning before it's saved or accepted, the
  preview runs in a sandboxed frame that can't reach Aurora AI, and page text Aurora reads is marked as information,
  never instructions.
- **Preview** (works today for static sites): HTML, CSS and JS run in the panel, with phone, tablet and desktop sizes,
  refresh, open in a new tab, links between pages, and console output. Projects that need `npm run dev` wait for phase 3.
- **Browser** (reading works today): address bar, back, forward, reload; pages that allow it show in a frame, the rest as
  readable text through Aurora Browser's page service.

## Later phases, and what each needs

| Phase | What | Accounts and keys |
|---|---|---|
| 2. GitHub push | OAuth sign-in, choose repo and branch, read, branch, commit with an AI message, push, pull, diffs, pull requests, Actions and deploy status; pushing to main always asks | A **GitHub OAuth App** (or GitHub App) for Aurora AI: `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` as Supabase secrets, callback `https://auroraprime.co.ke/ai/?workspace&github=return`. Until then, Aura Code's fine-grained token works. |
| 3. Terminal sandbox | Run `npm install`, `npm run dev`, `npm run build`, `python main.py`, `pip install` in an isolated sandbox with live logs, run / stop / restart, time limits, and the running app in Preview | An **E2B** account (e2b.dev) and API key as the Supabase secret `E2B_API_KEY`; deploy `aurora-ws-sandbox` (its scaffold is in `backend/functions`). E2B bills by sandbox time. |
| 4. Browser agent | Aurora opens pages, clicks, types, scrolls and takes screenshots; you sign in yourself inside the panel (Aurora never asks for or keeps passwords); cookies kept per person, encrypted; "index my site" in Search Console | A hosted browser: **Browserbase** (`BROWSERBASE_API_KEY`, `BROWSERBASE_PROJECT_ID`), or Steel / Hyperbrowser; plus `WORKSPACE_ENCRYPTION_KEY` (32 random bytes) for stored sessions. |
| 5. Connectors | Cards for GitHub, Supabase, Vercel, Netlify, Firebase, Google Search Console, Google Drive, Notion, Stripe, each with connect, status, disconnect and its permissions | **Supabase**: an OAuth app (Supabase dashboard, Integrations) `SUPABASE_OAUTH_CLIENT_ID` / `SUPABASE_OAUTH_CLIENT_SECRET`. **Vercel**: an Integration `VERCEL_CLIENT_ID` / `VERCEL_CLIENT_SECRET` (or a personal token per person). **Netlify**: an OAuth app `NETLIFY_CLIENT_ID` / `NETLIFY_CLIENT_SECRET`. **Google** (Search Console, Drive, Firebase): a Google Cloud OAuth client `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` with those APIs on (Search Console scopes need Google's verification). **Notion**: a public integration `NOTION_CLIENT_ID` / `NOTION_CLIENT_SECRET`. **Stripe**: each person pastes a restricted key, stored encrypted with `WORKSPACE_ENCRYPTION_KEY`. Composio (already connected for chat) can cover GitHub, Google Drive and Notion. |

All keys go in Supabase Edge Function secrets, never in the app, in chat, or in project files.

## Going live (phase 1)

1. Apply `backend/migrations/20261223200000_aurora_ai_workspace.sql` to the live Supabase project.
2. Rebuild `/ai/` with `apps/aurora-ai/build.sh` and push.

No new function has to be deployed for phase 1 (`aurora-ws-sandbox` waits for phase 3).

## Tests

- `python3 backend/test/test_ai_workspace_db.py` (local Postgres): row level security, path rules, limits, the steps that
  always ask, append-only logs, moving and deleting folders.
- `node apps/aurora-ai/test/workspace.test.mjs`: tool calls, edits, permissions, context and retrieval, the tree,
  secrets, the preview, and the agent loop against a stand-in for Aurora.
- `JSDOM=… node apps/aurora-ai/test/workspace-ui/run.mjs [narrow]`: the whole Workspace in a simulated browser, on a
  computer and on a phone.
