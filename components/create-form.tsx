"use client";

import { useEffect, useState } from "react";
import { api, ApiError, problem } from "@/lib/client/api";
import { deviceId, load, save, forget } from "@/lib/client/storage";
import { checkHandle, HANDLE_RULE, sanitiseHandle } from "@/lib/handles";
import { TOWNS } from "@/lib/towns";

export function CreateForm() {
  const [handle, setHandle] = useState("");
  const [town, setTown] = useState("");
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [host, setHost] = useState("");
  // The button waits until the page can answer it. Tapping earlier would reload and lose what was typed.
  const [ready, setReady] = useState(false);

  const [invitedBy, setInvitedBy] = useState("");

  useEffect(() => {
    setHost(window.location.host);
    setInvitedBy(new URLSearchParams(window.location.search).get("ref") ?? load<string>("ref", ""));
    // Anything typed before the page finished loading is kept.
    const typed = document.querySelector<HTMLInputElement>("#handle")?.value;
    if (typed) setHandle(sanitiseHandle(typed));
    setTown(document.querySelector<HTMLSelectElement>("#town")?.value ?? "");
    setReady(true);
    setAdult(load("adult", false) || (document.querySelector<HTMLInputElement>("#adult")?.checked ?? false));
  }, []);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    const check = checkHandle(handle);
    if (!check.ok) return setError(check.message);
    if (!adult) return setError("Tick the box to confirm you're 18 or older.");
    setBusy(true);
    setError("");
    try {
      const made = await api<{ handle: string; ownerKey: string }>("users", {
        body: { handle, town: town || null, adult, deviceId: deviceId(), ref: invitedBy || null },
      });
      save("adult", true);
      forget("ref");
      const stored = save("session", { handle: made.handle, key: made.ownerKey });
      if (!stored) {
        // Without storage the key would be lost, so hand it over in the address instead.
        window.location.assign(`/inbox#key=${made.ownerKey}`);
        return;
      }
      window.scrollTo({ top: 0 });
    } catch (problemFound) {
      setError(problem(problemFound));
      if (problemFound instanceof ApiError && problemFound.code === "taken") document.querySelector<HTMLInputElement>("#handle")?.focus();
      setBusy(false);
    }
  }

  return (
    <form onSubmit={create} className="panel space-y-4" noValidate method="post">
      {invitedBy && /^[A-Za-z0-9_]{3,20}$/.test(invitedBy) && (
        <p className="rounded-2xl bg-violet px-4 py-3 text-sm font-bold">
          {invitedBy} invited you. Making your link helps them open a secret note.
        </p>
      )}
      <div>
        <label htmlFor="handle" className="mb-2 block text-base font-extrabold">
          Pick your link name
        </label>
        <input
          id="handle"
          className="field"
          value={handle}
          onChange={(e) => {
            setHandle(sanitiseHandle(e.target.value));
            setError("");
          }}
          placeholder="JavaPrime"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={20}
          aria-describedby="handle-help"
        />
        <p id="handle-help" className="mt-2 text-sm text-mist">
          <span className="block break-all">
            {host || "your site"}/c/<strong className="text-neon">{handle || "yourname"}</strong>
          </span>
          <span className="block">{HANDLE_RULE}.</span>
        </p>
      </div>
      <div>
        <label htmlFor="town" className="mb-2 block text-base font-extrabold">
          Your town <span className="font-normal text-mist">(optional)</span>
        </label>
        <select id="town" className="field" value={town} onChange={(e) => setTown(e.target.value)}>
          <option value="">Rather not say</option>
          {TOWNS.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <label className="flex min-h-[44px] items-center gap-3 text-base">
        <input
          id="adult"
          type="checkbox"
          className="h-6 w-6 accent-pink"
          checked={adult}
          onChange={(e) => {
            setAdult(e.target.checked);
            setError("");
          }}
        />
        I'm 18 or older
      </label>
      {error && (
        <p role="alert" className="rounded-2xl bg-paper px-4 py-3 text-sm font-bold text-ink">
          {error}
        </p>
      )}
      <button type="submit" className="btn-pink w-full text-lg" disabled={busy || !ready}>
        {busy ? "Making your link…" : "Get my crush link"}
      </button>
    </form>
  );
}
