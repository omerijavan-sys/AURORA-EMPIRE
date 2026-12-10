// One-to-one voice and video calls over WebRTC. Signalling goes through the ac_call_signals table.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Mic, MicOff, MonitorUp, Phone, PhoneOff, SwitchCamera, Video, VideoOff, Volume2, VolumeX } from "lucide-react";
import { backend } from "../lib/backend";
import { chatFace, type AppCtx, type AppState } from "../lib/ctx";
import type { Conversation, Profile, Signal } from "../lib/types";
import { clock } from "../lib/util";
import { Avatar, SOFT, SPRING } from "./ui";
import { useGroupCall } from "./GroupCall";

const RING_FOR = 35e3;

interface LiveCall {
  id: string;
  convId: string;
  peer: Profile;
  video: boolean;
  dir: "in" | "out";
  phase: "ringing" | "connecting" | "active" | "ended";
  startedAt?: number;
  note?: string;
}

export function CallProvider({ base, children }: { base: AppState; children: (ctx: AppCtx) => ReactNode }) {
  const [call, setCall] = useState<LiveCall | null>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const callRef = useRef<LiveCall | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const queued = useRef<RTCIceCandidateInit[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const tone = useRef<{ stop(): void } | null>(null);
  callRef.current = call;
  const me = base.me;
  const group = useGroupCall(base);
  const groupRef = useRef(group);
  groupRef.current = group;

  const findConv = useCallback((id: string) => base.convs.find((c) => c.id === id), [base.convs]);

  const signal = useCallback(
    (type: string, payload: Record<string, unknown> = {}) => {
      const c = callRef.current;
      if (!c) return Promise.resolve();
      return backend
        .sendSignal({ call_id: c.id, conversation_id: c.convId, from_user: me.id, to_user: c.peer.id, type, payload })
        .catch(console.error);
    },
    [me.id],
  );

  const finish = useCallback(
    (note: string) => {
      clearTimeout(timer.current);
      tone.current?.stop();
      tone.current = null;
      pc.current?.close();
      pc.current = null;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
      queued.current = [];
      setLocal(null);
      setRemote(null);
      setCall((c) => c && { ...c, phase: "ended", note });
      setTimeout(() => {
        setCall((c) => (c?.phase === "ended" ? null : c));
        base.refreshCalls();
      }, 1400);
    },
    [base],
  );

  const getMedia = useCallback(
    async (video: boolean) => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: video ? { facingMode: "user", width: { ideal: 1280 } } : false,
        });
        stream.current = s;
        setLocal(s);
        return s;
      } catch {
        base.toast(video ? "Camera/microphone permission needed" : "Microphone permission needed");
        return null;
      }
    },
    [base],
  );

  const ice = useRef<RTCIceServer[]>([{ urls: "stun:stun.l.google.com:19302" }]);
  useEffect(() => {
    backend.iceServers().then((s) => { ice.current = s; }).catch(() => undefined);
  }, []);

  const connect = useCallback(
    (s: MediaStream | null) => {
      const p = new RTCPeerConnection({ iceServers: ice.current });
      s?.getTracks().forEach((t) => p.addTrack(t, s));
      p.onicecandidate = (e) => {
        if (e.candidate) void signal("ice", { candidate: e.candidate.toJSON() });
      };
      p.ontrack = (e) => setRemote(e.streams[0] ?? new MediaStream([e.track]));
      p.onconnectionstatechange = () => {
        if (p.connectionState === "connected") setCall((c) => c && { ...c, phase: "active", startedAt: c.startedAt ?? Date.now() });
        if (p.connectionState === "failed") {
          void signal("hangup");
          finish("Connection failed");
        }
      };
      pc.current = p;
      return p;
    },
    [signal, finish],
  );

  const flushIce = async () => {
    for (const c of queued.current) await pc.current?.addIceCandidate(c).catch(() => undefined);
    queued.current = [];
  };

  const startCall = useCallback(
    async (conv: Conversation, video: boolean) => {
      if (callRef.current || group.active) return;
      if (conv.is_group) return group.start(conv, video);
      const peer = chatFace(conv, me.id).other;
      if (!peer) return;
      const s = await getMedia(video);
      if (!s) return;
      const row = await backend.startCall(conv.id, peer.id, video).catch((e: Error) => {
        base.toast(e.message);
        return null;
      });
      if (!row) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      const c: LiveCall = { id: row.id, convId: conv.id, peer, video, dir: "out", phase: "ringing" };
      callRef.current = c;
      setCall(c);
      tone.current = ringtone("out");
      await signal("ring", { video });
      timer.current = window.setTimeout(() => {
        if (callRef.current?.phase === "ringing") {
          void signal("hangup");
          void backend.updateCall(row.id, { status: "missed", ended_at: new Date().toISOString() });
          finish("No answer");
        }
      }, RING_FOR);
    },
    [base, me.id, getMedia, signal, finish, group],
  );

  const accept = useCallback(async () => {
    const c = callRef.current;
    if (!c) return;
    tone.current?.stop();
    clearTimeout(timer.current);
    const s = await getMedia(c.video);
    connect(s);
    setCall({ ...c, phase: "connecting" });
    void backend.updateCall(c.id, { status: "active", answered_at: new Date().toISOString() });
    await signal("accept");
  }, [getMedia, connect, signal]);

  const decline = useCallback(() => {
    const c = callRef.current;
    if (!c) return;
    void signal("decline");
    void backend.updateCall(c.id, { status: "declined", ended_at: new Date().toISOString() });
    finish("Declined");
  }, [signal, finish]);

  const hangup = useCallback(() => {
    const c = callRef.current;
    if (!c) return;
    void signal("hangup");
    void backend.updateCall(
      c.id,
      c.phase === "ringing" && c.dir === "out"
        ? { status: "missed", ended_at: new Date().toISOString() }
        : { status: "ended", ended_at: new Date().toISOString() },
    );
    finish("Call ended");
  }, [signal, finish]);

  useEffect(
    () =>
      backend.onSignal(async (s: Signal) => {
        if (await groupRef.current.handle(s, !!callRef.current)) return;
        const c = callRef.current;
        if (s.type === "ring" && groupRef.current.active) {
          void backend.sendSignal({ ...s, id: undefined, created_at: undefined, from_user: me.id, to_user: s.from_user, type: "busy", payload: {} });
          return;
        }
        if (s.type === "ring") {
          if (c) {
            void backend.sendSignal({ ...s, id: undefined, created_at: undefined, from_user: me.id, to_user: s.from_user, type: "busy", payload: {} });
            return;
          }
          const peer = findConv(s.conversation_id)?.members.find((m) => m.user_id === s.from_user)?.profile;
          if (!peer) return;
          const next: LiveCall = { id: s.call_id, convId: s.conversation_id, peer, video: !!s.payload.video, dir: "in", phase: "ringing" };
          callRef.current = next;
          setCall(next);
          tone.current = ringtone("in");
          timer.current = window.setTimeout(() => {
            if (callRef.current?.phase === "ringing") finish("Missed call");
          }, RING_FOR);
          return;
        }
        if (!c || s.call_id !== c.id) return;
        switch (s.type) {
          case "accept": {
            tone.current?.stop();
            clearTimeout(timer.current);
            setCall({ ...c, phase: "connecting" });
            const p = connect(stream.current);
            const offer = await p.createOffer();
            await p.setLocalDescription(offer);
            void signal("offer", { sdp: offer });
            break;
          }
          case "offer": {
            const p = pc.current ?? connect(stream.current);
            await p.setRemoteDescription(s.payload.sdp as RTCSessionDescriptionInit);
            await flushIce();
            const answer = await p.createAnswer();
            await p.setLocalDescription(answer);
            void signal("answer", { sdp: answer });
            break;
          }
          case "answer":
            await pc.current?.setRemoteDescription(s.payload.sdp as RTCSessionDescriptionInit);
            await flushIce();
            break;
          case "ice": {
            const cand = s.payload.candidate as RTCIceCandidateInit;
            if (pc.current?.remoteDescription) await pc.current.addIceCandidate(cand).catch(() => undefined);
            else queued.current.push(cand);
            break;
          }
          case "decline":
            void backend.updateCall(c.id, { status: "declined", ended_at: new Date().toISOString() });
            finish("Declined");
            break;
          case "busy":
            finish("User is on another call");
            break;
          case "hangup":
            finish(c.phase === "ringing" && c.dir === "in" ? "Missed call" : "Call ended");
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me.id, findConv, connect, signal, finish],
  );

  const ctx = useMemo(() => ({ ...base, startCall }), [base, startCall]);
  return (
    <>
      {children(ctx)}
      {group.screen}
      <AnimatePresence>
        {call && (
          <CallScreen
            call={call}
            local={local}
            remote={remote}
            onAccept={accept}
            onDecline={decline}
            onHangup={hangup}
            swapStream={(s) => {
              stream.current = s;
              setLocal(s);
            }}
            pc={pc}
          />
        )}
      </AnimatePresence>
    </>
  );
}

function CallScreen({
  call, local, remote, onAccept, onDecline, onHangup, swapStream, pc,
}: {
  call: LiveCall; local: MediaStream | null; remote: MediaStream | null;
  onAccept(): void; onDecline(): void; onHangup(): void; swapStream(s: MediaStream): void; pc: MutableRefObject<RTCPeerConnection | null>;
}) {
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const [camOff, setCamOff] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [, tick] = useState(0);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);
  const localVideo = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (remoteVideo.current) remoteVideo.current.srcObject = remote;
    if (remoteAudio.current) remoteAudio.current.srcObject = remote;
  }, [remote]);
  useEffect(() => {
    if (localVideo.current) localVideo.current.srcObject = local;
  }, [local, camOff]);
  useEffect(() => {
    if (remoteAudio.current) remoteAudio.current.volume = speaker ? 1 : 0.35;
  }, [speaker]);

  const toggleMute = () => {
    local?.getAudioTracks().forEach((t) => { t.enabled = muted; });
    setMuted(!muted);
  };
  const toggleCam = () => {
    local?.getVideoTracks().forEach((t) => { t.enabled = camOff; });
    setCamOff(!camOff);
  };
  const flip = async () => {
    const next = facing === "user" ? "environment" : "user";
    try {
      const track = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } })).getVideoTracks()[0];
      await pc.current?.getSenders().find((s) => s.track?.kind === "video")?.replaceTrack(track);
      local?.getVideoTracks().forEach((t) => {
        t.stop();
        local.removeTrack(t);
      });
      swapStream(new MediaStream([...(local?.getAudioTracks() ?? []), track]));
      setFacing(next);
    } catch { /* no second camera */ }
  };

  // Screen sharing swaps the camera track for the screen, and back when sharing stops.
  const [sharing, setSharing] = useState(false);
  const canShare = call.video && typeof navigator.mediaDevices?.getDisplayMedia === "function";
  const swapVideo = async (track: MediaStreamTrack) => {
    await pc.current?.getSenders().find((s) => s.track?.kind === "video")?.replaceTrack(track);
    local?.getVideoTracks().forEach((t) => {
      t.stop();
      local.removeTrack(t);
    });
    swapStream(new MediaStream([...(local?.getAudioTracks() ?? []), track]));
  };
  const backToCamera = async () => {
    setSharing(false);
    try {
      await swapVideo((await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } })).getVideoTracks()[0]);
    } catch { /* camera gone */ }
  };
  const toggleShare = async () => {
    if (sharing) return backToCamera();
    try {
      const screen = (await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })).getVideoTracks()[0];
      screen.addEventListener("ended", () => void backToCamera());
      await swapVideo(screen);
      setSharing(true);
      setCamOff(false);
    } catch { /* cancelled */ }
  };

  const line =
    call.phase === "ended"
      ? (call.note ?? "Call ended")
      : call.phase === "active"
        ? clock((Date.now() - (call.startedAt ?? Date.now())) / 1000)
        : call.phase === "connecting"
          ? "Connecting…"
          : call.dir === "in"
            ? `Incoming ${call.video ? "video" : "voice"} call`
            : "Ringing…";
  const showVideo = call.video && remote && remote.getVideoTracks().length > 0;

  return (
    <motion.div
      className="fixed inset-0 z-[70] overflow-hidden bg-obsidian"
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={SOFT}
    >
      {showVideo ? (
        <video ref={remoteVideo} autoPlay playsInline className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div
          className="absolute inset-0"
          style={{ background: `radial-gradient(circle at 50% 35%, ${call.peer.accent_color}66 0%, #0a0b12 55%, #050609 100%)` }}
        />
      )}
      <audio ref={remoteAudio} autoPlay />
      <div className="relative flex h-full flex-col items-center justify-between px-6 pb-[calc(env(safe-area-inset-bottom)+2.5rem)] pt-[calc(env(safe-area-inset-top)+4rem)]">
        <div className="flex flex-col items-center text-center">
          {!showVideo && (
            <div className="relative mb-6">
              {call.phase === "ringing" &&
                [0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    className="absolute inset-0 rounded-full border border-crimson/60"
                    animate={{ scale: [1, 1.9], opacity: [0.7, 0] }}
                    transition={{ duration: 2.2, repeat: Infinity, delay: i * 0.7 }}
                  />
                ))}
              <Avatar name={call.peer.display_name} color={call.peer.accent_color} size={120} src={call.peer.avatar_url} />
            </div>
          )}
          <div className={showVideo ? "glass rounded-full px-5 py-2" : ""}>
            <h2 className="text-[28px] font-semibold tracking-tight drop-shadow-lg">{call.peer.display_name}</h2>
            <p className={`mt-1 text-sm ${call.phase === "active" ? "font-mono text-gold-glow" : "text-white/60"}`}>{line}</p>
          </div>
        </div>
        {call.video && local && !camOff && (
          <motion.div drag dragMomentum={false} className="glass absolute bottom-40 right-4 h-44 w-28 overflow-hidden rounded-3xl">
            <video ref={localVideo} autoPlay playsInline muted className={`h-full w-full object-cover ${facing === "user" ? "scale-x-[-1]" : ""}`} />
          </motion.div>
        )}
        {call.dir === "in" && call.phase === "ringing" ? (
          <div className="flex w-full max-w-xs justify-between">
            <CallButton label="Decline" onClick={onDecline} danger>
              <PhoneOff />
            </CallButton>
            <CallButton label="Accept" onClick={onAccept} accept>
              {call.video ? <Video /> : <Phone />}
            </CallButton>
          </div>
        ) : (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={SPRING}
            className="glass flex max-w-full items-center gap-2 rounded-[34px] p-2.5"
          >
            <CallButton label={speaker ? "Speaker on" : "Speaker off"} onClick={() => setSpeaker(!speaker)} on={speaker}>
              {speaker ? <Volume2 /> : <VolumeX />}
            </CallButton>
            {call.video && (
              <CallButton label="Camera" onClick={toggleCam} on={!camOff}>
                {camOff ? <VideoOff /> : <Video />}
              </CallButton>
            )}
            {call.video && !sharing && (
              <CallButton label="Flip camera" onClick={flip}>
                <SwitchCamera />
              </CallButton>
            )}
            {canShare && (
              <CallButton label={sharing ? "Stop sharing screen" : "Share screen"} onClick={() => void toggleShare()} on={sharing}>
                <MonitorUp />
              </CallButton>
            )}
            <CallButton label={muted ? "Unmute" : "Mute"} onClick={toggleMute} on={!muted}>
              {muted ? <MicOff /> : <Mic />}
            </CallButton>
            <CallButton label="End call" onClick={onHangup} danger>
              <PhoneOff />
            </CallButton>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}

export function CallButton({
  children, label, onClick, danger, accept, on,
}: { children: ReactNode; label: string; onClick(): void; danger?: boolean; accept?: boolean; on?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <motion.button
        whileTap={{ scale: 0.86 }}
        onClick={onClick}
        aria-label={label}
        animate={accept ? { y: [0, -6, 0] } : undefined}
        transition={accept ? { duration: 1.2, repeat: Infinity } : SPRING}
        className={`grid h-14 w-14 place-items-center rounded-full ${
          danger
            ? "bg-gradient-to-b from-[#ff5a70] to-[#b81f38] shadow-[0_0_24px_rgba(224,53,75,.75),inset_0_1px_0_rgba(255,255,255,.4)]"
            : accept
              ? "bg-gradient-to-b from-emerald-400 to-emerald-600 shadow-[0_0_24px_rgba(52,211,153,.7),inset_0_1px_0_rgba(255,255,255,.4)]"
              : on === false
                ? "bg-white text-obsidian"
                : "glass-soft"
        }`}
      >
        {children}
      </motion.button>
      <span className="text-[10px] text-white/50">{label}</span>
    </div>
  );
}

/** A two-tone ring made with Web Audio, so there's no sound file to load. */
export function ringtone(dir: "in" | "out"): { stop(): void } {
  try {
    const ac = new AudioContext();
    const gain = ac.createGain();
    gain.gain.value = 0;
    gain.connect(ac.destination);
    const a = ac.createOscillator();
    const b = ac.createOscillator();
    a.frequency.value = dir === "in" ? 660 : 440;
    b.frequency.value = dir === "in" ? 880 : 480;
    a.connect(gain);
    b.connect(gain);
    a.start();
    b.start();
    let on = false;
    const t = setInterval(() => {
      on = !on;
      gain.gain.setTargetAtTime(on ? 0.05 : 0, ac.currentTime, 0.02);
    }, dir === "in" ? 500 : 1500);
    let stopped = false;
    return {
      stop: () => {
        if (stopped) return;
        stopped = true;
        clearInterval(t);
        try {
          a.stop();
          b.stop();
        } catch { /* already stopped */ }
        if (ac.state !== "closed") void ac.close();
      },
    };
  } catch {
    return { stop: () => undefined };
  }
}
