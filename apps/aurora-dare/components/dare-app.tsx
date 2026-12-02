"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { BASE } from "@/lib/base";
import { bridge } from "@/lib/native";
import { setSound, wake } from "@/lib/sound";
import { useHostRoom } from "@/lib/room/use-room";
import { readCode } from "@/lib/room/protocol";
import { useStore } from "@/lib/use-store";
import type { Level } from "@/lib/types";
import { Effects } from "./fx";
import { Gate, Home } from "./home";
import { Screen, Toast } from "./ui";

// Only the front page is in the first download. The other screens follow quietly once it is showing.
const parts = {
  players: () => import("./players"),
  table: () => import("./table"),
  guest: () => import("./guest-game"),
  scores: () => import("./scores"),
  daily: () => import("./daily"),
};
const loading = () => <Screen>{null}</Screen>;
const Players = dynamic(() => parts.players().then((m) => m.Players), { ssr: false, loading });
const Table = dynamic(() => parts.table().then((m) => m.Table), { ssr: false, loading });
const GuestGame = dynamic(() => parts.guest().then((m) => m.GuestGame), { ssr: false, loading });
const Scores = dynamic(() => parts.scores().then((m) => m.Scores), { ssr: false, loading });
const Daily = dynamic(() => parts.daily().then((m) => m.Daily), { ssr: false, loading });

export type Page = "home" | "players" | "table" | "scores" | "daily" | "join";

export function DareApp() {
  const store = useStore();
  const [page, setPage] = useState<Page>("home");
  const [level, setLevel] = useState<Level>("chill");
  const [toast, setToast] = useState<string | null>(null);
  const toggleSound = useCallback(() => store.update((s) => ({ sound: !s.sound })), [store.update]);

  // The phone's own back button moves between the game's screens.
  const go = useCallback((next: Page) => {
    window.history.pushState({ page: next }, "");
    setPage(next);
    window.scrollTo(0, 0);
  }, []);
  const back = useCallback(() => {
    if (window.history.state?.page) window.history.back();
    else setPage("home");
  }, []);
  useEffect(() => {
    const popped = (event: PopStateEvent) => setPage((event.state?.page as Page) ?? "home");
    window.addEventListener("popstate", popped);
    return () => window.removeEventListener("popstate", popped);
  }, []);

  useEffect(() => {
    const first = () => void wake();
    window.addEventListener("pointerdown", first, { once: true });
    return () => window.removeEventListener("pointerdown", first);
  }, []);
  useEffect(() => {
    setSound(store.saved.sound);
  }, [store.saved.sound]);

  // After the first visit the whole game is kept on the phone.
  useEffect(() => {
    // The Android app carries the whole game inside itself, so it has nothing to keep.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || bridge()) return;
    const keep = () => void navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` }).catch(() => {});
    if (document.readyState === "complete") keep();
    else window.addEventListener("load", keep, { once: true });
  }, []);

  useEffect(() => {
    if (!store.ready) return;
    const timer = window.setTimeout(() => Object.values(parts).forEach((fetch) => void fetch().catch(() => {})), 600);
    return () => window.clearTimeout(timer);
  }, [store.ready]);

  const room = useHostRoom(store);
  const [showRoom, setShowRoom] = useState(false);
  const roomShown = useCallback(() => setShowRoom(false), []);
  const [linkedCode, setLinkedCode] = useState<string | null>(null);

  // A link can open a room to join, or today's dare.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const code = readCode(query.get("room") ?? "");
    if (code) {
      setLinkedCode(code);
      setPage("join");
    } else if (query.get("go") === "daily") {
      setPage("daily");
      // A later reload should open the front page again.
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  // When a friend spins from their phone, this one shows the table.
  const spinning = store.saved.game.phase.name === "spinning";
  useEffect(() => {
    if (room.code && spinning && page !== "table" && page !== "join") go("table");
  }, [room.code, spinning, page, go]);

  const leaveRoom = useCallback(() => {
    window.history.replaceState(null, "", window.location.pathname);
    setLinkedCode(null);
    setPage("home");
  }, []);

  const crew = store.saved.game.players.length;
  let screen: React.ReactNode;
  if (page === "players") {
    screen = (
      <Players
        store={store}
        onBack={back}
        onStart={() => go("table")}
        onRoom={() => {
          setShowRoom(true);
          go("table");
        }}
        roomCode={room.code}
      />
    );
  } else if (page === "table") {
    screen = (
      <Table
        store={store}
        level={level}
        onLevel={setLevel}
        room={room}
        showRoom={showRoom}
        onRoomShown={roomShown}
        onBack={() => go("home")}
        onPlayers={() => go("players")}
        onScores={() => go("scores")}
        onSound={toggleSound}
        onToast={setToast}
      />
    );
  } else if (page === "join") {
    screen = store.saved.adult ? <GuestGame store={store} code={linkedCode} onLeave={leaveRoom} onSound={toggleSound} onToast={setToast} /> : <Screen>{null}</Screen>;
  } else if (page === "scores") {
    screen = <Scores store={store} onBack={back} onToast={setToast} />;
  } else if (page === "home") {
    screen = (
      <Home
        store={store}
        onPlay={() => go(crew >= 2 ? "table" : "players")}
        onJoin={() => go("join")}
        onDaily={() => go("daily")}
        onScores={() => go("scores")}
        onSound={toggleSound}
      />
    );
  } else {
    screen = <Daily store={store} onBack={back} onToast={setToast} />;
  }

  return (
    <Effects>
      {screen}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
      {store.ready && !store.saved.adult && <Gate onAccept={() => store.update(() => ({ adult: true }))} />}
    </Effects>
  );
}
