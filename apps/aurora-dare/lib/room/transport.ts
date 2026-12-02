// The wire between phones. With Supabase set up it is a live broadcast channel, which stores nothing.
// Without it, tabs on the same device can still play together, which is handy for trying things out.

import type { Message } from "./protocol";

export type Link = "joining" | "online" | "offline";

export interface Transport {
  /** "internet" reaches other phones; "device" only reaches tabs on this one. */
  reach: "internet" | "device";
  send: (message: Message) => void;
  close: () => void;
}

export interface TransportEvents {
  onMessage: (raw: unknown) => void;
  onLink: (link: Link) => void;
}

export interface Service {
  url: string;
  key: string;
}

export function service(): Service | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}

export async function openTransport(code: string, events: TransportEvents, online: Service | null = service()): Promise<Transport> {
  const topic = `aurora-dare:${code}`;
  if (!online) {
    const channel = new BroadcastChannel(topic);
    channel.onmessage = (event) => events.onMessage(event.data);
    queueMicrotask(() => events.onLink("online"));
    let open = true;
    return {
      reach: "device",
      send: (message) => open && channel.postMessage(message),
      close: () => {
        open = false;
        channel.close();
      },
    };
  }

  const { RealtimeClient } = await import("@supabase/realtime-js");
  const client = new RealtimeClient(`${online.url.replace(/\/$/, "").replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: online.key } });
  const channel = client.channel(topic, { config: { broadcast: { self: false, ack: false } } });
  let joined = false;
  events.onLink("joining");
  channel
    .on("broadcast", { event: "dare" }, (packet: { payload?: unknown }) => events.onMessage(packet.payload))
    .subscribe((status: string) => {
      joined = status === "SUBSCRIBED";
      // The library keeps trying by itself after a drop.
      events.onLink(joined ? "online" : status === "CLOSED" ? "offline" : "joining");
    });
  return {
    reach: "internet",
    send: (message) => {
      // Anything said while the line is down is repeated by the next heartbeat.
      if (joined) void channel.send({ type: "broadcast", event: "dare", payload: message });
    },
    close: () => {
      joined = false;
      // A moment for a last goodbye to leave the phone.
      setTimeout(() => {
        void client.removeChannel(channel);
        void client.disconnect();
      }, 250);
    },
  };
}
