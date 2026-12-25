// The phone's photos and videos, shown inside the Android app (so sending one never opens the phone's file manager).
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Play } from "lucide-react";
import { useApp } from "../lib/ctx";
import { Button, Sheet, Spinner } from "./ui";
import { t } from "../lib/i18n";

interface Native {
  access(): "all" | "some" | "none";
  request(): void;
  settings(): void;
  list(offset: number, limit: number): string;
}
interface Item {
  id: number;
  video: boolean;
  mime: string;
  name: string;
  size: number;
  seconds?: number;
}

const bridge = () => (window as { AuroraGalleryNative?: Native }).AuroraGalleryNative;
export const hasGallery = () => !!bridge();

const PAGE = 90;
const url = (kind: "thumb" | "file", i: Item) => `/chat/_media/${kind}/${i.video ? "v" : "i"}/${i.id}`;

export function GallerySheet({ open, onClose, onPick, maxBytes }: { open: boolean; onClose(): void; onPick(f: File): void; maxBytes: number }) {
  const { toast } = useApp();
  const [access, setAccess] = useState<"all" | "some" | "none">("none");
  const [items, setItems] = useState<Item[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [asked, setAsked] = useState(false);
  const camera = useRef<HTMLInputElement>(null);

  const load = useCallback((from: number) => {
    const native = bridge();
    if (!native) return;
    const now = native.access();
    setAccess(now);
    const next = now === "none" ? [] : (JSON.parse(native.list(from, PAGE)) as Item[]);
    setItems((list) => (from ? [...list, ...next] : next));
    setMore(next.length === PAGE);
  }, []);

  useEffect(() => {
    if (!open) return;
    setAsked(false);
    const w = window as { __nuronGallery?: () => void };
    w.__nuronGallery = () => {
      setAsked(true);
      load(0);
    };
    load(0);
    if (bridge()?.access() === "none") bridge()?.request();
    return () => {
      delete w.__nuronGallery;
    };
  }, [open, load]);

  const choose = async (i: Item) => {
    if (i.size > maxBytes) return toast(t("Files up to 50 MB"));
    setBusy(i.id);
    try {
      const res = await fetch(url("file", i));
      if (!res.ok) throw new Error();
      onPick(new File([await res.blob()], i.name || `nuron-${i.id}`, { type: i.mime }));
      onClose();
    } catch {
      toast(t("Couldn't open that file."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("Photos and videos")}>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) {
            onPick(f);
            onClose();
          }
        }}
      />
      {access === "none" ? (
        <div className="space-y-3 text-center">
          <p className="text-sm text-white/70">{t("Allow Nuron to see your photos and videos to send them.")}</p>
          <Button className="w-full" onClick={() => bridge()?.request()}>{t("Allow access")}</Button>
          {asked && (
            <button className="text-sm text-gold-glow" onClick={() => bridge()?.settings()}>
              {t("Open phone settings")}
            </button>
          )}
          <button className="block w-full text-sm text-white/55" onClick={() => camera.current?.click()}>{t("Take a photo")}</button>
        </div>
      ) : (
        <>
          {access === "some" && (
            <button className="mb-2 w-full text-sm text-gold-glow" onClick={() => bridge()?.request()}>
              {t("Choose more photos")}
            </button>
          )}
          <div
            className="grid max-h-[60dvh] grid-cols-3 gap-1 overflow-y-auto no-scrollbar"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (more && el.scrollHeight - el.scrollTop - el.clientHeight < 300) {
                setMore(false);
                load(items.length);
              }
            }}
          >
            <button onClick={() => camera.current?.click()} className="glass-soft grid aspect-square place-items-center rounded-xl" aria-label={t("Take a photo")}>
              <Camera size={26} />
            </button>
            {items.map((i) => (
              <button key={`${i.video}-${i.id}`} onClick={() => busy === null && void choose(i)} className="relative aspect-square overflow-hidden rounded-xl bg-white/5" aria-label={i.name}>
                <img src={url("thumb", i)} alt="" loading="lazy" className="h-full w-full object-cover" />
                {i.video && (
                  <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[0.625rem]">
                    <Play size={10} />
                    {i.seconds ? `${Math.floor(i.seconds / 60)}:${String(i.seconds % 60).padStart(2, "0")}` : ""}
                  </span>
                )}
                {busy === i.id && (
                  <span className="absolute inset-0 grid place-items-center bg-black/50">
                    <Spinner size={20} />
                  </span>
                )}
              </button>
            ))}
          </div>
          {!items.length && <p className="py-4 text-center text-sm text-white/45">{t("No photos or videos yet.")}</p>}
        </>
      )}
    </Sheet>
  );
}
