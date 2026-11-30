"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, problem } from "@/lib/client/api";
import { forget, getSession, save } from "@/lib/client/storage";
import { copyText, siteOrigin } from "@/lib/client/share";
import type { Inbox, InboxNote } from "@/lib/types";
import { useSession, useToast } from "./hooks";
import { InboxView, type InboxSource } from "./inbox-view";
import { SharePanel } from "./share-panel";

/** Keep, pause or erase the inbox. */
function Settings({ secret, inbox, reload }: { secret: string; inbox: Inbox; reload: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const { show, toast } = useToast();
  return (
    <section className="panel space-y-3" aria-label="Inbox settings">
      <h2 className="font-display text-2xl">Your inbox settings</h2>
      <button
        type="button"
        className="btn-ghost w-full"
        onClick={async () =>
          show(
            (await copyText(`${siteOrigin()}/inbox#key=${secret}`))
              ? "Private key link copied. Save it somewhere only you can see."
              : "Couldn't copy. Try again.",
          )
        }
      >
        Copy my private inbox key
      </button>
      <p className="text-sm text-mist">
        This phone's browser holds the only key. If you made your link inside TikTok or Instagram, or clear your browser,
        this key link gets you back in. Anyone who has it can read your inbox.
      </p>
      <button
        type="button"
        className="btn-ghost w-full"
        onClick={() =>
          api("inbox", { method: "PATCH", key: secret, body: { paused: !inbox.paused } })
            .then(reload)
            .catch((error) => show(problem(error)))
        }
      >
        {inbox.paused ? "Accept notes again" : "Pause new notes"}
      </button>
      {confirming ? (
        <div className="space-y-2 rounded-2xl bg-paper p-4 text-ink">
          <p className="font-bold">Delete your link and every note? This can't be undone.</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn flex-1 bg-ink text-white"
              onClick={() =>
                api("inbox", { method: "DELETE", key: secret })
                  .then(() => {
                    forget("session");
                    forget("guesses");
                    window.location.assign("/");
                  })
                  .catch((error) => show(problem(error)))
              }
            >
              Delete everything
            </button>
            <button type="button" className="btn border-2 border-ink/25" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-small w-full" onClick={() => setConfirming(true)}>
          Delete my link and notes
        </button>
      )}
      {toast}
    </section>
  );
}

export function MyInbox() {
  const session = useSession();
  const [restoreError, setRestoreError] = useState("");
  const [restoring, setRestoring] = useState(false);

  // A private key link: the key sits after "#", which browsers never send to the server.
  useEffect(() => {
    const key = new URLSearchParams(window.location.hash.slice(1)).get("key");
    if (!key) return;
    window.history.replaceState(null, "", window.location.pathname);
    const current = getSession();
    if (current?.key === key) return;
    setRestoring(true);
    api<Inbox>("inbox", { key })
      .then((inbox) => {
        if (current && !window.confirm(`Replace the inbox of ${current.handle} on this phone with ${inbox.handle}?`)) return;
        if (!save("session", { handle: inbox.handle, key })) {
          setRestoreError("This browser blocks storage, so it can't keep your inbox. Open the link in Chrome or Safari.");
        }
      })
      .catch((error) => setRestoreError(problem(error)))
      .finally(() => setRestoring(false));
  }, []);

  const secret = session?.key;
  const source = useMemo<InboxSource | null>(
    () =>
      secret
        ? {
            load: () => api<Inbox>("inbox", { key: secret }),
            open: (noteId) => api<InboxNote>("inbox/reveal", { key: secret, body: { noteId } }),
            report: (noteId, reason, block) => api("inbox/report", { key: secret, body: { noteId, reason, block } }),
            block: (noteId) => api("inbox/block", { key: secret, body: { noteId } }),
            remove: (noteId) => api("inbox/delete", { key: secret, body: { noteId } }),
          }
        : null,
    [secret],
  );

  if (session === undefined || restoring) {
    return <div className="panel text-center text-mist">Opening your inbox…</div>;
  }
  return (
    <div className="space-y-4">
      {restoreError && (
        <p role="alert" className="rounded-2xl bg-paper px-4 py-3 text-sm font-bold text-ink">
          {restoreError}
        </p>
      )}
      {!session || !source ? (
        <div className="panel space-y-3 text-center">
          <p className="text-lg">No inbox on this phone yet.</p>
          <Link href="/" prefetch={false} className="btn-pink w-full">
            Get my crush link
          </Link>
          <Link href="/demo" prefetch={false} className="btn-ghost w-full">
            Try an example inbox
          </Link>
        </div>
      ) : (
        <InboxView
          key={session.handle}
          source={source}
          linkHandle={session.handle}
          empty={
            <section className="panel space-y-3">
              <h2 className="font-display text-2xl">No notes yet</h2>
              <p className="text-mist">Post your card on your Status. Notes show up here within seconds.</p>
              <SharePanel handle={session.handle} />
            </section>
          }
          footer={(inbox, reload) => <Settings secret={session.key} inbox={inbox} reload={reload} />}
        />
      )}
    </div>
  );
}
