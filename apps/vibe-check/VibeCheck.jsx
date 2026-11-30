/**
 * Vibe Check: anonymous replies with shareable links.
 * One file. Needs React 18+ and Tailwind CSS (v3.4+ or v4).
 *
 * Replies are stored in Supabase (see SUPABASE below and the SQL near
 * `storageService`). With SUPABASE empty it runs in DEMO MODE: everything stays
 * in this browser's localStorage. No extra packages are needed.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";

/* ------------------------------------------------------------------ config */

// Connected to the "vibe-check" project. Empty both for demo mode. The publishable key is meant to be public.
// Never put a secret or service_role key here.
const SUPABASE = {
  url: "https://zvtttwmqrdmsdiwaaqoz.supabase.co",
  key: "sb_publishable_LT2jyQQzZWxGNKwdebVebA_E5OTtL9c",
};
const APP_NAME = "Vibe Check";
// Inside the Android app, shared links must point at the public website.
const PUBLIC_URL = "https://aurora-empire.vercel.app/vibe/";
// The Android app injects this bridge; it is undefined in a normal browser.
const nativeApp = () => window.VibeNative;
const TTL_MS = 48 * 60 * 60 * 1000;
const LIMIT = { name: 24, prompt: 100, text: 240 };
const REACTIONS = [
  ["🔥", "Fire"], ["😍", "Love it"], ["😂", "Funny"],
  ["👀", "Curious"], ["💀", "I'm dead"], ["💯", "So true"],
];
const THEMES = [
  { id: "confession", icon: "🤫", prompt: "Send an honest confession", colors: ["#ff4fb0", "#a78bfa"] },
  { id: "aura", icon: "🔮", prompt: "Rate my aura 1-10", colors: ["#3ef2ff", "#8f7bff"] },
  { id: "impression", icon: "👀", prompt: "What's your first impression of me?", colors: ["#d2ff4d", "#2ee6c5"] },
  { id: "compliment", icon: "💛", prompt: "Tell me something you like about me", colors: ["#ffc247", "#ff6d85"] },
];
const CUSTOM_COLORS = ["#b69cff", "#3ef2ff"];
const colorsFor = (prompt) => THEMES.find((t) => t.prompt === prompt)?.colors ?? CUSTOM_COLORS;
const gradient = (colors) => `linear-gradient(135deg, ${colors[0]}, ${colors[1]})`;
const DISPLAY = '"Unbounded", ui-rounded, system-ui, sans-serif';
const BODY = '"Manrope", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/* ----------------------------------------------------------------- helpers */

// Text from forms and URLs is untrusted: strip control and direction-override characters, then cap it.
function clean(value, max, multiline = false) {
  let out = String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F‎‏‪-‮⁦-⁩]/g, "");
  if (multiline) {
    let breaks = 0;
    out = out.replace(/\n{2,}/g, "\n").replace(/\n/g, () => (++breaks > 6 ? " " : "\n"));
  } else {
    out = out.replace(/\s+/g, " ");
  }
  return Array.from(out.trim()).slice(0, max).join("");
}

