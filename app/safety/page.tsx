import type { Metadata } from "next";

export const metadata: Metadata = { title: "Rules, privacy and help" };

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="panel scroll-mt-4">
      <h2 className="mb-2 font-display text-2xl">{title}</h2>
      <div className="space-y-2 text-mist [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-white">{children}</div>
    </section>
  );
}

/** Set before going public, so people can ask for things to be removed. */
const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="title">Rules, privacy and help</h1>
        <p className="mt-1 text-lg">For fun only, 18+, be kind.</p>
      </div>

      <Section title="The rules">
        <ul>
          <li>You must be 18 or older.</li>
          <li>No bullying, insults, hate or tribal talk.</li>
          <li>Nothing sexual and no threats.</li>
          <li>No phone numbers, handles, links, room or house numbers.</li>
          <li>Never pretend to be someone else, and never name other people on the wall.</li>
          <li>"No" and silence are answers. Don't keep writing to someone who isn't interested.</li>
        </ul>
      </Section>

      <Section title="How we keep it kind">
        <p>
          A filter checks every note, name and wall post in English, Swahili and Sheng. A filter misses things, so every
          note has <strong>Report</strong> and <strong>Block</strong>, and wall posts are reviewed by a person before they
          appear.
        </p>
        <p>
          A blocked sender can't reach you from that phone. Someone determined could try from another one: pause your link
          at any time from your inbox.
        </p>
        <p>
          If a note threatens you or you feel unsafe, report it, keep a screenshot and go to the police (999 or 112).
        </p>
      </Section>

      <Section title="What senders and owners see">
        <ul>
          <li>
            A note is <strong>anonymous to its reader</strong> unless the sender chooses to add a name or hints.
          </li>
          <li>Opening a note shows only what the sender typed. There is no way to buy or trick out an identity.</li>
          <li>Link views are a count. We don't tell you who looked.</li>
          <li>Anonymous does not mean above the law: records may be handed over if a lawful order requires it.</li>
        </ul>
      </Section>

      <Section title="What we store">
        <ul>
          <li>Your link name, and your town if you pick one.</li>
          <li>Notes, with whatever name and hints the sender added.</li>
          <li>A random code for each phone, to count invites once and to make blocking work.</li>
          <li>A scrambled network fingerprint, to slow spam. We don't store raw network addresses.</li>
          <li>Wall posts and reports you send.</li>
          <li>A random code in your browser to count visitors once a day. It isn't linked to your link or notes.</li>
          <li>No phone numbers, contacts, passwords or location tracking.</li>
        </ul>
        <p>
          <strong>Delete my link and notes</strong> at the bottom of your inbox erases your link and the notes sent to it.
        </p>
        {contact && (
          <p>
            Questions, or something you want removed? Write to{" "}
            <a className="font-bold text-neon underline" href={`mailto:${contact}`}>
              {contact}
            </a>
            .
          </p>
        )}
      </Section>

      <Section id="help" title="Need to talk to someone?">
        <ul>
          <li>
            <strong>Befrienders Kenya</strong> (emotional support):{" "}
            <a className="font-bold text-neon underline" href="tel:+254722178177">
              +254 722 178 177
            </a>
            , weekdays 9am to 5pm.
          </li>
          <li>
            <strong>Kenya Red Cross</strong>:{" "}
            <a className="font-bold text-neon underline" href="tel:1199">
              1199
            </a>
            , toll free.
          </li>
          <li>
            <strong>Emergency</strong>:{" "}
            <a className="font-bold text-neon underline" href="tel:999">
              999
            </a>{" "}
            or{" "}
            <a className="font-bold text-neon underline" href="tel:112">
              112
            </a>
            , or the nearest hospital.
          </li>
        </ul>
        <p>If you are in danger right now, call 999 or 112 first.</p>
      </Section>
    </div>
  );
}
