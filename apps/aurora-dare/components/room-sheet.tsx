"use client";

import { useEffect, useState } from "react";
import type { HostRoom } from "@/lib/room/use-room";
import { copyText, homeUrl, shareText, whatsappLink } from "@/lib/share";
import type { Store } from "@/lib/use-store";
import { Avatar, Button, Sheet } from "./ui";

export const roomLink = (code: string) => `${homeUrl()}?room=${code}`;

function QrCode({ text }: { text: string }) {
  const [image, setImage] = useState("");
  useEffect(() => {
    let gone = false;
    import("qrcode")
      .then((qr) => qr.toDataURL(text, { margin: 2, width: 440, color: { dark: "#0A0A0A", light: "#ffffff" } }))
      .then((url) => !gone && setImage(url))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [text]);
  // eslint-disable-next-line @next/next/no-img-element
  return image ? <img src={image} alt="Scan to join this room" width={200} height={200} className="mx-auto rounded-2xl" /> : <div className="mx-auto h-[200px] w-[200px] rounded-2xl bg-black" />;
}

export function RoomSheet({ store, room, onClose, onToast }: { store: Store; room: HostRoom; onClose: () => void; onToast: (text: string) => void }) {
  const { code } = room;
  if (!code) {
    return (
      <Sheet title="Party room" onClose={onClose}>
        <p className="mb-5 text-lg font-bold text-mist">Friends open a link on their own phones, see the same spin live, and vote. This phone stays the boss.</p>
        <Button className="w-full !min-h-[68px] text-xl" onClick={room.open} data-testid="create-room">
          Create room code
        </Button>
      </Sheet>
    );
  }
  const link = roomLink(code);
  const invite = `Join my Aurora Dare room ${code}`;
  const friends = store.saved.game.players.filter((p) => p.remote);
  const local = /^(localhost|127\.|\[::1\])/.test(window.location.hostname);
  return (
    <Sheet title="Party room" onClose={onClose}>
      <p className="text-center font-display text-5xl text-gold" data-testid="room-code">
        {code}
      </p>
      <p className="mb-4 mt-1 text-center text-sm font-bold" role="status" data-testid="room-link-state">
        {room.link === "online" ? <span className="text-green">Room is live</span> : room.link === "joining" ? <span className="text-gold">Connecting...</span> : <span className="text-pink">No connection. Check your data or Wi-Fi.</span>}
      </p>
      {room.reach === "device" && <p className="mb-4 rounded-2xl border-2 border-gold p-3 text-sm font-bold">The online room service is not set up in this copy, so the code only works between tabs on this device.</p>}
      {room.reach === "internet" && local && <p className="mb-4 rounded-2xl border-2 border-gold p-3 text-sm font-bold">This page is open as &quot;localhost&quot;, which other phones can&apos;t reach. Open it by your computer&apos;s network address, or put the game online, then share.</p>}
      <QrCode text={link} />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button
          tone="violet"
          className="!text-base"
          onClick={async () => onToast((await copyText(link)) ? "Room link copied." : "Could not copy. Share the code instead.")}
          data-testid="copy-link"
        >
          Copy link
        </Button>
        <Button
          tone="dark"
          className="!text-base"
          onClick={async () => {
            if ((await shareText("Aurora Dare", invite, link)) === "copied") onToast("Room link copied.");
          }}
        >
          Share
        </Button>
      </div>
      <a className="btn btn-green mt-4" href={whatsappLink(`${invite}: ${link}`)} target="_blank" rel="noreferrer">
        Send on WhatsApp
      </a>
      <h3 className="mb-2 mt-6 font-display text-base uppercase">
        On their phones: <span data-testid="friend-count">{friends.length}</span>
      </h3>
      {friends.length === 0 ? (
        <p className="text-base font-bold text-mist">Nobody yet. Friends type the code under Join room.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {friends.map((p) => (
            <li key={p.id} className="card flex items-center gap-3 py-1 pl-3 pr-1">
              <Avatar name={p.name} colour={p.colour} size={34} />
              <span className="min-w-0 flex-1 truncate font-display">{p.name}</span>
              <button type="button" className="quiet" onClick={() => store.act({ type: "remove", playerId: p.id })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="quiet mt-5 w-full" onClick={room.close} data-testid="close-room">
        Close the room
      </button>
    </Sheet>
  );
}
