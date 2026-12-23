-- Aurora Workspace: the terminal sandbox (Daytona) and the browser agent (Browserbase).
--
--   ai_ws_sandboxes          one Daytona sandbox per person and project: its id, state, the commands running in it,
--                            the files already copied into it (path -> hash) and the last error
--   ai_ws_browsers           one Browserbase session per person and project: its id, how to reconnect, the page it is on,
--                            whether it waits for the person (sign-in or a check), and the last error
--   ai_ws_browser_contexts   one Browserbase context per person, so sign-ins persist from one session to the next
--
-- Only the Edge Functions aurora-ws-sandbox and aurora-ws-browser (service role) read and write these tables. The app
-- never reads them directly: the browser's connect address holds a signing key, so it must stay on the server.
-- No passwords or cookies are stored here; Browserbase keeps the context (cookies) on its side.

create table if not exists public.ai_ws_sandboxes (
  user_id uuid not null references auth.users(id) on delete cascade,
  project_key text not null check (char_length(project_key) between 1 and 80),
  provider text not null default 'daytona' check (provider = 'daytona'),
  sandbox_id text,
  state text not null default 'none' check (char_length(state) <= 40),
  home text check (char_length(home) <= 200),
  runs jsonb not null default '[]' check (jsonb_typeof(runs) = 'array' and pg_column_size(runs) <= 20000),
  synced jsonb not null default '{}' check (jsonb_typeof(synced) = 'object' and pg_column_size(synced) <= 400000),
  last_command text check (char_length(last_command) <= 2000),
  last_error text check (char_length(last_error) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, project_key)
);
create index if not exists ai_ws_sandboxes_sandbox on public.ai_ws_sandboxes (sandbox_id);
alter table public.ai_ws_sandboxes enable row level security;
revoke all on public.ai_ws_sandboxes from public, anon, authenticated;

create table if not exists public.ai_ws_browser_contexts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  context_id text not null check (char_length(context_id) between 1 and 200),
  created_at timestamptz not null default now()
);
alter table public.ai_ws_browser_contexts enable row level security;
revoke all on public.ai_ws_browser_contexts from public, anon, authenticated;

create table if not exists public.ai_ws_browsers (
  user_id uuid not null references auth.users(id) on delete cascade,
  project_key text not null check (char_length(project_key) between 1 and 80),
  session_id text,
  connect_url text check (char_length(connect_url) <= 2000),
  status text not null default 'none' check (char_length(status) <= 40),
  last_url text check (char_length(last_url) <= 2000),
  handoff text check (handoff in ('signin', 'captcha')),
  last_error text check (char_length(last_error) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, project_key)
);
alter table public.ai_ws_browsers enable row level security;
revoke all on public.ai_ws_browsers from public, anon, authenticated;
