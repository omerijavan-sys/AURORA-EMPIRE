// Your code: others scan it (or open the link) to start a chat with you.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useApp } from "../lib/ctx";
import { Button, Sheet } from "./ui";
import { t } from "../lib/i18n";

export const addLink = (username: string) => `https://auroraprime.co.ke/chat/?u=${encodeURIComponent(username)}`;

export function QrSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const { me, toast } = useApp();
  const [img, setImg] = useState("");
  useEffect(() => {
    if (open && me.username) void QRCode.toDataURL(addLink(me.username), { width: 440, margin: 2 }).then(setImg);
  }, [open, me.username]);
  return (
    <Sheet open={open} onClose={onClose} title={t("My QR code")}>
      {me.username ? (
        <div className="space-y-3 text-center">
          {img && <img src={img} alt={t("QR code")} className="mx-auto w-56 rounded-2xl" />}
          <p className="text-gold-glow">@{me.username}</p>
          <p className="text-[0.8125rem] text-white/55">{t("Scan with any phone camera to chat with you on Nuron.")}</p>
          <Button className="w-full" onClick={() => void navigator.clipboard.writeText(addLink(me.username!)).then(() => toast(t("Link copied")))}>{t("Copy link")}</Button>
        </div>
      ) : (
        <p className="text-center text-sm text-white/55">{t("Choose a @username on Primegram first.")}</p>
      )}
    </Sheet>
  );
}
