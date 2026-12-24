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

## Slash commands and Plan mode (3.8)

- **Plan mode** (the map button by the message box, or `/plan`): Aurora reads the files and answers with a plan, file by
  file, and changes nothing: the server refuses every file change and command in that turn (`plan_only`), and code in her
  reply isn't written to files. "Build it" under the plan (or `/build`) turns Plan mode off and carries it out.
  `/plan <task>` plans one task.
- **Slash commands**: type `/` in the chat box. `/review` and `/explain` run in Plan mode, so they change nothing; `/test`
  runs the program check and fixes what fails; `/init` writes AURORA.md; `/compact`, `/clear`, `/undo` and `/mode
  ask|safe|auto` act on the Workspace; `/help` lists them. A project adds its own with Markdown files in
  `.aurora/commands/` (`.aurora/commands/release-notes.md` is `/release-notes`); `$ARGUMENTS` is what's typed after it.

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
- `apps/aurora-ai/test/workspace-preview/preview.test.ts` runs a static Preview in a real headless Chrome and checks that
  links, `#` links, forms and code that sets `location` stay in the frame (`CDP_URL=… deno test -A …`).

### Preview notes
- Static Preview is a sandboxed `srcdoc` frame. A `srcdoc` page resolves addresses against the app's own address, so a
  `href="#"` "Get started" used to open Aurora AI inside the frame. The page now gets `<base href="about:blank">` (nothing
  relative can resolve to Aurora AI) and the bridge opens the project's page for links, forms and `location` changes.
- Running app: Daytona shows a "Preview URL Warning" page the first time a browser opens a preview address. Only the
  `X-Daytona-Skip-Preview-Warning: true` header skips it, and a frame can't send headers. The lasting fixes are a Daytona
  Tier 3 organization, or a custom preview proxy on our own domain that adds the header. Until then the same signed
  address is reused for 50 minutes, so the page shows once per address.
- The tab bar's Full screen button fills the screen with whichever tab is open (Esc or the button again to leave).

## Aurora as a coding agent (Dec 23 fix)

