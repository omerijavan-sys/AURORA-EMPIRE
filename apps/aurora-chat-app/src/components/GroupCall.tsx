// Group voice and video calls: every person connects to every other person (a mesh), up to 8 people.
// Signalling reuses ac_call_signals with payload.group = true; who is in the call lives in ac_call_participants.
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from "lucide-react";
import { backend } from "../lib/backend";
import type { AppState } from "../lib/ctx";
import type { Conversation, Profile, Signal } from "../lib/types";
import { clock } from "../lib/util";
import { Avatar, SOFT } from "./ui";
import { CallButton, ringtone } from "./Calls";
import { t } from "../lib/i18n";

export const MAX_GROUP_CALL = 8;
const RING_FOR = 35e3;

interface Peer {
  id: string;
  profile: Profile | null;
  pc: RTCPeerConnection;
  stream: MediaStream | null;
  queued: RTCIceCandidateInit[];
  state: RTCPeerConnectionState;
}

interface GroupLive {
  id: string;
  conv: Conversation;
  video: boolean;
  phase: "ringing" | "joined" | "ended";
  from?: Profile | null;
  startedAt: number;
  note?: string;
}

export function useGroupCall(base: AppState) {
  const [call, setCall] = useState<GroupLive | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const callRef = useRef<GroupLive | null>(null);
  const peerMap = useRef(new Map<string, Peer>());
  const stream = useRef<MediaStream | null>(null);
  const ice = useRef<RTCIceServer[]>([
    { urls: "stun:stun.l.google.com:19302" },
  ]);
  const tone = useRef<{ stop(): void } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  callRef.current = call;
  const me = base.me;

  useEffect(() => {
    backend
      .iceServers()
      .then((s) => {
        ice.current = s;
      })
      .catch(() => undefined);
  }, []);

  const sync = () => setPeers([...peerMap.current.values()]);

  const send = useCallback(
    (to: string, type: string, payload: Record<string, unknown> = {}) => {
      const c = callRef.current;
      if (!c) return;
      void backend
        .sendSignal({
          call_id: c.id,
          conversation_id: c.conv.id,
          from_user: me.id,
          to_user: to,
          type,
          payload: { ...payload, group: true },
        })
        .catch(console.error);
    },
    [me.id],
  );

  const dropPeer = (id: string) => {
    peerMap.current.get(id)?.pc.close();
    peerMap.current.delete(id);
    sync();
  };

  const peerFor = useCallback(
    (id: string): Peer => {
      const existing = peerMap.current.get(id);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: ice.current });
      const s = stream.current;
      s?.getTracks().forEach((t) => pc.addTrack(t, s));
      const peer: Peer = {
        id,
        profile:
          callRef.current?.conv.members.find((m) => m.user_id === id)
            ?.profile ?? null,
        pc,
        stream: null,
        queued: [],
        state: "new",
      };
      pc.onicecandidate = (e) =>
        e.candidate && send(id, "ice", { candidate: e.candidate.toJSON() });
      pc.ontrack = (e) => {
        peer.stream = e.streams[0] ?? new MediaStream([e.track]);
        sync();
      };
      pc.onconnectionstatechange = () => {
        peer.state = pc.connectionState;
        if (pc.connectionState === "failed" || pc.connectionState === "closed")
          dropPeer(id);
        else sync();
      };
      peerMap.current.set(id, peer);
      sync();
      return peer;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [send],
  );

  const reset = useCallback(
    (note: string) => {
      clearTimeout(timer.current);
      tone.current?.stop();
      tone.current = null;
      peerMap.current.forEach((p) => p.pc.close());
      peerMap.current.clear();
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
      setLocal(null);
      setPeers([]);
      setCall((c) => c && { ...c, phase: "ended", note });
      setTimeout(() => {
        setCall((c) => (c?.phase === "ended" ? null : c));
        base.refreshCalls();
      }, 1400);
    },
    [base],
  );

  const media = async (video: boolean) => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: video ? { facingMode: "user", width: { ideal: 640 } } : false,
      });
      stream.current = s;
      setLocal(s);
      return s;
    } catch {
      base.toast(
        video
          ? t("Camera/microphone permission needed")
          : t("Microphone permission needed"),
      );
      return null;
    }
  };

  /** Join the call: newcomers send an offer to everyone already in it. */
  const enter = async (c: GroupLive) => {
    const inCall = await backend.joinGroupCall(c.id);
    if (inCall.length >= MAX_GROUP_CALL) {
      base.toast(t("Group calls are limited to {n} people", { n: MAX_GROUP_CALL }));
      await backend.leaveGroupCall(c.id);
      reset(t("Call is full"));
      return;
    }
    for (const id of inCall) {
      const p = peerFor(id);
      const offer = await p.pc.createOffer();
      await p.pc.setLocalDescription(offer);
      send(id, "offer", { sdp: offer });
    }
  };

  const start = useCallback(
    async (conv: Conversation, video: boolean) => {
      if (callRef.current) return;
      const others = conv.members.filter((m) => m.user_id !== me.id);
      if (others.length + 1 > MAX_GROUP_CALL) {
        base.toast(
          t("Group calls work for groups of up to {n} people for now", { n: MAX_GROUP_CALL }),
        );
        return;
      }
      const s = await media(video);
      if (!s) return;
      try {
        const row = await backend.startGroupCall(conv.id, video);
        const c: GroupLive = {
          id: row.id,
          conv,
          video,
          phase: "joined",
          startedAt: Date.now(),
        };
        callRef.current = c;
        setCall(c);
        await enter(c);
        others.forEach((m) => send(m.user_id, "ring", { video }));
        tone.current = ringtone("out");
        timer.current = window.setTimeout(() => {
          tone.current?.stop();
          if (callRef.current?.id === c.id && peerMap.current.size === 0) {
            void backend.leaveGroupCall(c.id);
            void backend.updateCall(c.id, { status: "missed" });
            reset(t("No one joined"));
          }
        }, RING_FOR);
      } catch (e) {
        s.getTracks().forEach((t) => t.stop());
        setLocal(null);
        base.toast((e as Error).message);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, me.id, send],
  );

  const accept = useCallback(async () => {
    const c = callRef.current;
    if (!c) return;
    tone.current?.stop();
    clearTimeout(timer.current);
    const s = await media(c.video);
    if (!s) return reset(t("Microphone needed"));
    const joined = { ...c, phase: "joined" as const, startedAt: Date.now() };
    callRef.current = joined;
    setCall(joined);
    await enter(joined).catch((e: Error) => reset(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reset]);

  const decline = useCallback(() => reset("Declined"), [reset]);

  const leave = useCallback(() => {
    const c = callRef.current;
    if (!c) return;
    peerMap.current.forEach((_, id) => send(id, "hangup"));
    void backend.leaveGroupCall(c.id);
    reset(t("You left the call"));
  }, [send, reset]);

  /** Handles a group signal. Returns false if it isn't one. */
  const handle = useCallback(
    async (s: Signal, busy: boolean): Promise<boolean> => {
      if (!s.payload?.group) return false;
      const c = callRef.current;
      if (s.type === "ring") {
        if (c || busy) return true;
        const conv = base.convs.find((x) => x.id === s.conversation_id);
        if (!conv) return true;
        const next: GroupLive = {
          id: s.call_id,
          conv,
          video: !!s.payload.video,
          phase: "ringing",
          from:
            conv.members.find((m) => m.user_id === s.from_user)?.profile ??
            null,
          startedAt: Date.now(),
        };
        callRef.current = next;
        setCall(next);
        tone.current = ringtone("in");
        timer.current = window.setTimeout(() => {
          if (callRef.current?.phase === "ringing") reset(t("Missed group call"));
        }, RING_FOR);
        return true;
      }
      if (!c || c.id !== s.call_id || c.phase !== "joined") return true;
      try {
        switch (s.type) {
          case "offer": {
            tone.current?.stop();
            clearTimeout(timer.current);
            const p = peerFor(s.from_user);
            // Two people joined at once and offered to each other: the one with the larger id backs off.
            if (p.pc.signalingState === "have-local-offer") {
              if (me.id > s.from_user) break;
              await p.pc.setLocalDescription({ type: "rollback" });
            }
            await p.pc.setRemoteDescription(
              s.payload.sdp as RTCSessionDescriptionInit,
            );
            for (const q of p.queued.splice(0))
              await p.pc.addIceCandidate(q).catch(() => undefined);
            const answer = await p.pc.createAnswer();
            await p.pc.setLocalDescription(answer);
            send(s.from_user, "answer", { sdp: answer });
            break;
          }
          case "answer": {
            tone.current?.stop();
            clearTimeout(timer.current);
            const p = peerMap.current.get(s.from_user);
            if (!p || p.pc.signalingState !== "have-local-offer") break;
            await p.pc.setRemoteDescription(
              s.payload.sdp as RTCSessionDescriptionInit,
            );
            for (const q of p.queued.splice(0))
              await p.pc.addIceCandidate(q).catch(() => undefined);
            break;
          }
          case "ice": {
            const p = peerMap.current.get(s.from_user) ?? peerFor(s.from_user);
            const cand = s.payload.candidate as RTCIceCandidateInit;
            if (p.pc.remoteDescription)
              await p.pc.addIceCandidate(cand).catch(() => undefined);
            else p.queued.push(cand);
            break;
          }
          case "hangup":
            dropPeer(s.from_user);
            break;
        }
      } catch (e) {
        console.warn("group call signal", s.type, e);
      }
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base.convs, me.id, peerFor, send, reset],
  );

  const screen = (
    <AnimatePresence>
      {call && (
        <GroupCallScreen
          call={call}
          peers={peers}
          local={local}
          onAccept={() => void accept()}
          onDecline={decline}
          onLeave={leave}
        />
      )}
    </AnimatePresence>
  );

  return { active: !!call, start, handle, screen };
}

function GroupCallScreen({
  call,
  peers,
  local,
  onAccept,
  onDecline,
  onLeave,
}: {
  call: GroupLive;
  peers: Peer[];
  local: MediaStream | null;
  onAccept(): void;
  onDecline(): void;
  onLeave(): void;
}) {
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const title = call.conv.title ?? t("Group");
  const live = peers.filter((p) => p.stream);
  const line =
    call.phase === "ended"
      ? (call.note ?? t("Call ended"))
      : call.phase === "ringing"
        ? t("{name} is calling the group", { name: call.from?.display_name.split(" ")[0] ?? t("Someone") })
        : live.length
          ? t("{n} in call", { n: live.length + 1 }) + ` · ${clock((Date.now() - call.startedAt) / 1000)}`
          : t("Ringing the group…");
  const cols =
    live.length + 1 <= 2
      ? "grid-cols-1"
      : live.length + 1 <= 4
        ? "grid-cols-2"
        : "grid-cols-3";

  return (
    <motion.div
      className="theme-dark fixed inset-0 z-[70] flex flex-col overflow-hidden bg-obsidian"
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={SOFT}
    >
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle at 50% 30%, ${call.conv.accent_color}55 0%, #0a0b12 55%, #050609 100%)`,
        }}
      />
      <div className="relative px-6 pt-[calc(env(safe-area-inset-top)+2.5rem)] text-center">
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        <p
          className={`mt-1 text-sm ${live.length ? "font-mono text-gold-glow" : "text-white/60"}`}
        >
          {line}
        </p>
      </div>
      {call.phase === "ringing" ? (
        <div className="relative flex flex-1 items-center justify-center">
          <Avatar
            name={title}
            color={call.conv.accent_color}
            size={120}
            group
            src={call.conv.avatar_url}
          />
        </div>
      ) : (
        <div
          className={`relative grid flex-1 gap-2 p-3 ${cols} content-center`}
        >
          <Tile
            name={t("You")}
            color="#e0354b"
            stream={local}
            video={call.video && !camOff}
            mine
          />
          {peers.map((p) => (
            <Tile
              key={p.id}
              name={p.profile?.display_name ?? t("Someone")}
              color={p.profile?.accent_color}
              src={p.profile?.avatar_url}
              stream={p.stream}
              video={call.video}
              connecting={!p.stream}
            />
          ))}
        </div>
      )}
      <div className="relative flex justify-center px-6 pb-[calc(env(safe-area-inset-bottom)+2rem)] pt-3">
        {call.phase === "ringing" ? (
          <div className="flex w-full max-w-xs justify-between">
            <CallButton label={t("Decline")} onClick={onDecline} danger>
              <PhoneOff />
            </CallButton>
            <CallButton label={t("Join")} onClick={onAccept} accept>
              {call.video ? <Video /> : <Phone />}
            </CallButton>
          </div>
        ) : (
          <div className="glass flex items-center gap-2 rounded-[34px] p-2.5">
            {call.video && (
              <CallButton
                label={t("Camera")}
                onClick={() => {
                  local?.getVideoTracks().forEach((t) => {
                    t.enabled = camOff;
                  });
                  setCamOff(!camOff);
                }}
                on={!camOff}
              >
                {camOff ? <VideoOff /> : <Video />}
              </CallButton>
            )}
            <CallButton
              label={muted ? t("Unmute") : t("Mute")}
              onClick={() => {
                local?.getAudioTracks().forEach((t) => {
                  t.enabled = muted;
                });
                setMuted(!muted);
              }}
              on={!muted}
            >
              {muted ? <MicOff /> : <Mic />}
            </CallButton>
            <CallButton label={t("Leave")} onClick={onLeave} danger>
              <PhoneOff />
            </CallButton>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function Tile({
  name,
  color,
  src,
  stream,
  video,
  mine,
  connecting,
}: {
  name: string;
  color?: string;
  src?: string | null;
  stream: MediaStream | null;
  video: boolean;
  mine?: boolean;
  connecting?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
    if (audio.current && !mine) audio.current.srcObject = stream;
  }, [stream, mine, video]);
  const showVideo = video && !!stream && stream.getVideoTracks().length > 0;
  return (
    <div className="glass relative grid aspect-[3/4] max-h-[40dvh] w-full place-items-center overflow-hidden rounded-3xl">
      {showVideo ? (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-cover ${mine ? "scale-x-[-1]" : ""}`}
        />
      ) : (
        <Avatar name={name} color={color} size={72} src={src} />
      )}
      {!mine && <audio ref={audio} autoPlay />}
      <span className="absolute bottom-2 left-2 rounded-full bg-black/45 px-2 py-0.5 text-[0.6875rem]">
        {connecting
          ? `${name.split(" ")[0]} · ${t("connecting…")}`
          : name.split(" ")[0]}
      </span>
    </div>
  );
}
