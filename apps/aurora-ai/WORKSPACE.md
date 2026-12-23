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
- **Preview**: static sites (HTML, CSS, JS) run in the panel, with phone, tablet and desktop sizes, refresh, open in a
  new tab, links between pages, and console output. When the Terminal runs a dev server, "Running app" shows it from the
  sandbox (its port is picked up from the output, or typed in).
- **Terminal** (Daytona) and **Browser agent** (Browserbase): see below.

## Terminal (Daytona) and Browser agent (Browserbase)

Both run on the server, in Supabase Edge Functions, so the keys never reach the app. Aurora AI has no server routes of
its own: `/ai/` is a static Vite site, so keys set in Vercel are never read. Both need Aurora AI Pro (or a Primegram
admin), like asking Aurora in the Workspace, because they run on the owner's Daytona and Browserbase bills.

**Terminal** (`backend/functions/aurora-ws-sandbox`): one Daytona sandbox per person and project, reused from command to
command, stopped by Daytona after 15 minutes idle and started again by the next command (3 sandboxes a person at most).
Before each command the project's changed files are copied into `~/project`; the command runs there in its own Daytona
session; its output streams into the tab as it comes (Daytona's log WebSocket, or reading the log every 0.8 s if that
can't open) and ends with the exit code. Stop ends the command, Restart runs it again. `npm run dev` on a Vite project
gets `--host 0.0.0.0` (the tab shows the command as it ran). A port in the output ("Local: http://localhost:5173/")
opens a signed preview address (1 hour) in Preview.

**Browser agent** (`backend/functions/aurora-ws-browser`): one hosted Chrome per person (keep-alive, released after 30
minutes or when closed), driven over the Chrome DevTools Protocol. The tab embeds Browserbase's live view (the real
browser, streamed), and the address bar, Back, Forward and Reload drive it. Take control lets you click and type in it.
On a sign-in page or a "prove you're human" check it stops and shows "Your turn, sign in here then click Done"; Aurora
refuses to type into password boxes. Each person has one Browserbase context, saved when a session ends, so sign-ins
persist. Browserbase's own CAPTCHA solving is off: checks are the person's to do.

**Debug** (the bug button in each tab): keys present yes or no (never the values), sandbox or session id, status, the
last command or URL, the last API error, and **Test connection**, which runs a real check on the server step by step.

### Secrets (Supabase, Project Settings, Edge Functions, Secrets; exact names)

| Secret | For | Required |
|---|---|---|
| `DAYTONA_API_KEY` | Terminal | yes (Daytona dashboard, Keys) |
| `DAYTONA_API_URL` | Terminal | no (default `https://app.daytona.io/api`) |
| `DAYTONA_TARGET` | Terminal | no (a Daytona region such as `us` or `eu`) |
| `BROWSERBASE_API_KEY` | Browser agent | yes (Browserbase dashboard, Settings) |
| `BROWSERBASE_PROJECT_ID` | Browser agent | yes (same page) |

Nothing goes in Vercel, and no `NEXT_PUBLIC_` or `VITE_` name may hold these. Keep-alive sessions need a paid Browserbase
plan (Hobby or higher); on the free plan "Start the browser" shows Browserbase's own refusal.

### Going live

1. Apply `backend/migrations/20261223210000_aurora_ai_workspace_runtime.sql` (tables `ai_ws_sandboxes`, `ai_ws_browsers`,
   `ai_ws_browser_contexts`; only the functions can read them).
2. Deploy `aurora-ws-sandbox` and `aurora-ws-browser` with verify_jwt = false (they check the session themselves), with
   `_shared/aurora-ws-cdp.ts` and `_shared/aurora-ws-sandbox.ts`.
3. Rebuild `/ai/` with `apps/aurora-ai/build.sh` and push.

### Server interface (for Aurora's tools and the rest of the Workspace)

POST to `/functions/v1/<function>` with the person's Supabase session as `Authorization: Bearer …`, the publishable key
as `apikey`, and `{ action, project, … }`. Errors come back as `{ error }` with the server's own words and an HTTP status.
The app's clients are `src/workspace/sandbox.ts` (`terminalFor(project)`, `wsCall`) and `src/workspace/browser.ts`
(`browserFor(project)`).

`aurora-ws-sandbox`: `status`, `test`, `ensure`, `sync {files:[{path, content, hash}], remove:[path]}`,
`exec {command, env?}` → `{session, cmd}`, `logs {session, cmd, offset}` → server-sent events `{t:"out"|"err", x}`,
`{t:"info"|"error", x}`, `{t:"exit", code}` or `{t:"more", offset}`, `output {session, cmd}` → `{output, exit}`,
`run {command, wait?}` → `{exit, running, output}` (waits up to 120 s), `kill {session?}`, `preview {port}` → `{url}`,
`stop`, `delete`.

