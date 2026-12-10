"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

/**
 * The only place user code is allowed to run.
 *
 * sandbox="allow-scripts …" WITHOUT allow-same-origin gives the frame an opaque ("null") origin, so code inside can't
 * read this app's localStorage/IndexedDB/cookies, can't touch window.parent's DOM, and its requests to /api carry
 * Origin: null (no credentials). It also can't navigate the top window. Do not add allow-same-origin or
 * allow-top-navigation*: together with allow-scripts that would let any published app escape the sandbox.
 */
export const SANDBOX = "allow-scripts allow-modals allow-forms allow-popups allow-pointer-lock allow-downloads";

export type FrameMessage =
  | { type: "console"; level: "log" | "info" | "warn" | "error" | "debug"; text: string }
  | { type: "result"; text: string }
  | { type: "status"; text: string }
  | { type: "clear" }
  | { type: "done" };

export interface SandboxHandle {
  evaluate(code: string): void;
}

interface Props {
  html: string;
  title: string;
  onMessage?: (m: FrameMessage) => void;
  className?: string;
}

const LEVELS = new Set(["log", "info", "warn", "error", "debug"]);

/** Messages come from untrusted code: keep only known shapes, plain strings, bounded length. */
function clean(data: unknown): FrameMessage | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.cf !== 1 || typeof d.type !== "string") return null;
  const text = typeof d.text === "string" ? d.text.slice(0, 10_000) : "";
  switch (d.type) {
    case "console":
      return { type: "console", level: (LEVELS.has(String(d.level)) ? d.level : "log") as "log", text };
    case "result":
      return { type: "result", text };
    case "status":
      return { type: "status", text: text.slice(0, 200) };
    case "clear":
      return { type: "clear" };
    case "done":
      return { type: "done" };
    default:
      return null;
  }
}

export const SandboxFrame = forwardRef<SandboxHandle, Props>(function SandboxFrame({ html, title, onMessage, className }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = clean(e.data);
      if (m) handler.current?.(m);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);

  useImperativeHandle(ref, () => ({
    evaluate(code: string) {
      // The frame's origin is opaque, so "*" is the only target that reaches it; the payload is code the user typed.
      frame.current?.contentWindow?.postMessage({ cf: 1, type: "eval", code }, "*");
    },
  }));

  return (
    <iframe
      ref={frame}
      title={title}
      srcDoc={html}
      sandbox={SANDBOX}
      allow="fullscreen; clipboard-write; gamepad"
      referrerPolicy="no-referrer"
      className={className ?? "h-full w-full border-0 bg-white"}
    />
  );
});