function randomToken(bytes = 9) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(data, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Gives hand-written links without an &id= a stable inbox id.
function hashId(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return `link-${(h >>> 0).toString(16)}`;
}

function shareUrl(inbox) {
  const url = new URL(nativeApp() ? PUBLIC_URL : window.location.origin + window.location.pathname);
  url.search = new URLSearchParams({ name: inbox.name, prompt: inbox.prompt, id: inbox.id }).toString();
  return url.toString();
}

function ago(time, now = Date.now()) {
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

function timeLeft(expiresAt, now = Date.now()) {
  const minutes = Math.max(1, Math.ceil((expiresAt - now) / 60000));
  return minutes < 60 ? `${minutes}m left` : `${Math.ceil(minutes / 60)}h left`;
}

async function copyText(text) {
  if (nativeApp()) return nativeApp().copy(text);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older in-app browsers and plain http need the legacy route.
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

function blobToBase64(blob) {
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(",")[1]);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}

/* ---------------------------------------------------------- storageService */
/*
 * The only code that reads or writes data. Each method uses Supabase when
 * SUPABASE (top of file) is filled in, and this browser's localStorage when not.
 *
 * SUPABASE SETUP (free plan): run this once in the project's SQL Editor.

create table public.inboxes (
  id text primary key,
  key_hash text not null,
  created_at timestamptz not null default now()
);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  inbox_id text not null references public.inboxes(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 240),
  emoji text not null default '' check (char_length(emoji) <= 8),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours',
  check (body <> '' or emoji <> '')
);
create index on public.messages (inbox_id, created_at desc);
create index on public.inboxes (created_at);

-- Row level security with no policies: the public key cannot touch the tables directly.
alter table public.inboxes enable row level security;
alter table public.messages enable row level security;

create function public.create_inbox(p_id text, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_id !~ '^[a-f0-9]{18}$' or char_length(p_key) not between 32 and 64 then
    raise exception 'bad_request';
  end if;
  -- Spam limit across the whole app: 300 new links an hour.
  if (select count(*) from public.inboxes
      where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited';
  end if;
  insert into public.inboxes (id, key_hash)
  values (p_id, encode(sha256(convert_to(p_key, 'UTF8')), 'hex'));
end $$;

create function public.send_message(p_inbox text, p_body text, p_emoji text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Locking the inbox makes simultaneous sends respect the limits.
  perform 1 from public.inboxes where id = p_inbox for update;
  if not found then
    raise exception 'inbox_not_found';
  end if;
  -- Spam limits per inbox: 30 replies in 10 minutes, 200 unexpired replies.
  if (select count(*) from public.messages
      where inbox_id = p_inbox and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'rate_limited';
  end if;
  if (select count(*) from public.messages
      where inbox_id = p_inbox and expires_at > now()) >= 200 then
    raise exception 'inbox_full';
  end if;
  insert into public.messages (inbox_id, body, emoji) values (p_inbox, p_body, p_emoji);
end $$;

-- Only the creator holds the key, so knowing a share link does not let anyone read replies.
create function public.read_inbox(p_id text, p_key text)
returns table (id uuid, body text, emoji text, created_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.body, m.emoji, m.created_at, m.expires_at
  from public.messages m join public.inboxes i on i.id = m.inbox_id
  where i.id = p_id
    and i.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
    and m.expires_at > now()
  order by m.created_at desc limit 200;
$$;

create function public.delete_message(p_id text, p_key text, p_message uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.messages m using public.inboxes i
  where m.id = p_message and m.inbox_id = i.id and i.id = p_id
    and i.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
$$;

grant execute on function public.create_inbox(text, text),
  public.send_message(text, text, text), public.read_inbox(text, text),
  public.delete_message(text, text, uuid) to anon, authenticated;

-- 48-hour TTL: reads already hide expired rows; this removes them every hour.
create extension if not exists pg_cron;
select cron.schedule('purge-expired-messages', '0 * * * *',
  'delete from public.messages where expires_at <= now()');

 * Before a wide launch, also add content moderation and per-sender limits.
 * Free projects pause after about a week of low activity.
 *
 * FIREBASE (Firestore) instead: replace the Supabase branches below with
 *   send: addDoc(collection(db, "inboxes", inboxId, "messages"),
 *           { text, emoji, createdAt: serverTimestamp(),
 *             expiresAt: Timestamp.fromMillis(Date.now() + TTL_MS) })
 *   read: query(sameCollection, where("expiresAt", ">", Timestamp.now()), orderBy("expiresAt", "desc"))
 *   TTL:  add a TTL policy on `expiresAt`. TTL deletes need billing enabled (not free),
 *         and expired documents can linger, so keep the `where` filter.
 *   Security rules cannot check a creator key, so private reads need Firebase Auth
 *   or a Cloud Function. For a no-login app, Supabase is the simpler fit.
 */
const DB_KEY = "vibecheck:v1";

const SERVER_ERRORS = {
  inbox_not_found: "This link isn't active. Ask for a new one.",
  rate_limited: "It's very busy right now. Wait a few minutes and try again.",
  inbox_full: "This inbox is full. Try again later.",
};

// Calls one of the database functions above through Supabase's REST API.
async function rpc(name, args) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response, body;
  try {
    response = await fetch(`${SUPABASE.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: SUPABASE.key, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    body = await response.text();
  } catch {
    throw new Error("Couldn't connect. Check your internet and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (response.ok) return body ? JSON.parse(body) : null;
  let code = "";
  try {
    code = JSON.parse(body).message;
  } catch {
    // not a JSON error body
  }
  throw new Error(SERVER_ERRORS[code] ?? "The server couldn't do that. Try again.");
}

const local = {
  read() {
    let db;
    try {
      db = JSON.parse(window.localStorage.getItem(DB_KEY));
    } catch {
      db = null; // blocked or damaged storage reads as empty
    }
    return {
      inboxes: Array.isArray(db?.inboxes) ? db.inboxes : [],
      messages: db?.messages && typeof db.messages === "object" ? db.messages : {},
    };
  },
  write(db) {
    const now = Date.now();
    for (const [id, list] of Object.entries(db.messages)) {
      const live = list.filter((m) => m.expiresAt > now).slice(0, 200);
      if (live.length) db.messages[id] = live;
      else delete db.messages[id];
    }
    try {
      window.localStorage.setItem(DB_KEY, JSON.stringify(db));
    } catch {
      throw new Error("This browser is blocking storage. Leave private mode or free some space, then try again.");
    }
  },
};

const storageService = {
  isDemo: !(SUPABASE.url && SUPABASE.key),

  // The creator's ids and secret keys stay on their device, with or without a backend.
  async listInboxes() {
    return local.read().inboxes;
  },

  async createInbox({ name, prompt }) {
    const inbox = { id: randomToken(), key: randomToken(24), name, prompt, createdAt: Date.now() };
    if (!this.isDemo) await rpc("create_inbox", { p_id: inbox.id, p_key: inbox.key });
    const db = local.read();
    db.inboxes.unshift(inbox);
    local.write(db);
    return inbox;
  },

  async sendMessage(inboxId, { text, emoji }) {
    if (!this.isDemo) {
      await rpc("send_message", { p_inbox: inboxId, p_body: text, p_emoji: emoji });
      return;
    }
    const db = local.read();
    const now = Date.now();
    const message = { id: randomToken(), text, emoji, createdAt: now, expiresAt: now + TTL_MS };
    db.messages[inboxId] = [message, ...(db.messages[inboxId] ?? [])];
    local.write(db);
  },

  async getMessages(inbox) {
    if (!this.isDemo) {
      const rows = await rpc("read_inbox", { p_id: inbox.id, p_key: inbox.key });
      return rows.map((r) => ({
        id: r.id, text: r.body, emoji: r.emoji,
        createdAt: Date.parse(r.created_at), expiresAt: Date.parse(r.expires_at),
      }));
    }
    const now = Date.now();
    return (local.read().messages[inbox.id] ?? []).filter((m) => m.expiresAt > now);
  },

  async deleteMessage(inbox, messageId) {
    if (!this.isDemo) {
      await rpc("delete_message", { p_id: inbox.id, p_key: inbox.key, p_message: messageId });
      return;
    }
    const db = local.read();
    db.messages[inbox.id] = (db.messages[inbox.id] ?? []).filter((m) => m.id !== messageId);
    local.write(db);
  },

  // Calls onChange when new data may be available. Returns an unsubscribe function.
  subscribe(onChange) {
    const onStorage = (e) => e.key === DB_KEY && onChange();
    const onVisible = () => !document.hidden && onChange();
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, 20000);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  },
};

/* ------------------------------------------------------- story card canvas */

const graphemes = (text) =>
  typeof Intl !== "undefined" && Intl.Segmenter
    ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment)
    : Array.from(text);

function wrap(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      // A word wider than the card is broken between characters.
      for (const ch of graphemes(word)) {
        if (line && ctx.measureText(line + ch).width > width) {
          lines.push(line);
          line = ch;
        } else line += ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

// Largest font size at which the text fits the box.
function fit(ctx, text, { width, height, from, to, weight, family, spacing }) {
  for (let size = from; ; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines = wrap(ctx, text, width);
    const lineHeight = size * spacing;
    if (lines.length * lineHeight <= height || size <= to) {
      const max = Math.max(1, Math.floor(height / lineHeight));
      if (lines.length > max) lines.splice(max - 1, lines.length, `${graphemes(lines[max - 1]).slice(0, -1).join("")}…`);
      return { size, lines, lineHeight, font: ctx.font };
    }
  }
}

function box(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function renderStory({ name, prompt, text, emoji }) {
  // Wait briefly for the web fonts; system fonts are used if they cannot load.
  if (document.fonts) {
    await Promise.race([
      Promise.all([
        document.fonts.load(`800 60px ${DISPLAY}`, prompt),
        document.fonts.load(`700 60px ${BODY}`, text || name),
      ]).catch(() => {}),
      new Promise((done) => setTimeout(done, 2000)),
    ]);
  }
  const W = 1080, H = 1920, colors = colorsFor(prompt);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#08051a";
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, color] of [[80, 240, 900, colors[0]], [1040, 1620, 1000, colors[1]]]) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `${color}99`);
    glow.addColorStop(1, `${color}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  const X = 90, CARD = 900, PAD = 66, INNER = CARD - PAD * 2;
  const question = fit(ctx, prompt, { width: INNER, height: 330, from: 66, to: 40, weight: 800, family: DISPLAY, spacing: 1.28 });
  const answer = text
    ? fit(ctx, text, { width: INNER, height: 590, from: 76, to: 26, weight: 700, family: BODY, spacing: 1.34 })
    : null;
  const qHeight = 150 + question.lines.length * question.lineHeight + 40;
  const emojiSize = answer ? 120 : 300;
  const aHeight = PAD * 2 + (emoji ? emojiSize * 1.2 : 0) + (answer ? answer.lines.length * answer.lineHeight : 0);
  const top = Math.max(150, (H - 200 - (qHeight + 44 + aHeight)) / 2);

  const fill = ctx.createLinearGradient(X, top, X + CARD, top + qHeight);
  fill.addColorStop(0, colors[0]);
  fill.addColorStop(1, colors[1]);
  box(ctx, X, top, CARD, qHeight, 60);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(10,6,24,0.78)";
  ctx.font = `700 36px ${BODY}`;
  ctx.fillText(`${name} asked`, W / 2, top + 82, INNER);
  ctx.fillStyle = "#0a0618";
  ctx.font = question.font;
  question.lines.forEach((l, i) => ctx.fillText(l, W / 2, top + 150 + (i + 0.5) * question.lineHeight));

  const aTop = top + qHeight + 44;
  ctx.save();
  ctx.shadowColor = `${colors[0]}88`;
  ctx.shadowBlur = 90;
  box(ctx, X, aTop, CARD, aHeight, 60);
  ctx.fillStyle = "rgba(22,17,46,0.88)";
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 3;
  ctx.stroke();
  let y = aTop + PAD;
  ctx.fillStyle = "#ffffff";
  if (emoji) {
    ctx.font = `${emojiSize}px ${BODY}`;
    ctx.fillText(emoji, W / 2, y + emojiSize * 0.6);
    y += emojiSize * 1.2;
  }
  if (answer) {
    ctx.font = answer.font;
    answer.lines.forEach((l, i) => ctx.fillText(l, W / 2, y + (i + 0.5) * answer.lineHeight));
  }

  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = `600 34px ${BODY}`;
  ctx.fillText("Anonymous reply", W / 2, H - 170);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 46px ${DISPLAY}`;
  ctx.fillText(APP_NAME, W / 2, H - 102);
  return canvas;
}

/* ---------------------------------------------------------------- UI parts */

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const glass = "border border-white/15 bg-white/[0.06] backdrop-blur-xl";

function Button({ variant = "glass", colors = THEMES[0].colors, className = "", style, ...props }) {
  const primary = variant === "primary";
  return (
    <button
      type="button"
      {...props}
      style={primary ? { backgroundImage: gradient(colors), boxShadow: `0 10px 40px -10px ${colors[0]}`, ...style } : style}
      className={`min-h-[52px] w-full rounded-2xl px-5 py-3 text-base font-extrabold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 ${primary ? "text-[#0a0618]" : `${glass} text-white hover:bg-white/10`} ${focus} ${className}`}
    />
  );
}

function CopyButton({ text, ...props }) {
  const [state, setState] = useState("idle");
  useEffect(() => {
    if (state === "idle") return undefined;
    const timer = setTimeout(() => setState("idle"), 2200);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <Button {...props} onClick={async () => setState((await copyText(text)) ? "copied" : "failed")}>
      <span aria-live="polite">
        {state === "copied" ? "Link copied" : state === "failed" ? "Press and hold the link to copy" : "Copy link"}
      </span>
    </Button>
  );
}

function PromptCard({ name, prompt }) {
  const colors = colorsFor(prompt);
  return (
    <div className="rounded-[28px] p-6 text-center text-[#0a0618]" style={{ backgroundImage: gradient(colors), boxShadow: `0 24px 70px -24px ${colors[0]}` }}>
      <p className="break-words text-sm font-bold opacity-80">{name} asks</p>
      <h1 className="mt-2 break-words text-[22px] font-extrabold leading-snug" style={{ fontFamily: DISPLAY }}>{prompt}</h1>
    </div>
  );
}

const Heading = ({ children }) => (
  <h1 className="text-[30px] font-extrabold leading-[1.15] tracking-tight" style={{ fontFamily: DISPLAY }}>{children}</h1>
);

const ErrorNote = ({ children }) =>
  children ? <p role="alert" className="rounded-2xl border border-rose-400/50 bg-rose-500/15 p-4 text-sm text-rose-100">{children}</p> : null;

const DemoNote = ({ children }) =>
  storageService.isDemo ? <p className="rounded-2xl border border-amber-300/30 bg-amber-300/10 p-4 text-sm leading-relaxed text-amber-100">{children}</p> : null;

const field = `w-full rounded-2xl ${glass} px-4 text-base text-white placeholder:text-white/40 focus:border-white/60 ${focus}`;

/* --------------------------------------------------------------- Primegram */

const PRIMEGRAM = "https://primegramx.co.ke/";
// In the website and the app alike, the logo sits next to the app's own pages (public/primegram.webp).
const PRIMEGRAM_LOGO = `${import.meta.env?.BASE_URL ?? "/"}primegram.webp`;

/** A new Primegram X post with the words already written. */
const primegramPost = (text) => `${PRIMEGRAM}create?text=${encodeURIComponent(Array.from(text).slice(0, 1000).join(""))}`;
const linkCaption = (inbox) => `${inbox.prompt}\nReply anonymously: ${shareUrl(inbox)}`;

function PrimegramCard() {
  return (
    <a href={PRIMEGRAM} target="_blank" rel="noopener" className={`mt-8 flex items-center gap-3 rounded-2xl p-3 transition hover:bg-white/10 ${glass} ${focus}`}>
      <img src={PRIMEGRAM_LOGO} alt="" width="44" height="44" className="h-11 w-11 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold">Get Primegram X</span>
        <span className="block text-xs text-white/60">Posts, Reels, messages and music in one app</span>
      </span>
      <span className="shrink-0 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#0a0618]">Get</span>
    </a>
  );
}

/* ------------------------------------------------------------------- views */

function CreateView({ onCreated }) {
  const [name, setName] = useState("");
  const [choice, setChoice] = useState(THEMES[0].id);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const prompt = choice === "custom" ? clean(custom, LIMIT.prompt) : THEMES.find((t) => t.id === choice).prompt;
  const colors = colorsFor(prompt);
  const ready = clean(name, LIMIT.name) && prompt;

  async function submit(event) {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      onCreated(await storageService.createInbox({ name: clean(name, LIMIT.name), prompt }));
    } catch (e) {
      setError(e.message || "Couldn't create your link. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div>
        <Heading>What do they really think?</Heading>
        <p className="mt-3 text-base leading-relaxed text-white/70">Pick a prompt, share your link and read anonymous replies. No sign-up.</p>
      </div>
      <div>
        <label htmlFor="name" className="mb-2 block text-sm font-bold">Your display name</label>
        <input id="name" className={`${field} h-14`} value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMIT.name} autoComplete="nickname" placeholder="e.g. Amani" enterKeyHint="done" />
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-bold">Your prompt</legend>
        <div className="space-y-2">
          {[...THEMES, { id: "custom", icon: "✍️", prompt: "Write your own", colors: CUSTOM_COLORS }].map((t) => {
            const on = choice === t.id;
            return (
              <label key={t.id} className={`flex min-h-[56px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 backdrop-blur-xl transition focus-within:ring-2 focus-within:ring-white ${on ? "bg-white/15" : "border-white/15 bg-white/[0.04]"}`} style={on ? { borderColor: t.colors[0], boxShadow: `0 0 28px -8px ${t.colors[0]}` } : undefined}>
                <input type="radio" name="theme" className="sr-only" checked={on} onChange={() => setChoice(t.id)} />
                <span aria-hidden="true" className="text-2xl">{t.icon}</span>
                <span className="flex-1 text-[15px] font-bold leading-snug">{t.prompt}</span>
                <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full border-2" style={on ? { background: t.colors[0], borderColor: t.colors[0] } : { borderColor: "rgba(255,255,255,.35)" }} />
              </label>
            );
          })}
        </div>
        {choice === "custom" && (
          <input aria-label="Your own prompt" className={`${field} mt-3 h-14`} value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={LIMIT.prompt} placeholder="Ask your question" autoFocus />
        )}
      </fieldset>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" variant="primary" colors={colors} disabled={!ready || busy}>{busy ? "Creating…" : "Get my link"}</Button>
      <DemoNote>Demo mode: replies are saved only in this browser.</DemoNote>
    </form>
  );
}

function ShareView({ inbox, go }) {
  const url = shareUrl(inbox);
  const colors = colorsFor(inbox.prompt);
  const canShare = !!nativeApp() || typeof navigator.share === "function";
  const share = () =>
    nativeApp()
      ? nativeApp().shareText(`${inbox.prompt}\n${url}`)
      : navigator.share({ title: APP_NAME, text: inbox.prompt, url }).catch(() => {});
  return (
    <div className="space-y-4">
      <Heading>Your link is ready</Heading>
      <PromptCard name={inbox.name} prompt={inbox.prompt} />
      <p className={`select-all break-all rounded-2xl p-4 text-sm leading-relaxed text-white/85 ${glass}`} data-testid="share-url">{url}</p>
      <CopyButton text={url} variant="primary" colors={colors} />
      {canShare && <Button onClick={share}>Share link</Button>}
      <a href={primegramPost(linkCaption(inbox))} target="_blank" rel="noopener" className={`flex min-h-[52px] w-full items-center justify-center rounded-2xl px-5 py-3 text-base font-extrabold text-white transition hover:bg-white/10 active:scale-[0.98] ${glass} ${focus}`}>Post on Primegram</a>
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={() => go({ name: inbox.name, prompt: inbox.prompt, id: inbox.id })}>Preview</Button>
        <Button onClick={() => go({ view: "inbox", box: inbox.id })}>My inbox</Button>
      </div>
      <DemoNote>Demo mode: friends on other phones can open this link, but their replies stay on their phones. Connect a database to receive them.</DemoNote>
    </div>
  );
}

function SendView({ route, owned, go }) {
  const [text, setText] = useState("");
  const [emoji, setEmoji] = useState("");
  const [status, setStatus] = useState("writing"); // writing, sending, sent
  const [error, setError] = useState("");
  const colors = colorsFor(route.prompt);
  const ready = clean(text, LIMIT.text, true) || emoji;

  async function submit(event) {
    event.preventDefault();
    if (!ready || status === "sending") return;
    setStatus("sending");
    setError("");
    try {
      await storageService.sendMessage(route.id, { text: clean(text, LIMIT.text, true), emoji });
      setStatus("sent");
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e.message || "Couldn't send. Check your connection and try again.");
      setStatus("writing");
    }
  }

  if (status === "sent") {
    return (
      <div className="vc-pop space-y-4 pt-6 text-center" role="status">
        <p aria-hidden="true" className="text-7xl">{emoji || "💌"}</p>
        <Heading>{storageService.isDemo && !owned ? "Saved on this device" : "Sent anonymously"}</Heading>
        {storageService.isDemo && !owned ? (
          <DemoNote>Demo mode: {route.name} won't receive this until a database is connected.</DemoNote>
        ) : (
          <p className="text-white/70">No name or account is attached to it.</p>
        )}
        <div className="space-y-3 pt-4">
          <Button variant="primary" colors={colors} onClick={() => go({})}>Create your own link in 5 seconds</Button>
          <Button onClick={() => { setText(""); setEmoji(""); setStatus("writing"); }}>Send another</Button>
          {owned && <Button onClick={() => go({ view: "inbox", box: route.id })}>Open my inbox</Button>}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PromptCard name={route.name} prompt={route.prompt} />
      <div role="group" aria-label="Quick reaction" className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-6">
        {REACTIONS.map(([icon, label]) => (
          <button key={icon} type="button" aria-label={label} aria-pressed={emoji === icon} onClick={() => setEmoji(emoji === icon ? "" : icon)}
            className={`flex h-[52px] items-center justify-center rounded-2xl text-2xl transition active:scale-90 ${glass} ${focus} ${emoji === icon ? "scale-105 !bg-white/25" : ""}`}
            style={emoji === icon ? { borderColor: colors[0], boxShadow: `0 0 24px -4px ${colors[0]}` } : undefined}>
            {icon}
          </button>
        ))}
      </div>
      <div className="relative">
        <textarea aria-label="Your anonymous message" className={`${field} block h-40 resize-none py-4 pb-9 leading-relaxed`} value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMIT.text} placeholder="Type your anonymous message…" />
        <span className={`pointer-events-none absolute bottom-3 right-4 text-xs tabular-nums ${text.length >= LIMIT.text - 20 ? "text-amber-300" : "text-white/50"}`}>{text.length}/{LIMIT.text}</span>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" variant="primary" colors={colors} disabled={!ready || status === "sending"}>{status === "sending" ? "Sending…" : "Send Anonymously"}</Button>
      <p className="text-center text-sm text-white/60">Be kind. Replies disappear after 48 hours.</p>
      {owned ? (
        <Button onClick={() => go({ view: "inbox", box: route.id })}>This is your link. Open inbox</Button>
      ) : (
        <button type="button" onClick={() => go({})} className={`min-h-[44px] w-full rounded-xl text-sm font-bold text-white/80 underline underline-offset-4 ${focus}`}>Make my own link</button>
      )}
    </form>
  );
}

function StoryModal({ inbox, message, onClose, onDelete }) {
  const [image, setImage] = useState(null); // { blob, url }
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState("");
  const [posting, setPosting] = useState(false);
  const dialog = useRef(null);

  useEffect(() => {
    let alive = true, url = "";
    renderStory({ name: inbox.name, prompt: inbox.prompt, text: message.text, emoji: message.emoji })
      .then((canvas) => new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error())), "image/png")))
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      })
      .catch(() => alive && setError("Couldn't draw the image on this device."));
    return () => {
      alive = false;
      if (url) setTimeout(() => URL.revokeObjectURL(url), 30000); // let a download finish first
    };
  }, [inbox.name, inbox.prompt, message.id, message.text, message.emoji]);

  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  function onKeyDown(event) {
    if (event.key === "Escape") onClose();
    if (event.key !== "Tab") return;
    const items = dialog.current.querySelectorAll("button:not([disabled])");
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  // Saves the card, then offers a new Primegram X post with the caption written, ready for the card to be picked.
  async function postOnPrimegram() {
    copyText(linkCaption(inbox)); // a spare copy
    const saved = await download();
    setPosting(saved);
    if (saved) setNotice("Card saved. Your caption is already written in Primegram X: just pick the card.");
  }

  async function download() {
    setPosting(false);
    if (nativeApp()) {
      const result = nativeApp().saveImage(await blobToBase64(image.blob));
      setNotice(
        result === "saved" ? "Saved to your gallery, in Pictures/Vibe Check."
          : result === "permission" ? "Allow storage access, then tap Download again."
          : "Couldn't save the image. Check your free space and try again.",
      );
      return result === "saved";
    }
    const link = document.createElement("a");
    link.href = image.url;
    link.download = "vibe-check-story.png";
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  }

  const file = image && typeof File === "function" ? new File([image.blob], "vibe-check-story.png", { type: "image/png" }) : null;
  const canShare = nativeApp() ? !!image : !!file && !!navigator.canShare?.({ files: [file] });
  async function shareImage() {
    if (!nativeApp()) return navigator.share({ files: [file] }).catch(() => {});
    if (!nativeApp().shareImage(await blobToBase64(image.blob))) setNotice("Couldn't open sharing. Try Download instead.");
  }

  return (
    <div ref={dialog} role="dialog" aria-modal="true" aria-label="Story reply card" tabIndex={-1} onKeyDown={onKeyDown}
      className="vc-pop fixed inset-0 z-50 !m-0 flex flex-col bg-[#05030f]/95 outline-none backdrop-blur-2xl"
      style={{ paddingTop: "max(12px, env(safe-area-inset-top))", paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
      <div className="mx-auto flex w-full max-w-md items-center justify-between px-4">
        <h2 className="text-base font-extrabold" style={{ fontFamily: DISPLAY }}>Story reply card</h2>
        <button type="button" onClick={onClose} aria-label="Close" className={`h-11 w-11 rounded-full text-xl ${glass} ${focus}`}>✕</button>
      </div>
      <div className="relative mx-4 my-3 min-h-0 flex-1">
        {image ? (
          <img src={image.url} alt={`${inbox.name} asked: ${inbox.prompt}. Anonymous reply: ${message.emoji} ${message.text}`} className="absolute inset-0 m-auto aspect-[9/16] h-full max-w-full rounded-3xl object-contain" style={{ WebkitTouchCallout: "default" }} />
        ) : (
          <p className="absolute inset-0 grid place-items-center text-center text-white/60">{error || "Drawing your card…"}</p>
        )}
      </div>
      <div className="mx-auto w-full max-w-md space-y-2 px-4">
        <Button variant="primary" colors={colorsFor(inbox.prompt)} disabled={!image} onClick={download}>Download Story Image</Button>
        <div className={`grid gap-2 ${canShare ? "grid-cols-2" : "grid-cols-1"}`}>
          {canShare && <Button onClick={shareImage}>Share image</Button>}
          <Button className={confirming ? "!border-rose-400 !text-rose-200" : ""} onClick={() => (confirming ? onDelete() : setConfirming(true))}>{confirming ? "Tap to confirm" : "Delete reply"}</Button>
        </div>
        <Button disabled={!image} onClick={postOnPrimegram}>Post on Primegram</Button>
        <p role="status" className={`text-center text-xs ${notice ? "text-white" : "text-white/50"}`}>
          {notice || (nativeApp() ? "The image is saved at 1080 by 1920." : "If nothing downloads, press and hold the image to save it.")}
          {posting && (
            <a href={primegramPost(linkCaption(inbox))} target="_blank" rel="noopener" className={`ml-1 inline-block py-1 font-extrabold underline ${focus}`}>Open Primegram X</a>
          )}
        </p>
      </div>
    </div>
  );
}

function InboxView({ inboxes, selected, go }) {
  const inbox = inboxes.find((i) => i.id === selected) ?? inboxes[0];
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    if (!inbox) return;
    try {
      const list = await storageService.getMessages(inbox);
      setMessages({ inboxId: inbox.id, list });
      setError("");
    } catch (e) {
      setError(e.message || "Couldn't load your replies. Try again.");
    }
  }, [inbox]);

  useEffect(() => {
    load();
    return storageService.subscribe(load);
  }, [load]);

  // The phone's back button closes the story card instead of leaving the inbox.
  useEffect(() => {
    const sync = () => setOpenId(window.history.state?.story ?? null);
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const open = (id) => {
    window.history.pushState({ story: id }, "");
    setOpenId(id);
  };
  const close = () => {
    setOpenId(null);
    window.history.back();
  };

  if (!inbox) {
    return (
      <div className="space-y-4">
        <Heading>No inbox yet</Heading>
        <p className="text-white/70">Create a link and your replies will appear here.</p>
        <Button variant="primary" onClick={() => go({})}>Create my link</Button>
      </div>
    );
  }

  const list = messages?.inboxId === inbox.id ? messages.list : null;
  const current = list?.find((m) => m.id === openId);
  const colors = colorsFor(inbox.prompt);
  const url = shareUrl(inbox);

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <Heading>Your inbox</Heading>
        <button type="button" onClick={load} className={`min-h-[44px] shrink-0 rounded-full px-4 text-sm font-bold ${glass} ${focus}`}>Refresh</button>
      </div>
      {inboxes.length > 1 && (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1" role="group" aria-label="Your links">
          {inboxes.map((i) => (
            <button key={i.id} type="button" aria-pressed={i.id === inbox.id} onClick={() => go({ view: "inbox", box: i.id })}
              className={`min-h-[44px] max-w-[220px] shrink-0 truncate rounded-full px-4 text-sm font-bold ${focus} ${i.id === inbox.id ? "bg-white text-[#0a0618]" : glass}`}>
              {i.prompt}
            </button>
          ))}
        </div>
      )}
      <div className={`rounded-3xl p-5 ${glass}`}>
        <p className="break-words text-sm text-white/60">{inbox.name} asks</p>
        <p className="mt-1 break-words text-lg font-extrabold leading-snug" style={{ fontFamily: DISPLAY, color: colors[0] }}>{inbox.prompt}</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <CopyButton text={url} className="!px-3 !text-sm" />
          <Button className="!px-3 !text-sm" onClick={() => go({ view: "share", box: inbox.id })}>Show link</Button>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {list === null ? (
        !error && <p className="py-8 text-center text-white/60">Loading replies…</p>
      ) : list.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/25 p-6 text-center">
          <p aria-hidden="true" className="text-4xl">📭</p>
          <p className="mt-2 font-extrabold">No replies yet</p>
          <p className="mb-4 mt-1 text-sm text-white/60">Share your link, or send yourself a test.</p>
          <Button variant="primary" colors={colors} onClick={() => go({ name: inbox.name, prompt: inbox.prompt, id: inbox.id })}>Send a test reply</Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {list.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => open(m.id)} className={`flex w-full items-start gap-4 rounded-3xl p-4 text-left transition active:scale-[0.98] ${glass} ${focus}`}>
                <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl text-[#0a0618]" style={{ backgroundImage: gradient(colors) }}>{m.emoji || "💬"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block max-h-[4.8em] overflow-hidden whitespace-pre-wrap break-words text-base font-bold leading-[1.6]">{m.text || `Reacted ${m.emoji}`}</span>
                  <span className="mt-2 flex justify-between gap-2 text-xs text-white/55"><span>{ago(m.createdAt)}</span><span>{timeLeft(m.expiresAt)}</span></span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button onClick={() => go({})}>Create another link</Button>
      {current && (
        <StoryModal inbox={inbox} message={current} onClose={close}
          onDelete={async () => {
            close(); // close first so a second tap can't delete or navigate twice
            try {
              await storageService.deleteMessage(inbox, current.id);
              await load();
            } catch (e) {
              setError(e.message || "Couldn't delete that reply.");
            }
          }} />
      )}
    </div>
  );
}

/* --------------------------------------------------------------------- app */

function readRoute() {
  const q = new URLSearchParams(window.location.search);
  const view = q.get("view");
  if (view === "inbox" || view === "share") return { view, box: q.get("box") ?? "" };
  const name = clean(q.get("name"), LIMIT.name);
  if (!name) return { view: "create" };
  const prompt = clean(q.get("prompt"), LIMIT.prompt) || THEMES[0].prompt;
  const id = (q.get("id") ?? "").replace(/[^a-z0-9-]/gi, "").slice(0, 40) || hashId(`${name}|${prompt}`);
  return { view: "send", name, prompt, id };
}

export default function VibeCheckApp() {
  const [route, setRoute] = useState(readRoute);
  const [inboxes, setInboxes] = useState(null);

  const refreshInboxes = useCallback(() => storageService.listInboxes().then(setInboxes).catch(() => setInboxes([])), []);
  useEffect(() => { refreshInboxes(); }, [refreshInboxes]);
  useEffect(() => {
    const onPop = () => setRoute(readRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((params) => {
    const query = new URLSearchParams(params).toString();
    window.history.pushState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    setRoute(readRoute());
    window.scrollTo(0, 0);
  }, []);

  const mine = inboxes?.find((i) => i.id === route.box) ?? inboxes?.[0];
  const glow = route.view === "send" ? colorsFor(route.prompt) : mine && route.view !== "create" ? colorsFor(mine.prompt) : THEMES[0].colors;

  let screen = null;
  if (route.view === "create") screen = <CreateView onCreated={async (inbox) => { await refreshInboxes(); go({ view: "share", box: inbox.id }); }} />;
  else if (route.view === "send") screen = <SendView key={`${route.id}|${route.prompt}`} route={route} owned={!!inboxes?.some((i) => i.id === route.id)} go={go} />;
  else if (inboxes === null) screen = <p className="text-center text-white/60">Loading…</p>;
  else if (route.view === "share" && mine) screen = <ShareView inbox={mine} go={go} />;
  else screen = <InboxView inboxes={inboxes} selected={route.box} go={go} />;

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#07050f] text-white antialiased" style={{ fontFamily: BODY, colorScheme: "dark" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@500;700;800&family=Unbounded:wght@800&display=swap');
        body { margin: 0; background: #07050f; }
        @keyframes vc-pop { from { opacity: 0; transform: translateY(12px) scale(.98); } }
        .vc-pop { animation: vc-pop .28s ease-out; }
        @media (prefers-reduced-motion: reduce) { .vc-pop { animation: none; } * { transition: none !important; } }
      `}</style>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0" style={{ background: `radial-gradient(60% 42% at 0% 0%, ${glow[0]}40, transparent 70%), radial-gradient(70% 50% at 100% 100%, ${glow[1]}38, transparent 70%)` }} />
      <div className="relative mx-auto w-full max-w-md px-5 pb-10" style={{ paddingTop: "max(16px, env(safe-area-inset-top))" }}>
        <header className="mb-6 flex items-center justify-between">
          <button type="button" onClick={() => go({})} className={`flex min-h-[44px] items-center gap-2 rounded-lg ${focus}`}>
            <span aria-hidden="true" className="h-5 w-5 rounded-full" style={{ backgroundImage: gradient(glow), boxShadow: `0 0 18px ${glow[0]}` }} />
            <span className="text-base font-extrabold" style={{ fontFamily: DISPLAY }}>{APP_NAME}</span>
          </button>
          {!!inboxes?.length && route.view !== "inbox" && (
            <button type="button" onClick={() => go({ view: "inbox", box: inboxes.some((i) => i.id === route.id) ? route.id : inboxes[0].id })} className={`min-h-[44px] rounded-full px-5 text-sm font-bold ${glass} ${focus}`}>Inbox</button>
          )}
        </header>
        <main>{screen}</main>
        <PrimegramCard />
      </div>
    </div>
  );
}