`aurora-ws-browser`: `status`, `test`, `open` → `{session_id, live}`, `live`, `act {do, …}` with `navigate {url}`, `back`,
`forward`, `reload`, `click {selector | text}`, `type {selector | text, value, enter?}`, `press {key}`, `scroll {dy}`,
`read` → `{text, links}`, `screenshot` → `{screenshot}` (JPEG, base64), `state`; every step answers
`{url, title, handoff: "signin" | "captcha" | null, live}`. `done` (the person finished their part), `stop`.

### Tests

- `deno test -A --config backend/test/ws.deno.json backend/test/test_ws_sandbox_fn.ts`: the terminal function against a
  stand-in Daytona that runs commands for real (sync, exec, streamed logs with offsets, run, preview, kill, restart after
  auto-stop, real errors, Test connection).
- With a headless Chrome on port 9333 and `CDP_URL` set: `backend/test/test_ws_cdp.ts` (opening, typing, clicking,
  scrolling, screenshots, sign-in and check detection on real pages) and `backend/test/test_ws_browser_fn.ts` (the
  browser function against a stand-in Browserbase API whose sessions are that Chrome).
- `apps/aurora-ai/test/workspace-ui/run.mjs` covers both tabs, the Debug panels, Preview's running app and the hand-off.

## Later phases, and what each needs

| Phase | What | Accounts and keys |
|---|---|---|
| 2. GitHub push | OAuth sign-in, choose repo and branch, read, branch, commit with an AI message, push, pull, diffs, pull requests, Actions and deploy status; pushing to main always asks | A **GitHub OAuth App** (or GitHub App) for Aurora AI: `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` as Supabase secrets, callback `https://auroraprime.co.ke/ai/?workspace&github=return`. Until then, Aura Code's fine-grained token works. |
| 3. Terminal sandbox | Built: see "Terminal (Daytona) and Browser agent (Browserbase)" above | **Daytona**: `DAYTONA_API_KEY` |
| 4. Browser agent | Built: see above. Sign-ins are kept in a Browserbase context (on Browserbase's side), not in Aurora's database | **Browserbase**: `BROWSERBASE_API_KEY`, `BROWSERBASE_PROJECT_ID` |
| 5. Connectors | Cards for GitHub, Supabase, Vercel, Netlify, Firebase, Google Search Console, Google Drive, Notion, Stripe, each with connect, status, disconnect and its permissions | **Supabase**: an OAuth app (Supabase dashboard, Integrations) `SUPABASE_OAUTH_CLIENT_ID` / `SUPABASE_OAUTH_CLIENT_SECRET`. **Vercel**: an Integration `VERCEL_CLIENT_ID` / `VERCEL_CLIENT_SECRET` (or a personal token per person). **Netlify**: an OAuth app `NETLIFY_CLIENT_ID` / `NETLIFY_CLIENT_SECRET`. **Google** (Search Console, Drive, Firebase): a Google Cloud OAuth client `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` with those APIs on (Search Console scopes need Google's verification). **Notion**: a public integration `NOTION_CLIENT_ID` / `NOTION_CLIENT_SECRET`. **Stripe**: each person pastes a restricted key, stored encrypted with `WORKSPACE_ENCRYPTION_KEY`. Composio (already connected for chat) can cover GitHub, Google Drive and Notion. |

All keys go in Supabase Edge Function secrets, never in the app, in chat, or in project files.

## Going live (phase 1)

1. Apply `backend/migrations/20261223200000_aurora_ai_workspace.sql` to the live Supabase project.
2. Rebuild `/ai/` with `apps/aurora-ai/build.sh` and push.

Phase 1 needed no new function. The Terminal and the Browser agent have their own steps above.

## Tests

- `python3 backend/test/test_ai_workspace_db.py` (local Postgres): row level security, path rules, limits, the steps that
  always ask, append-only logs, moving and deleting folders.
- `node apps/aurora-ai/test/workspace.test.mjs`: tool calls, edits, permissions, context and retrieval, the tree,
  secrets, the preview, and the agent loop against a stand-in for Aurora.
- `JSDOM=… node apps/aurora-ai/test/workspace-ui/run.mjs [narrow]`: the whole Workspace in a simulated browser, on a
  computer and on a phone.
