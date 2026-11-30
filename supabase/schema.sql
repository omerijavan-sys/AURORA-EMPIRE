-- Aurora Crush tables. Run once in the Supabase SQL editor.
-- Only the server (secret / service_role key) can read or write: row level
-- security is on and there are deliberately no policies for the public roles.

create table if not exists crush_users (
  id          text primary key,           -- handle in lower case
  handle      text not null,
  key_hash    text not null unique,       -- hash of the owner's private key
  town        text,
  paused      boolean not null default false,
  device_id   text not null,
  created_at  bigint not null
);

create table if not exists crush_notes (
  id            text primary key,
  owner         text not null references crush_users (id) on delete cascade,
  body          text not null,
  sender_name   text,
  letter        text,
  town          text,
  clue          text,
  sender_id     text not null,
  sender_print  text not null,
  status        text not null check (status in ('delivered', 'reported', 'blocked', 'deleted')),
  created_at    bigint not null
);
create index if not exists crush_notes_owner on crush_notes (owner, created_at desc);
create index if not exists crush_notes_recent on crush_notes (created_at desc);

create table if not exists crush_unlocks (
  id          text primary key,           -- owner:number, so one invite credit is used once
  owner       text not null references crush_users (id) on delete cascade,
  note_id     text not null unique,
  created_at  bigint not null
);
create index if not exists crush_unlocks_owner on crush_unlocks (owner);

create table if not exists crush_invites (
  id          text primary key,           -- the invited phone, so it only counts once
  inviter     text not null references crush_users (id) on delete cascade,
  invitee     text not null,
  ip_hash     text not null,
  created_at  bigint not null
);
create index if not exists crush_invites_inviter on crush_invites (inviter, created_at desc);

create table if not exists crush_blocks (
  id            text primary key,
  owner         text not null references crush_users (id) on delete cascade,
  sender_id     text not null,
  sender_print  text not null,
  created_at    bigint not null
);
create index if not exists crush_blocks_owner on crush_blocks (owner);

create table if not exists crush_wall (
  id          text primary key,
  body        text not null,
  town        text,
  mood        text not null check (mood in ('sweet', 'funny', 'dramatic', 'bold')),
  status      text not null check (status in ('pending', 'live', 'hidden')),
  device_id   text not null,
  created_at  bigint not null
);
create index if not exists crush_wall_live on crush_wall (status, created_at desc);

create table if not exists crush_reports (
  id          text primary key,
  kind        text not null check (kind in ('note', 'wall')),
  target_id   text not null,
  owner       text,
  reason      text not null,
  body        text not null,
  status      text not null check (status in ('open', 'closed')),
  created_at  bigint not null
);
create index if not exists crush_reports_open on crush_reports (status, created_at desc);

create table if not exists crush_counters (
  id  text primary key,
  n   bigint not null default 0
);

create or replace function crush_bump (p_id text) returns bigint
language sql
set search_path = public
as $$
  insert into crush_counters as c (id, n) values (p_id, 1)
  on conflict (id) do update set n = c.n + 1
  returning n;
$$;

alter table crush_users    enable row level security;
alter table crush_notes    enable row level security;
alter table crush_unlocks  enable row level security;
alter table crush_invites  enable row level security;
alter table crush_blocks   enable row level security;
alter table crush_wall     enable row level security;
alter table crush_reports  enable row level security;
alter table crush_counters enable row level security;

revoke all on crush_users, crush_notes, crush_unlocks, crush_invites, crush_blocks,
  crush_wall, crush_reports, crush_counters from anon, authenticated;
grant all on crush_users, crush_notes, crush_unlocks, crush_invites, crush_blocks,
  crush_wall, crush_reports, crush_counters to service_role;

revoke execute on function crush_bump (text) from public, anon, authenticated;
grant execute on function crush_bump (text) to service_role;
