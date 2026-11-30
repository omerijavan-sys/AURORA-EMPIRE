import Link from "next/link";
import { FloatingHearts, Seal, Smudges } from "@/components/art";
import { CreateForm } from "@/components/create-form";
import { Home } from "@/components/home";

const STEPS = [
  ["Make your link", "Pick a name. No password, no phone number."],
  ["Post it", "Share your card on WhatsApp Status, TikTok or your Instagram bio."],
  ["Open the notes", "Notes arrive sealed. Every 3 friends who join with your link open one."],
];

export default function Page() {
  return (
    <>
      <FloatingHearts />
      <Home
        visitor={
          <div className="space-y-6">
            <div className="pt-2">
              <h1 className="font-display text-[56px] leading-[1.08]">Who has a crush on you?</h1>
              <p className="mt-3 text-lg text-mist">
                Make your link, post it, and read what people are too shy to say to your face.
              </p>
            </div>
            <CreateForm />

            <figure className="relative mx-2 -rotate-2">
              <div className="note pb-8">
                <Smudges lines={3} />
                <p className="mt-4 text-sm font-bold">
                  Hints: starts with “M”, from Kisumu, “I watch your Status every day”
                </p>
              </div>
              <Seal className="absolute -bottom-6 -right-2 h-20 w-20 rotate-12" />
              <figcaption className="mt-2 inline-block rounded-full bg-neon px-3 py-1 text-xs font-extrabold text-night">
                Example of a sealed note
              </figcaption>
            </figure>

            <section aria-label="How it works" className="pt-2">
              <h2 className="mb-3 font-display text-2xl">How it works</h2>
              <ol className="space-y-3">
                {STEPS.map(([name, text], i) => (
                  <li key={name} className="flex gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet font-display text-lg">
                      {i + 1}
                    </span>
                    <span>
                      <strong className="block">{name}</strong>
                      <span className="text-mist">{text}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mt-4">
                <Link href="/demo" prefetch={false} className="btn-ghost w-full">
                  Try an example inbox
                </Link>
              </p>
            </section>
          </div>
        }
      />
    </>
  );
}
