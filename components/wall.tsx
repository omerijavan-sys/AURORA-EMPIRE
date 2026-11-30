"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, problem } from "@/lib/client/api";
import { deviceId, load, save } from "@/lib/client/storage";
import { dropTime, DROPS, isUnlocked } from "@/lib/drops";
import { moderate } from "@/lib/moderation";
import { timeAgo } from "@/lib/stats";
import { TOWNS } from "@/lib/towns";
import type { Mood, WallPage, WallPost, WallSort } from "@/lib/types";
import { Heart } from "./art";
import { useNow, useToast } from "./hooks";
import { REPORT_CHOICES } from "./note-card";

const MOODS: ReadonlyArray<readonly [Mood, string]> = [
  ["sweet", "Sweet"],
  ["funny", "Funny"],
  ["dramatic", "Dramatic"],
  ["bold", "Bold"],
];

function Post({ post, now, say, onGone }: { post: WallPost; now: number; say: (m: string) => void; onGone: () => void }) {
  const [counts, setCounts] = useState({ like: post.likes, about: post.aboutMe });
  const [mine, setMine] = useState<Record<string, boolean>>({});
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    const saved = load<string[]>("reactions", []);
    setMine({ like: saved.includes(`like:${post.id}`), about: saved.includes(`about:${post.id}`) });
  }, [post.id]);

  async function react(kind: "like" | "about") {
    if (mine[kind]) return;
    setMine((m) => ({ ...m, [kind]: true }));
    setCounts((c) => ({ ...c, [kind]: c[kind] + 1 }));
    try {
      const { count } = await api<{ count: number }>("wall/react", { body: { postId: post.id, kind, deviceId: deviceId() } });
      setCounts((c) => ({ ...c, [kind]: count }));
      save("reactions", [...load<string[]>("reactions", []), `${kind}:${post.id}`].slice(-500));
    } catch (error) {
      setMine((m) => ({ ...m, [kind]: false }));
      setCounts((c) => ({ ...c, [kind]: c[kind] - 1 }));
      say(problem(error));
    }
  }

  async function report(reason: string) {
    try {
      await api("wall/report", { body: { postId: post.id, reason, deviceId: deviceId() } });
    } catch (error) {
      // A post someone else already had taken down is simply gone.
      if (!(error instanceof ApiError && error.status === 404)) return say(problem(error));
    }
    save("hidden", [...load<string[]>("hidden", []), post.id].slice(-500));
    say("Reported. It's hidden while we check it.");
    onGone();
  }

  const reaction = (on: boolean) =>
    `flex min-h-[44px] items-center gap-2 rounded-full border-2 px-4 text-sm font-extrabold ${on ? "border-ink bg-ink text-white" : "border-ink/20"}`;

  return (
    <article className="note space-y-3">
      <p className="break-words text-xl font-semibold leading-snug">{post.text}</p>
      <p className="text-sm text-ink/70">
        {post.example ? (
          <span className="rounded-full bg-violet px-2.5 py-1 text-xs font-extrabold text-white">Example</span>
        ) : (
          <>
            {post.town ? `From ${post.town}, ` : ""}
            {timeAgo(post.createdAt, now)}
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={reaction(mine.like)} aria-pressed={!!mine.like} onClick={() => react("like")}>
          <Heart className="h-4 w-4" fill="#FF2D55" />
          <span>Like{counts.like > 0 ? ` ${counts.like}` : ""}</span>
        </button>
        <button type="button" className={reaction(mine.about)} aria-pressed={!!mine.about} onClick={() => react("about")}>
          This is about me{counts.about > 0 ? ` ${counts.about}` : ""}
        </button>
        <button
          type="button"
          className="ml-auto min-h-[44px] px-2 text-sm font-bold underline underline-offset-4"
          aria-expanded={reporting}
          onClick={() => setReporting(!reporting)}
        >
          Report
        </button>
      </div>
      {reporting && (
        <div className="flex flex-wrap gap-2 border-t-2 border-ink/10 pt-3">
          {REPORT_CHOICES.map(([value, label]) => (
            <button key={value} type="button" className="min-h-[44px] rounded-xl border-2 border-ink/25 px-3 text-sm font-bold" onClick={() => report(value)}>
              {label}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function AddPost({ say }: { say: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [mood, setMood] = useState<Mood>("sweet");
  const [town, setTown] = useState("");
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => setAdult(load("adult", false)), []);

  if (!open) {
    return (
      <button type="button" className="btn-pink w-full" onClick={() => setOpen(true)}>
        Add a confession
      </button>
    );
  }
  return (
    <form
      className="panel space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const verdict = moderate(text, 240);
        if (!verdict.ok) return say(verdict.message);
        if (!adult) return say("Tick the box to confirm you're 18 or older.");
        setBusy(true);
        try {
          const { status } = await api<{ status: "pending" | "live" }>("wall", {
            body: { text, mood, town: town || null, adult, deviceId: deviceId() },
          });
          save("adult", true);
          say(status === "live" ? "Posted." : "Sent for review. It appears once it's approved.");
          setText("");
          setOpen(false);
        } catch (error) {
          say(problem(error));
        }
        setBusy(false);
      }}
    >
      <label className="block font-extrabold">
        Your confession
        <textarea className="field mt-2 min-h-[100px]" value={text} maxLength={240} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="text-sm text-mist">Don't name or describe anyone. Posts are checked before they appear.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Mood">
        {MOODS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={mood === value} className={`chip ${mood === value ? "chip-on" : ""}`} onClick={() => setMood(value)}>
            {label}
          </button>
        ))}
      </div>
      <label className="block font-extrabold">
        Town (optional)
        <select className="field mt-2" value={town} onChange={(e) => setTown(e.target.value)}>
          <option value="">Rather not say</option>
          {TOWNS.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="flex min-h-[44px] items-center gap-3">
        <input type="checkbox" className="h-6 w-6 accent-pink" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
        I'm 18 or older
      </label>
      <div className="flex gap-2">
        <button type="submit" className="btn-pink flex-1" disabled={busy}>
          {busy ? "Sending…" : "Send for review"}
        </button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </form>
  );
}

export function Wall() {
  const [sort, setSort] = useState<WallSort>("new");
  const [mood, setMood] = useState<Mood | "">("");
  const [posts, setPosts] = useState<WallPost[]>([]);
  const [next, setNext] = useState<number | null>(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const now = useNow(60_000);
  const { show, toast } = useToast();
  const request = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);

  const fetchPage = useCallback(
    async (offset: number) => {
      const mine = ++request.current;
      setLoading(true);
      try {
        const page = await api<WallPage>(`wall?sort=${sort}&mood=${mood}&offset=${offset}`);
        if (mine !== request.current) return;
        setPosts((old) => (offset === 0 ? page.posts : [...old, ...page.posts.filter((p) => !old.some((o) => o.id === p.id))]));
        setNext(page.next);
        setError("");
      } catch (found) {
        if (mine === request.current) setError(problem(found));
      }
      if (mine === request.current) setLoading(false);
    },
    [sort, mood],
  );

  useEffect(() => {
    setPosts([]);
    setNext(0);
    fetchPage(0);
  }, [fetchPage]);

  useEffect(() => setHidden(load("hidden", [])), []);

  // Keeps loading as the bottom comes into view.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || next === null || next === 0 || loading || error || !("IntersectionObserver" in window)) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          watcher.disconnect();
          fetchPage(next);
        }
      },
      { rootMargin: "600px" },
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [next, loading, error, fetchPage]);

  const sorts: ReadonlyArray<readonly [WallSort, string, "loved" | "about" | null]> = [
    ["new", "New", null],
    ["loved", "Most loved", "loved"],
    ["about", "Most claimed", "about"],
  ];

  return (
    <div className="space-y-4">
      <AddPost say={show} />
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Sort">
        {sorts.map(([value, label, gate]) => {
          const locked = gate !== null && (now === null || !isUnlocked(gate, now));
          return (
            <button
              key={value}
              type="button"
              aria-pressed={sort === value}
              className={`chip shrink-0 ${sort === value ? "chip-on" : ""} ${locked ? "border-dashed" : ""}`}
              onClick={() => {
                if (!locked) return setSort(value);
                const date = new Date(dropTime(DROPS.findIndex((d) => d.id === gate)));
                show(`${label} drops on ${date.toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "short" })} at 8pm.`);
              }}
            >
              {label}
              {locked ? " 🔒" : ""}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Mood">
        {[["", "All"] as const, ...MOODS].map(([value, label]) => (
          <button key={label} type="button" aria-pressed={mood === value} className={`chip shrink-0 ${mood === value ? "chip-on" : ""}`} onClick={() => setMood(value)}>
            {label}
          </button>
        ))}
      </div>

      {now !== null && (
        <ul className="space-y-4">
          {posts
            .filter((p) => !hidden.includes(p.id))
            .map((post) => (
              <li key={post.id}>
                <Post post={post} now={now} say={show} onGone={() => setHidden(load("hidden", []))} />
              </li>
            ))}
        </ul>
      )}

      <div ref={sentinel} className="py-4 text-center">
        {error ? (
          <>
            <p className="mb-2 text-mist">{error}</p>
            <button type="button" className="btn-pink" onClick={() => fetchPage(posts.length ? (next ?? 0) : 0)}>
              Try again
            </button>
          </>
        ) : loading ? (
          <p role="status" className="text-mist">
            Loading confessions…
          </p>
        ) : next !== null && next > 0 ? (
          <button type="button" className="btn-ghost" onClick={() => fetchPage(next)}>
            Show more
          </button>
        ) : (
          <p className="text-mist">That's the whole wall. Add yours.</p>
        )}
      </div>
      {toast}
    </div>
  );
}
