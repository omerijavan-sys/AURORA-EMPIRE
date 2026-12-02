"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { random, randomId } from "../random";
import type { Store } from "../use-store";
import { Guest, type GuestState } from "./guest";
import { Host, HOST_BEAT } from "./host";
import { makeCode } from "./protocol";
import { openTransport, service, type Link, type Transport } from "./transport";

const HOSTING = "aurora-dare:hosting";
const GUEST = "aurora-dare:guest";

// Kept for this visit only, so a reload comes back to the same room and seat.
function kept(key: string, make?: () => string): string | null {
  try {
    let value = window.sessionStorage.getItem(key);
    if (!value && make) {
      value = make();
      window.sessionStorage.setItem(key, value);
    }
    return value;
  } catch {
    return make ? make() : null;
  }
}

function keep(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Without storage a reload simply forgets the room.
  }
}

export interface HostRoom {
  code: string | null;
  link: Link;
  reach: "internet" | "device";
  open: () => void;
  close: () => void;
}

export function useHostRoom(store: Store): HostRoom {
  const [code, setCode] = useState<string | null>(null);
  const [link, setLink] = useState<Link>("joining");
  const host = useRef<Host | null>(null);
  const latest = useRef(store);
  latest.current = store;

  useEffect(() => {
    if (store.ready) setCode(kept(HOSTING));
  }, [store.ready]);

  useEffect(() => {
    if (!code) return;
    let gone = false;
    let transport: Transport | null = null;
    const room = new Host({
      clock: Date.now,
      game: () => latest.current.now().game,
      unlocks: () => latest.current.now().unlocks,
      act: (action) => latest.current.act(action),
      // The cards are only downloaded once they are needed.
      spin: () => void import("../moves").then((m) => m.spinBottle(latest.current)),
      card: (kind, level) => void import("../moves").then((m) => m.takeCard(latest.current, kind, level)),
      wheel: () => void import("../moves").then((m) => m.spinWheel(latest.current)),
      joined: (count) => {
        if (count > latest.current.now().unlocks.joined) latest.current.update((s) => ({ unlocks: { ...s.unlocks, joined: count } }));
      },
      send: (message) => transport?.send(message),
      newId: () => randomId(),
    });
    host.current = room;
    setLink("joining");
    openTransport(code, {
      onMessage: (raw) => room.receive(raw),
      onLink: (next) => {
        if (gone) return;
        setLink(next);
        if (next === "online") {
          room.rollcall();
          room.publish();
        }
      },
    })
      .then((opened) => {
        if (gone) opened.close();
        else {
          transport = opened;
          room.rollcall();
          room.publish();
        }
      })
      .catch(() => !gone && setLink("offline"));
    const timer = window.setInterval(() => room.tick(), HOST_BEAT);
    return () => {
      gone = true;
      window.clearInterval(timer);
      transport?.close();
      host.current = null;
    };
  }, [code]);

  const { game, unlocks } = store.saved;
  useEffect(() => {
    host.current?.publish();
  }, [game, unlocks]);

  const open = useCallback(() => {
    const fresh = makeCode(random);
    keep(HOSTING, fresh);
    setCode(fresh);
  }, []);
  const close = useCallback(() => {
    host.current?.close();
    keep(HOSTING, null);
    setCode(null);
  }, []);

  return { code, link, reach: service() ? "internet" : "device", open, close };
}

const knocking: GuestState = { status: "knocking", why: "", playerId: null, view: null, quiet: false };

export function useGuestRoom(seat: { code: string; name: string } | null) {
  const [state, setState] = useState<GuestState>(knocking);
  const [link, setLink] = useState<Link>("joining");
  const guest = useRef<Guest | null>(null);
  const code = seat?.code;
  const name = seat?.name;

  useEffect(() => {
    if (!code || !name) return;
    let gone = false;
    let transport: Transport | null = null;
    const friend = new Guest(
      { clock: Date.now, send: (message) => transport?.send(message), changed: (next) => !gone && setState(next) },
      kept(GUEST, () => randomId(14))!,
      name,
    );
    guest.current = friend;
    setState(knocking);
    openTransport(code, {
      onMessage: (raw) => friend.receive(raw),
      onLink: (next) => {
        if (gone) return;
        setLink(next);
        if (next === "online") friend.tick(true);
      },
    })
      .then((opened) => {
        if (gone) opened.close();
        else {
          transport = opened;
          friend.tick();
        }
      })
      .catch(() => !gone && setLink("offline"));
    const timer = window.setInterval(() => friend.tick(), 2500);
    // A phone waking from sleep speaks up at once.
    const woke = () => !document.hidden && friend.tick(true);
    document.addEventListener("visibilitychange", woke);
    // Closing the tab frees the seat at once.
    const leaving = () => friend.leave();
    window.addEventListener("pagehide", leaving);
    return () => {
      gone = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", woke);
      window.removeEventListener("pagehide", leaving);
      friend.leave();
      transport?.close();
      guest.current = null;
    };
  }, [code, name]);

  return { state, link, guest };
}
