"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cameraProblem, canRecord, drawFrame, openCamera, pickFormat, publicSite, VIDEO_SECONDS, type Format } from "@/lib/camera";
import { BASE, PUBLIC_URL } from "@/lib/base";
import { bridge, sendFile } from "@/lib/native";
import { canShareFile, download, shareFile } from "@/lib/share";
import { buzz, sounds } from "@/lib/sound";
import { Button } from "./ui";

interface Props {
  name: string;
  colour: string;
  text: string;
  /** Called once, when the first video has been recorded. */
  onRecorded: () => void;
  /** [recorded] is true when there is at least one finished video. */
  onClose: (recorded: boolean) => void;
}

type Stage = "starting" | "ready" | "counting" | "recording" | "saving" | "review" | "problem";

interface Take {
  file: File;
  url: string;
}

export function DareCam({ name, colour, text, onRecorded, onClose }: Props) {
  const [stage, setStage] = useState<Stage>("starting");
  const [problem, setProblem] = useState("");
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [count, setCount] = useState(3);
  const [left, setLeft] = useState(VIDEO_SECONDS);
  const [take, setTake] = useState<Take | null>(null);
  const [silent, setSilent] = useState(false);
  const [note, setNote] = useState("");
  const [attempt, setAttempt] = useState(0);

  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const startedAt = useRef<number | null>(null);
  const counted = useRef(false);
  // This screen is only ever drawn in the browser.
  const site = bridge() && PUBLIC_URL ? PUBLIC_URL.replace(/^https?:\/\//, "").replace(/\/$/, "") : publicSite(window.location.hostname, BASE);
  const overlay = useRef({ name, colour, text, mirror: true, site });
  overlay.current = { name, colour, text, mirror: facing === "user", site };

  const live = stage !== "review" && stage !== "problem";

  // The camera is on only while there is something to film.
  useEffect(() => {
    if (!live) return;
    let gone = false;
    (async () => {
      if (!canRecord()) {
        setProblem(window.isSecureContext ? "This browser cannot record video. Open the game in Chrome or Safari." : cameraProblem(null, false));
        setStage("problem");
        return;
      }
      try {
        const opened = await openCamera(facing);
        if (gone) {
          opened.stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = opened.stream;
        setSilent(!opened.sound);
        const element = video.current!;
        element.srcObject = opened.stream;
        await element.play().catch(() => {});
        setStage((s) => (s === "starting" ? "ready" : s));
      } catch (error) {
        if (gone) return;
        setProblem(cameraProblem(error, window.isSecureContext));
        setStage("problem");
      }
    })();
    return () => {
      gone = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
    // [live] restarts the camera after a review; [attempt] after a problem.
  }, [facing, live, attempt]);

  useEffect(() => {
    if (!live) return;
    const element = canvas.current;
    if (!element) return;
    const small = ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4) <= 2;
    element.width = small ? 480 : 720;
    element.height = small ? 854 : 1280;
    const context = element.getContext("2d");
    if (!context) return;
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const elapsed = startedAt.current === null ? null : (performance.now() - startedAt.current) / 1000;
      drawFrame(context, video.current, element.width, element.height, { ...overlay.current, elapsed });
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [live]);

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") {
      setStage("saving");
      recorder.current.stop();
    }
  }, []);

  const begin = useCallback(() => {
    const element = canvas.current;
    const camera = stream.current;
    const format: Format | null = pickFormat((m) => MediaRecorder.isTypeSupported(m));
    if (!element || !camera || !format) {
      setProblem("This browser cannot record video. Open the game in Chrome or Safari.");
      setStage("problem");
      return;
    }
    const mixed = new MediaStream([...element.captureStream(30).getVideoTracks(), ...camera.getAudioTracks()]);
    const chunks: Blob[] = [];
    let machine: MediaRecorder;
    try {
      machine = new MediaRecorder(mixed, { mimeType: format.mime, videoBitsPerSecond: 2_500_000 });
      machine.ondataavailable = (event) => event.data.size && chunks.push(event.data);
      machine.onstop = () => {
        startedAt.current = null;
        mixed.getVideoTracks().forEach((t) => t.stop());
        // Nothing to keep when the screen was closed part way.
        if (recorder.current !== machine) return;
        recorder.current = null;
        const blob = new Blob(chunks, { type: format.mime.split(";")[0] });
        if (!blob.size) {
          setProblem("The video came out empty. Try again.");
          setStage("problem");
          return;
        }
        const file = new File([blob], `aurora-dare-${Date.now()}.${format.ext}`, { type: blob.type });
        setTake({ file, url: URL.createObjectURL(blob) });
        setStage("review");
        sounds.fanfare();
        if (!counted.current) {
          counted.current = true;
          onRecorded();
        }
      };
      machine.start(1000);
    } catch {
      setProblem("Recording did not start. Try again.");
      setStage("problem");
      return;
    }
    recorder.current = machine;
    startedAt.current = performance.now();
    setLeft(VIDEO_SECONDS);
    setStage("recording");
  }, [onRecorded]);

  useEffect(() => {
    if (stage !== "counting") return;
    sounds.count(count === 0);
    buzz(count === 0 ? 120 : 40);
    // The last beep finishes before the microphone starts.
    const timer = window.setTimeout(() => (count === 0 ? begin() : setCount(count - 1)), count === 0 ? 450 : 800);
    return () => window.clearTimeout(timer);
  }, [stage, count, begin]);

  useEffect(() => {
    if (stage !== "recording") return;
    const timer = window.setInterval(() => {
      const elapsed = (performance.now() - (startedAt.current ?? performance.now())) / 1000;
      setLeft(Math.max(0, Math.ceil(VIDEO_SECONDS - elapsed)));
      if (elapsed >= VIDEO_SECONDS) stop();
    }, 100);
    // Leaving the app freezes the picture, so the take ends there.
    const hidden = () => document.hidden && stop();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [stage, stop]);

  useEffect(
    () => () => {
      const machine = recorder.current;
      recorder.current = null;
      if (machine?.state === "recording") machine.stop();
    },
    [],
  );
  useEffect(() => {
    const url = take?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [take]);

  const words = `${name} took the dare on Aurora Dare #AuroraDare${site ? ` https://${site}` : ""}`;

  return (
    <div role="dialog" aria-modal="true" aria-label="Dare Cam" className="fixed inset-0 z-[45] flex flex-col bg-black">
      <div className="flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top)+10px)]">
        <p className="font-display text-xl uppercase">Dare Cam</p>
        <button type="button" className="quiet" onClick={() => onClose(counted.current)} data-testid="cam-close">
          Close
        </button>
      </div>

      <video ref={video} playsInline muted autoPlay aria-hidden className="pointer-events-none absolute h-px w-px opacity-0" />

      <div className="relative min-h-0 flex-1 p-3">
        {live && <canvas ref={canvas} className="mx-auto block h-full max-w-full rounded-3xl object-contain" aria-label="What the video will look like" />}
        {stage === "review" && take && (
          <video src={take.url} controls autoPlay loop playsInline className="mx-auto block h-full max-w-full rounded-3xl bg-black" data-testid="take" />
        )}
        {stage === "starting" && <p className="absolute inset-x-6 top-1/2 text-center font-display text-2xl uppercase">Opening the camera...</p>}
        {stage === "counting" && (
          <p key={count} className="pop pointer-events-none absolute inset-0 grid place-items-center font-display text-[9rem] text-gold" style={{ textShadow: "6px 6px 0 #FF2D55" }}>
            {count === 0 ? "GO" : count}
          </p>
        )}
        {stage === "problem" && (
          <div className="flex h-full flex-col items-center justify-center gap-5 text-center" data-testid="cam-problem">
            <p className="max-w-sm text-xl font-bold">{problem}</p>
            <Button
              tone="violet"
              onClick={() => {
                setStage("starting");
                setAttempt((a) => a + 1);
              }}
            >
              Try the camera again
            </Button>
            <p className="max-w-sm text-base font-bold text-mist">You can also film with your phone&apos;s own camera, then tap Close.</p>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
        {note && (
          <p role="status" className="text-center text-sm font-bold text-gold">
            {note}
          </p>
        )}
        {(stage === "ready" || stage === "starting") && (
          <>
            <p className="text-center text-sm font-bold text-mist">Only film people who said yes.{silent ? " The microphone is off, so there is no sound." : ""}</p>
            <div className="flex gap-3">
              <Button
                className="!min-h-[68px] flex-1 !bg-[#ff0f2f] text-2xl"
                quiet
                disabled={stage !== "ready"}
                onClick={() => {
                  setNote("");
                  setCount(3);
                  setStage("counting");
                }}
                data-testid="cam-record"
              >
                Record {VIDEO_SECONDS}s
              </Button>
              <Button tone="dark" className="!min-h-[68px] !text-sm" disabled={stage !== "ready"} onClick={() => {
                setStage("starting");
                setFacing(facing === "user" ? "environment" : "user");
              }}>
                Flip
              </Button>
            </div>
          </>
        )}
        {stage === "counting" && (
          <Button tone="dark" className="!min-h-[68px]" onClick={() => setStage("ready")}>
            Wait, cancel
          </Button>
        )}
        {(stage === "recording" || stage === "saving") && (
          <Button tone="dark" className="!min-h-[68px] text-xl" disabled={stage === "saving"} onClick={stop} data-testid="cam-stop">
            {stage === "saving" ? "Saving..." : `Stop (${left}s left)`}
          </Button>
        )}
        {stage === "review" && take && (
          <>
            {(canShareFile(take.file) || bridge()) && (
              <Button
                tone="pink"
                className="!min-h-[64px] text-xl"
                onClick={async () => {
                  const result = bridge() ? await sendFile(take.file, "share", words) : await shareFile(take.file, words);
                  if (result === "error" || result === "failed") setNote("Sharing did not open. Download the video, then post it.");
                }}
                data-testid="cam-share"
              >
                Share to TikTok or Status
              </Button>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Button
                tone="violet"
                className="!text-base"
                onClick={async () => {
                  if (bridge()) {
                    setNote((await sendFile(take.file, "save", words)) === "saved" ? "Saved to your gallery. Post it from TikTok or WhatsApp." : "Saving did not work. Try Share instead.");
                    return;
                  }
                  download(take.file, take.file.name);
                  setNote("Saved to your downloads. Post it from TikTok or WhatsApp.");
                }}
                data-testid="cam-download"
              >
                Download
              </Button>
              <Button
                tone="dark"
                className="!text-base"
                onClick={() => {
                  setTake(null);
                  setNote("");
                  setStage("starting");
                }}
                data-testid="cam-again"
              >
                Record again
              </Button>
            </div>
            <Button tone="green" onClick={() => onClose(true)} data-testid="cam-done">
              Done, back to the game
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
