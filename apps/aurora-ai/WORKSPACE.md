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

## Later phases, and what each needs

| Phase | What | Accounts and keys |
|---|---|---|
| 2. GitHub push | OAuth sign-in, choose repo and branch, read, branch, commit with an AI message, push, pull, diffs, pull requests, Actions and deploy status; pushing to main always asks | A **GitHub OAuth App** (or GitHub App) for Aurora AI: `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` as Supabase secrets, callback `https://auroraprime.co.ke/ai/?workspace&github=return`. Until then, Aura Code's fine-grained token works. |
| 3. Terminal sandbox | Run `npm install`, `npm run dev`, `npm run build`, `python main.py`, `pip install` in an isolated sandbox with live logs, run / stop / restart, time limits, and the running app in Preview | Being built on **Daytona** (`aurora-ws-sandbox`). The agent reaches it through `backend/functions/_shared/aurora-ws-sandbox-client.ts` (`status`, `run`, `preview`, `output`, `sync`); until it is deployed, `run_command` and `start_preview` say they aren't set up and run nothing. |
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
