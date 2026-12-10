"use client";

import { Loader2, Lock } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { LogoMark } from "@/components/shell/Logo";
import { vault } from "@/lib/vault/db";

export function LockScreen() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="glass-panel animate-rise mx-auto mt-10 max-w-sm rounded-[28px] p-6 text-center">
      <LogoMark className="mx-auto size-16" />
      <h1 className="mt-4 text-xl font-semibold">Vault locked</h1>
      <p className="mt-1 text-sm text-white/50">Enter your passcode to decrypt your documents.</p>
      <form
        className="mt-5 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await vault.unlock(code);
          } catch (err) {
            setError((err as Error).message);
            setCode("");
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          type="password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoFocus
          autoComplete="current-password"
          aria-label="Passcode"
          className="w-full rounded-full border border-white/10 bg-black/40 px-4 py-3 text-center text-lg tracking-[0.3em] outline-none focus:border-gold/50"
        />
        <Button variant="primary" type="submit" className="w-full" disabled={!code || busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
          Unlock
        </Button>
        {error && <p className="text-sm text-crimson">{error}</p>}
      </form>
      <p className="mt-4 text-[11px] text-white/35">A forgotten passcode can&apos;t be recovered: the vault is encrypted with it.</p>
    </div>
  );
}
