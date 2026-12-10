"use client";

import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { Backend } from "@/lib/client/backend";
import { copy } from "./ui";

type S = { token: string; username: string; kind: "remote" | "local" };

export function Onboarding({ backend, onReady }: { backend: Backend; onReady: (s: S) => Promise<void> }) {
  const [mode, setMode] = useState<"claim" | "key">("claim");
  const [username, setUsername] = useState(() => (typeof location !== "undefined" ? new URLSearchParams(location.search).get("u") ?? "" : ""));
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<S | null>(null);
  const [copied, setCopied] = useState(false);

  async function claim(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await backend.signup(username, name);
      setCreated({ ...r, kind: backend.kind });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = key.trim();
      const store = await backend.myStore(token);
      await onReady({ token, username: store.username, kind: backend.kind });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (created)
    return (
      <Wrap>
        <ShieldCheck className="mx-auto h-12 w-12 text-emerald" />
        <h1 className="mt-4 text-center text-2xl font-bold">@{created.username} is yours</h1>
        <p className="mt-2 text-center text-sm text-white/60">
          This is your <strong>creator key</strong>. It&apos;s the only way to sign in on another device, and we can&apos;t show it again. Save it in your password manager.
        </p>
        <code className="mt-5 block break-all rounded-2xl bg-black/50 p-4 text-sm text-gold ring-1 ring-gold/30">{created.token}</code>
        <button type="button" onClick={async () => setCopied(await copy(created.token))} className="mt-3 w-full rounded-2xl bg-white/10 py-3 text-sm font-semibold ring-1 ring-white/15">
          {copied ? "Copied ✓" : "Copy key"}
        </button>
        <button type="button" onClick={() => onReady(created)} className="btn-gold mt-3 w-full rounded-2xl py-3.5">
          I saved it, build my store →
        </button>
      </Wrap>
    );

  return (
    <Wrap>
      <a href="/" className="mx-auto mb-6 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-amber-300 to-orange-600 font-bold text-black">PS</a>
      <h1 className="text-center text-2xl font-bold">{mode === "claim" ? "Claim your store" : "Sign in"}</h1>
      <p className="mt-1 text-center text-sm text-white/50">
        {backend.kind === "local" ? "Local demo mode: your store is saved in this browser." : "Sell downloads, calls and community access from one link."}
      </p>
      {mode === "claim" ? (
        <form onSubmit={claim} className="mt-6 space-y-3">
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/40">primestall/@</span>
            <input className="field pl-[118px]" required autoFocus placeholder="yourname" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} maxLength={24} />
          </div>
          <input className="field" placeholder="Display name (e.g. Amani Wanjiru)" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          {error && <p className="text-sm text-red-300">{error}</p>}
          <button disabled={busy} className="btn-gold flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Claim @{username || "yourname"}
          </button>
          <button type="button" onClick={() => setMode("key")} className="flex w-full items-center justify-center gap-1.5 pt-2 text-sm text-white/50 hover:text-white">
            <KeyRound className="h-4 w-4" /> I already have a creator key
          </button>
        </form>
      ) : (
        <form onSubmit={signIn} className="mt-6 space-y-3">
          <input className="field font-mono text-sm" required autoFocus placeholder="pst_…" value={key} onChange={(e) => setKey(e.target.value)} />
          {error && <p className="text-sm text-red-300">{error}</p>}
          <button disabled={busy} className="btn-gold flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
          </button>
          <button type="button" onClick={() => setMode("claim")} className="w-full pt-2 text-sm text-white/50 hover:text-white">
            New here? Claim a username
          </button>
        </form>
      )}
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-10">
      <div className="glass w-full max-w-sm rounded-[32px] p-6">{children}</div>
    </main>
  );
}
