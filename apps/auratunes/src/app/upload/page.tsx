import { UploadCloud } from "lucide-react";
import { SectionHeader } from "@/components/discover/TrackGrid";

export const metadata = { title: "Upload Track · AuraTunes" };

export default function UploadPage() {
  return (
    <>
      <SectionHeader title="Upload Track" sub="Sell licences, collect Aura tips and reach new listeners" />
      <div className="glass group grid place-items-center gap-4 rounded-[32px] border-dashed px-6 py-20 text-center transition hover:border-gold/40">
        <div className="aura-gradient grid size-16 place-items-center rounded-2xl text-black shadow-[0_0_40px_-6px_rgba(245,158,11,0.8)] transition-transform duration-500 group-hover:-translate-y-1 group-hover:scale-105">
          <UploadCloud className="size-8" />
        </div>
        <div>
          <p className="text-lg font-bold tracking-tight">Drag & drop your WAV or MP3</p>
          <p className="mt-1 text-sm text-white/45">Uploads open in the next release, together with sign-in and payouts.</p>
        </div>
        <button type="button" disabled className="glass cursor-not-allowed rounded-xl px-5 py-2.5 text-sm font-semibold text-white/50">
          Coming soon
        </button>
      </div>
    </>
  );
}
