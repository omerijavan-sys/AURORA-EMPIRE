import { ArrowRight, BadgeCheck, BarChart3, CalendarClock, Download, Link2, Megaphone, Smartphone, Users, Zap } from "lucide-react";

const FEATURES = [
  { icon: Download, title: "Digital downloads", body: "PDFs, presets, code, beats. Files unlock through signed links that expire." },
  { icon: CalendarClock, title: "1:1 bookings", body: "Buyers pick a slot from your weekly hours. No double bookings." },
  { icon: Users, title: "Paid communities", body: "WhatsApp, Telegram or Discord invites revealed only after payment." },
  { icon: Link2, title: "Affiliate links", body: "Your gear and partner links, with every click counted." },
  { icon: Zap, title: "One-tap checkout", body: "M-Pesa STK push or card in a slide-up drawer. Order bumps and discount codes built in." },
  { icon: Megaphone, title: "Affiliate engine", body: "Generate a promoter link in one click. Commission is split automatically." },
];

export default function Home() {
  return (
    <main className="min-h-dvh">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-2 font-bold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-amber-300 to-orange-600 text-sm text-black">PS</span>
          PrimeStall
        </span>
        <a href="/dashboard" className="glass rounded-full px-4 py-2 text-sm font-medium">
          Creator login
        </a>
      </nav>

      <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 text-center sm:pt-20">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-crimson/15 px-3 py-1 text-xs font-semibold text-red-300 ring-1 ring-crimson/30">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-crimson" /> M-Pesa + cards, paid out automatically
        </span>
        <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold tracking-tight text-balance sm:text-6xl">
          Turn your link in bio into a <span className="bg-gradient-to-r from-amber-200 via-gold to-orange-500 bg-clip-text text-transparent">store that sells</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-white/60 text-balance">
          Sell downloads, coaching calls and community access from one mobile page. Buyers pay in two taps; you see every shilling in your dashboard.
        </p>
        <form action="/dashboard" className="glass mx-auto mt-9 flex max-w-md items-center gap-1 rounded-full p-1.5 pl-5">
          <span className="text-white/45">@</span>
          <input name="u" className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-white/35" placeholder="yourname" pattern="[a-z0-9_]{3,24}" aria-label="Pick a username" />
          <button className="btn-gold flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm">
            Claim store <ArrowRight className="h-4 w-4" />
          </button>
        </form>
        <p className="mt-4 text-sm text-white/40">
          Free to start · {""}
          <a href="/@demo" className="text-gold underline-offset-4 hover:underline">
            See a sample store →
          </a>
        </p>
      </section>

      <section className="mx-auto grid max-w-6xl gap-3 px-5 pb-16 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <div key={title} className="glass rounded-3xl p-5">
            <Icon className="h-6 w-6 text-gold" />
            <h2 className="mt-3 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-white/55">{body}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20">
        <div className="glass grid gap-6 rounded-[32px] p-6 sm:grid-cols-3 sm:p-8">
          <div>
            <BarChart3 className="h-6 w-6 text-gold" />
            <p className="mt-3 text-3xl font-bold text-gold">Gross → Net</p>
            <p className="mt-1 text-sm text-white/55">Conversion, revenue and payout per link, in real time.</p>
          </div>
          <div>
            <BadgeCheck className="h-6 w-6 text-emerald" />
            <p className="mt-3 text-3xl font-bold text-emerald">Verified</p>
            <p className="mt-1 text-sm text-white/55">Every payment is confirmed with Paystack before anything unlocks.</p>
          </div>
          <div>
            <Smartphone className="h-6 w-6 text-white" />
            <p className="mt-3 text-3xl font-bold">Mobile-first</p>
            <p className="mt-1 text-sm text-white/55">Built for the phone your buyers are already on.</p>
          </div>
        </div>
      </section>
      <footer className="pb-10 text-center text-xs text-white/30">PrimeStall by AURORA EMPIRE</footer>
    </main>
  );
}