Aurora used to answer in the Workspace like a chatbot: her tools were text tags described in a prompt, the browser looked
for those tags, and when a model wrote a ``` code block instead, nothing was written and the whole file showed in chat.
Now the agent runs on the server:

- **Real tools with strict JSON schemas** (`backend/functions/_shared/aurora-ws-agent.ts`): `plan`, `list_files`,
  `read_file`, `search_code`, `create_file`, `write_file`, `edit_file` (old_text, new_text), `rename_file`, `delete_file`,
  `run_command`, `start_preview`, `read_terminal_logs`, `browser_open`, `browser_read`. They go to the model as native
  tools (OpenAI-style function calling for OpenAI, Gemini, Groq, xAI, DeepSeek, OpenRouter, Nvidia; tool use for Claude).
  A model that can't take tools gets the same tools as `<tool name="…">` tags, read on the server. Arguments are checked
  against the schema on the server (missing, wrong type or extra arguments come back to the model as an error to fix).
- **The loop** (`aurora-ai-chat`, `mode: "agent"`): message → model → tool calls run on the server → results go back to
  the model → repeat, up to 25 steps, until it stops calling tools → a short summary. Each step streams to the app as an
  event and shows as a card ("Creating app.js", "Editing style.css", "Running npm run dev") with ✓ or an error, the
  lines added and removed, and the diff or output when opened. The first model call is paid by the request; each further
  call takes the model's credits again; a request that made no model call gives its credits back. A run that needs the
  person (a permission popup) or more time (about 95 seconds a request) hands its state to the app, which sends it back
  to carry on.
- **The safety net**: any code block of more than 10 lines in Aurora's reply text is taken out, written to a project
  file (its name from the words just before it, its first line, or its language: html → index.html, css → style.css,
  js → app.js…), and the reply shows "Wrote app.js (42 lines)" instead. Shell commands and output are folded, never
  written. In the chat, any code block over 15 lines stays folded with "View in file" and Copy, wraps, and never scrolls
  sideways.
- **Files**: `ai_ws_files` stays the one store. In Full Auto the server saves Aurora's writes there at once (Undo
  works); in Auto Safe and Ask Always they wait as diffs for Accept, and Aurora sees them as made. Editor edits save
  themselves 1.5 seconds after typing stops (Ctrl+S still saves at once; a file that looks like it holds a secret waits
  for Ctrl+S, which asks). Saved files are copied into the terminal sandbox when it is set up.
- **Permissions** are read from the project's rows on the server: reads run (they ask in Ask Always), file changes go by
  the mode, `run_command` and `start_preview` ask unless Full Auto or "Always allow", deletes always ask.
- **Preview** runs the whole static project: linked CSS (with its `@import`s), scripts (a `defer` script now runs after
  the page, as in a browser), ES modules with their imports of other project files, JSON imports and SVG pictures. After
  Aurora changes a static site, the Workspace loads it in a hidden frame; errors go back to Aurora to fix, at most 3 times
  for one question. Projects with npm scripts run in the terminal sandbox (`start_preview`) and show its address.
- Projects still kept on the device send their files with the request; nothing is written on the server for them.

Tests: `node --experimental-strip-types backend/test/ws-agent/agent.test.mjs` (the loop with stand-in models),
`JSDOM=… node --experimental-strip-types backend/test/ws-agent/feed.e2e.mjs` (the social feed and purple background test,
run in a simulated browser), plus the Workspace tests below.

## Run, test, debug and fix (Dec 23)

Aurora doesn't hand over a program she hasn't run. When she stops calling tools after changing a project that runs, the
Workspace checks it in the terminal sandbox first, and sends her back to fix whatever fails.

- **The check** (`backend/functions/_shared/aurora-ws-checks.ts`, tool `test_program`): read from the project's files, in
  order, each step its own card ("Installing packages", "Building", "Running the tests", "Starting the program"):
  - Node.js (`package.json`): `npm install`; `npm run build` (or `npx tsc --noEmit` with a tsconfig and no build script);
    `CI=true npm test` when there's a real test script; `npm start` (or `npm run dev` with no build, or `node <main>`) for
    20 seconds. A Vite or Next app is checked by its build, not by starting its dev server.
  - Python: `pip install -r requirements.txt`; `python3 -m compileall`; `pytest` when there are test files (it installs
    pytest if needed); `python3 main.py` (or app.py, run.py, server.py, bot.py, or the one script) for 20 seconds, with no
    typed input.
  - Go (`go.mod`): `go build ./...`, `go test ./...`. Rust (`Cargo.toml`): `cargo build`, `cargo test`. A Node.js script
    with no package.json: `node --check`, then 20 seconds of running it.
  - Starting passes when the program ends with exit 0, keeps running for 20 s (a server, a bot, a game loop), or stops
    only to wait for typed input. Every other step passes on exit 0. A tool the sandbox doesn't have (exit 127) is
    reported as not checked, not as a bug. A step still running when its wait ends is reported as unfinished.
  - When a step fails, the later steps of that check are skipped (their cards say so).
  - A static site (index.html, CSS, JS) has no sandbox check: the Workspace opens it in a hidden preview and sends its
    errors back, as before.
- **The loop**: Aurora can run `test_program` (step `all`, or one step) whenever she likes, and is told to after building
  or fixing anything that runs, to write a few tests for real logic, and never to delete, skip or weaken a test or fake
  output. When she stops, the check runs by itself unless she already ran it after her last change and it passed. If it
  fails, the failing output goes back to her with the instruction to fix the code, for up to **5 fix rounds**; then she
  stops and the chat says plainly what still fails ("Not working yet: after 5 rounds of fixes, running the tests still
  fails"). A passing check ends with "Tested in the sandbox and working: installing packages ✓, running the tests ✓,
  starting the program ✓ (…)" and costs no extra model call. Saying no to the check, or a Workspace without the
  terminal, ends with "Not tested" or "Not run or tested", never a claim that it works.
- **Permissions**: the check is a sandbox step like `run_command`: it runs in Full Auto, asks in Auto Safe and Ask Always
  (one ask covers every step of that check; "Always allow" covers it for the project). In Auto Safe it tests Aurora's
  changes that are waiting for review (they're copied into the sandbox, not saved).
- **Credits and time**: the check itself uses no credits (it runs on the owner's Daytona sandbox). Each fix round is at
  least one more model call, charged like any step; the 25-step limit per run still applies. A sandbox step never starts
  after 95 s of a request and never waits past 140 s (`AURORA_AGENT_HARD_MS`); the run carries on in the next request.

Tests: `node --experimental-strip-types backend/test/ws-agent/check.test.mjs` (the loop with a stand-in model and a real
sandbox on the test computer: npm, node --test, python3, pytest really run).

Going live: rebuild `/ai/` first (the app has to know the new tool before the server sends it), then deploy
`aurora-ai-chat` (with `_shared/aurora-ws-agent.ts`, `_shared/aurora-ws-checks.ts`, `_shared/aurora-ws-sandbox-client.ts`).
No migration, no new secret.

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
