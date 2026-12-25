// Your code for others to scan, and a scanner for theirs.
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { useApp } from "../lib/ctx";
import { backend } from "../lib/backend";
import { Button, Sheet } from "./ui";
import { t } from "../lib/i18n";

export const addLink = (username: string) => `https://auroraprime.co.ke/chat/?u=${encodeURIComponent(username)}`;

/** The @username in a scanned code, when it's one of ours. */
export function scannedName(text: string): string | null {
  try {
    const u = new URL(text);
    if (!["auroraprime.co.ke", "www.auroraprime.co.ke"].includes(u.hostname) || !u.pathname.startsWith("/chat")) return null;
    return u.searchParams.get("u");
  } catch {
    return null;
  }
}

type Tab = "mine" | "scan";

export function QrSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const { me, toast, openChat, refresh } = useApp();
  const [tab, setTab] = useState<Tab>("mine");
  const [img, setImg] = useState("");
  useEffect(() => {
    if (open) setTab("mine");
  }, [open]);
  useEffect(() => {
    if (open && me.username) void QRCode.toDataURL(addLink(me.username), { width: 440, margin: 2 }).then(setImg);
  }, [open, me.username]);

  const copy = (link: string) => void navigator.clipboard.writeText(link).then(() => toast(t("Link copied")));
  const share = () => {
    const link = addLink(me.username!);
    const native = (window as { AuroraFilesNative?: { share?(text: string): void } }).AuroraFilesNative;
    if (native?.share) native.share(link);
    else if (navigator.share) void navigator.share({ url: link }).catch(() => undefined);
    else copy(link);
  };

  const found = async (name: string) => {
    try {
      const who = (await backend.findPeople(name)).find((p) => p.username?.toLowerCase() === name.toLowerCase());
      if (!who) return toast(t("No one found on Primegram."));
      const id = await backend.startDirect(who.id);
      refresh();
      onClose();
      openChat(id);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("QR code")}>
      <div className="mb-3 flex justify-center gap-2" role="tablist">
        {([["mine", t("My code")], ["scan", t("Scan a code")]] as [Tab, string][]).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-full px-4 py-1.5 text-sm ${tab === id ? "bg-crimson font-semibold" : "glass-soft text-white/60"}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === "scan" ? (
        open && <Scanner onName={(n) => void found(n)} />
      ) : me.username ? (
        <div className="space-y-3 text-center">
          {img && <img src={img} alt={t("QR code")} className="mx-auto w-56 rounded-2xl" />}
          <p className="text-gold-glow">@{me.username}</p>
          <p className="text-[0.8125rem] text-white/55">{t("Scan with any phone camera to chat with you on Nuron.")}</p>
          <Button className="w-full" onClick={share}>{t("Share my account")}</Button>
          <button className="text-sm text-white/55" onClick={() => copy(addLink(me.username!))}>{t("Copy link")}</button>
        </div>
      ) : (
        <p className="text-center text-sm text-white/55">{t("Choose a @username on Primegram first.")}</p>
      )}
    </Sheet>
  );
}

function Scanner({ onName }: { onName(name: string): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState("");
  const done = useRef(onName);
  done.current = onName;
  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const look = () => {
      const v = video.current;
      if (stopped || !v) return;
      if (v.videoWidth) {
        canvas.width = 480;
        canvas.height = Math.round((480 * v.videoHeight) / v.videoWidth);
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (code?.data) {
          const name = scannedName(code.data);
          if (name) return done.current(name);
          setProblem(t("That isn't a Nuron code."));
        }
      }
      timer = window.setTimeout(look, 200);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((x) => x.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
          look();
        }
      })
      .catch(() => setProblem(t("Allow the camera to scan a code.")));
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((x) => x.stop());
    };
  }, []);
  return (
    <div className="space-y-2 text-center">
      <video ref={video} muted playsInline className="mx-auto aspect-square w-64 rounded-2xl bg-black object-cover" />
      <p className="text-[0.8125rem] text-white/55">{problem || t("Point the camera at someone's Nuron code.")}</p>
    </div>
  );
}
