"use client";

import { useEffect, useState } from "react";
import { api, problem } from "@/lib/client/api";
import { timeAgo } from "@/lib/stats";
import { useNow, useToast } from "./hooks";

interface Queue {
  pending: { id: string; text: string; town: string | null; mood: string; createdAt: number }[];
  reports: { id: string; kind: "note" | "wall"; reason: string; text: string; owner: string | null; createdAt: number }[];
}

/** For whoever runs the site: approve wall posts and look at reports. */
export function ReviewDesk() {
  const [key, setKey] = useState("");
  const [typed, setTyped] = useState("");
  const [queue, setQueue] = useState<Queue | null>(null);
  const now = useNow(30_000);
  const { show, toast } = useToast();

  useEffect(() => {
    try {
      setKey(sessionStorage.getItem("ac.admin") ?? "");
    } catch {
      /* no storage: the key is typed each time */
    }
  }, []);

  const refresh = (using: string) =>
    api<Queue>("admin", { admin: using })
      .then((data) => {
        setQueue(data);
        setKey(using);
        try {
          sessionStorage.setItem("ac.admin", using);
        } catch {
          /* ignore */
        }
      })
      .catch((error) => {
        setQueue(null);
        show(problem(error));
      });

  useEffect(() => {
    if (key && !queue) refresh(key);
    // Only when a saved key first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const decide = (body: { type: "wall" | "report"; id: string; action: string }) =>
    api("admin", { admin: key, body })
      .then(() => refresh(key))
      .catch((error) => show(problem(error)));

  if (!queue || now === null) {
    return (
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          refresh(typed);
        }}
      >
        <label className="block font-extrabold">
          Review key
          <input type="password" className="field mt-2" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="current-password" />
        </label>
        <button type="submit" className="btn-pink w-full">
          Open review desk
        </button>
        <p className="text-sm text-mist">The key is the ADMIN_KEY set on the server.</p>
        {toast}
      </form>
    );
  }

  return (
    <div className="space-y-6">
      <button type="button" className="btn-ghost w-full" onClick={() => refresh(key)}>
        Refresh
      </button>
      <section className="space-y-3">
        <h2 className="font-display text-2xl">Waiting for review ({queue.pending.length})</h2>
        {queue.pending.map((p) => (
          <article key={p.id} className="note space-y-2">
            <p className="text-lg font-semibold">{p.text}</p>
            <p className="text-sm text-ink/70">
              {p.mood}
              {p.town ? `, ${p.town}` : ""}, {timeAgo(p.createdAt, now)}
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn-violet flex-1" onClick={() => decide({ type: "wall", id: p.id, action: "approve" })}>
                Approve
              </button>
              <button type="button" className="btn flex-1 border-2 border-ink/25" onClick={() => decide({ type: "wall", id: p.id, action: "hide" })}>
                Reject
              </button>
            </div>
          </article>
        ))}
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-2xl">Reports ({queue.reports.length})</h2>
        {queue.reports.map((r) => (
          <article key={r.id} className="note space-y-2">
            <p className="text-sm font-bold text-ink/70">
              {r.kind === "wall" ? "Wall post" : `Note to ${r.owner}`}, {r.reason}, {timeAgo(r.createdAt, now)}
            </p>
            <p className="text-lg font-semibold">{r.text}</p>
            <div className="flex gap-2">
              <button type="button" className="btn-violet flex-1" onClick={() => decide({ type: "report", id: r.id, action: "uphold" })}>
                Keep it removed
              </button>
              <button type="button" className="btn flex-1 border-2 border-ink/25" onClick={() => decide({ type: "report", id: r.id, action: "restore" })}>
                Restore
              </button>
            </div>
          </article>
        ))}
      </section>
      {toast}
    </div>
  );
}
