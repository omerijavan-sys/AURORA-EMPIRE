import { motion } from "framer-motion";
import { AlertTriangle, Check, Gavel, KeyRound, Loader2, Lock, MessageCircle, Package, Send, ShieldCheck, Star, Store, Truck, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Empty, Sheet, Stars } from "../components/ui";
import { useApp } from "../lib/store";
import { nice, sb } from "../lib/supabase";
import type { Order, OrderItem } from "../lib/types";
import { cls, kes, STATUS } from "../lib/util";
import { Admin } from "./Admin";
import { Studio } from "./Studio";

export function Vault() {
  const { session, setAuthOpen } = useApp();
  const [seg, setSeg] = useState<"orders" | "sell" | "admin">("orders"); const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => { if (session) sb.rpc("bz_is_admin").then(({ data }) => setIsAdmin(!!data)); }, [session]);
  if (!session) return <Empty icon={<ShieldCheck />} title="Your vault" text="Sign in to see your orders, delivery codes and seller studio." action={<button className="btn-led" onClick={() => setAuthOpen(true)}>Sign in with Primegram</button>} />;
  const SEGS = [["orders", "My orders"], ["sell", "Sell"], ...(isAdmin ? [["admin", "Admin"]] : [])] as [typeof seg, string][];
  return (
    <div className="space-y-5 pt-2">
      <div className="flex items-center justify-between gap-3"><h1 className="text-3xl font-bold tracking-tight">Vault</h1>
        <div className="glass-soft flex rounded-full p-1">{SEGS.map(([id, label]) => (
          <button key={id} onClick={() => setSeg(id)} className={cls("relative rounded-full px-4 py-1.5 text-sm font-medium", seg === id ? "text-white" : "text-white/55")}>
            {seg === id && <motion.span layoutId="vseg" className="led absolute inset-0 rounded-full bg-white/12" />}<span className="relative">{label}</span></button>))}</div></div>
      {seg === "orders" ? <Orders /> : seg === "sell" ? <Studio /> : <Admin />}
    </div>
  );
}

function Orders() {
  const { session } = useApp();
  const [orders, setOrders] = useState<Order[] | null>(null); const [open, setOpen] = useState<Order | null>(null);
  const load = async () => {
    const { data } = await sb.from("bz_orders").select("*, items:bz_order_items(*)").eq("buyer_id", session!.user.id).neq("status", "EXPIRED").order("created_at", { ascending: false }).limit(50);
    setOrders((data as Order[]) ?? []);
  };
  useEffect(() => { load(); const ch = sb.channel("my-orders").on("postgres_changes", { event: "*", schema: "public", table: "bz_orders", filter: `buyer_id=eq.${session!.user.id}` }, load).subscribe(); return () => { sb.removeChannel(ch); }; }, []); // eslint-disable-line
  if (orders === null) return <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="skeleton h-28 rounded-[26px]" />)}</div>;
  if (!orders.length) return <Empty icon={<Package />} title="No orders yet" text="When you buy, your payment waits here in escrow and you get a 6-digit delivery code." />;
  return (
    <div className="space-y-3">
      {orders.map((o) => (
        <motion.button layout key={o.id} onClick={() => setOpen(o)} className={cls("glass flex w-full gap-3 rounded-[26px] p-3 text-left", ["ESCROW_VAULT_HELD", "SHIPPED"].includes(o.status) && "led led-static")}>
          <div className="flex -space-x-6">{o.items?.slice(0, 3).map((i) => <img key={i.id} src={i.image ?? ""} alt="" className="h-20 w-20 rounded-2xl object-cover ring-2 ring-obsidian" />)}</div>
          <div className="min-w-0 flex-1">
            <div className={cls("text-xs font-semibold", STATUS[o.status]?.tone)}>{STATUS[o.status]?.label}{o.is_test && " · test"}</div>
            <div className="line-clamp-1 font-semibold">{o.items?.map((i) => i.title).join(", ")}</div>
            <div className="text-sm text-white/55">{kes(o.total_kes)} · {new Date(o.created_at).toLocaleDateString("en-KE", { day: "numeric", month: "short" })}</div>
            {["ESCROW_VAULT_HELD", "SHIPPED"].includes(o.status) && <div className="mt-1 inline-flex items-center gap-1 text-xs text-amber-200"><KeyRound size={12} /> Tap for your delivery code</div>}
          </div>
        </motion.button>))}
      <OrderPass order={open} onClose={() => { setOpen(null); load(); }} />
    </div>
  );
}

const STEPS: [Order["status"], string, typeof Lock][] = [["ESCROW_VAULT_HELD", "Paid into vault", Lock], ["SHIPPED", "On the way", Truck], ["DELIVERED_RELEASED", "Delivered & released", Check]];

/** The glass order pass: delivery OTP, timeline, Scam-Shielded chat, disputes and verified reviews. */
export function OrderPass({ order: o, onClose, asSeller }: { order: Order | null; onClose: () => void; asSeller?: boolean }) {
  const { session, toast } = useApp();
  const [otp, setOtp] = useState<string | null>(null); const [parties, setParties] = useState<{ store: string; buyer: string } | null>(null);
  const [view, setView] = useState<"pass" | "dispute" | "review">("pass");
  useEffect(() => {
    if (!o) return; setView("pass"); setOtp(null);
    sb.rpc("bz_order_parties", { p_order: o.id }).then(({ data }) => setParties(data as any));
    if (!asSeller) sb.from("bz_order_otps").select("otp").eq("order_id", o.id).maybeSingle().then(({ data }) => setOtp(data?.otp ?? null));
  }, [o?.id]); // eslint-disable-line
  if (!o) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const stepIdx = STEPS.findIndex(([s]) => s === o.status); const live = ["ESCROW_VAULT_HELD", "SHIPPED"].includes(o.status);
  return (
    <Sheet open={!!o} onClose={onClose} title={<span className="flex items-center gap-2"><Store size={18} /> {asSeller ? parties?.buyer : parties?.store}</span>}>
      {view === "pass" && (
        <div className="space-y-5">
          {!asSeller && live && otp && (
            <div className="led relative overflow-hidden rounded-[28px] p-6 text-center" style={{ background: "linear-gradient(135deg, rgba(225,29,72,.22), rgba(18,20,28,.6) 45%, rgba(212,162,76,.22))" }}>
              <div className="label !text-amber-200/80">Your delivery code</div>
              <div className="mt-3 flex justify-center gap-2">{otp.split("").map((d, i) => (
                <motion.span key={i} initial={{ rotateX: 90, opacity: 0 }} animate={{ rotateX: 0, opacity: 1 }} transition={{ delay: i * 0.06 }} className="glass-soft grid h-14 w-11 place-items-center rounded-xl font-mono text-3xl font-bold">{d}</motion.span>))}</div>
              <p className="mx-auto mt-4 max-w-xs text-[13px] text-white/70">Inspect the item first. Only when you're happy, read this code to the seller or courier — that releases your payment to them.</p>
              <p className="mt-2 text-[11px] text-rose-200/80">Never share it before you have the item in your hands.</p>
            </div>)}
          <div className="flex items-center justify-between gap-2">{STEPS.map(([s, label, I], i) => (
            <div key={s} className="flex flex-1 flex-col items-center gap-1.5 text-center">
              <div className={cls("grid h-10 w-10 place-items-center rounded-full", i <= stepIdx ? "bg-gradient-to-br from-crimson to-gold text-white" : "bg-white/10 text-white/40")}><I size={17} /></div>
              <span className={cls("text-[11px]", i <= stepIdx ? "text-white/85" : "text-white/40")}>{label}</span></div>))}</div>
          {!STEPS.some(([s]) => s === o.status) && <div className={cls("rounded-2xl bg-white/5 p-3 text-center text-sm font-semibold", STATUS[o.status]?.tone)}>{STATUS[o.status]?.label}</div>}
          <div className="space-y-2">{o.items?.map((i: OrderItem) => (
            <div key={i.id} className="flex items-center gap-3"><img src={i.image ?? ""} alt="" className="h-12 w-12 rounded-xl object-cover" />
              <div className="min-w-0 flex-1"><div className="line-clamp-1 text-sm font-medium">{i.title}</div><div className="text-xs text-white/50">{i.size ? `Size ${i.size} · ` : ""}× {i.qty}</div></div>
              <div className="text-sm">{kes(i.unit_price_kes * i.qty)}</div></div>))}
            <div className="flex justify-between border-t border-white/10 pt-2 text-sm"><span className="text-white/55">Total incl. delivery {kes(o.delivery_kes)}</span><b>{kes(o.total_kes)}</b></div>
            <div className="text-xs text-white/45">Deliver to {o.delivery?.name}, {o.delivery?.address}, {o.delivery?.city}{o.delivery?.notes ? ` (${o.delivery.notes})` : ""}</div>
          </div>
          {o.status !== "PENDING_PAYMENT" && <Chat orderId={o.id} me={session!.user.id} />}
          {!asSeller && (
            <div className="flex gap-2">
              {live && <button className="btn-glass flex-1 !text-rose-200" onClick={() => setView("dispute")}><AlertTriangle size={16} /> Problem with item</button>}
              {o.status === "DELIVERED_RELEASED" && <button className="btn-led flex-1" onClick={() => setView("review")}><Star size={16} /> Review</button>}
            </div>)}
        </div>)}
      {view === "dispute" && <Dispute order={o} done={() => { toast("Dispute opened — funds stay frozen in the vault"); onClose(); }} back={() => setView("pass")} />}
      {view === "review" && <ReviewForm order={o} done={() => { toast("Thanks! Your verified review is live"); onClose(); }} back={() => setView("pass")} />}
    </Sheet>
  );
}

function Chat({ orderId, me }: { orderId: string; me: string }) {
  const [msgs, setMsgs] = useState<{ id: number; sender_id: string; body: string; created_at: string }[]>([]); const [text, setText] = useState(""); const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const load = () => sb.from("bz_messages").select("*").eq("order_id", orderId).order("created_at").limit(200).then(({ data }) => setMsgs((data as any) ?? []));
  useEffect(() => { load(); const ch = sb.channel(`chat-${orderId}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "bz_messages", filter: `order_id=eq.${orderId}` }, load).subscribe(); return () => { sb.removeChannel(ch); }; }, [orderId]); // eslint-disable-line
  useEffect(() => end.current?.scrollIntoView({ block: "nearest" }), [msgs.length]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); const body = text.trim(); if (!body) return; setErr("");
    const { error } = await sb.from("bz_messages").insert({ order_id: orderId, sender_id: me, body: body.slice(0, 1000) });
    if (error) setErr(nice(error)); else { setText(""); load(); }
  };
  return (
    <div className="glass-soft rounded-[24px] p-3">
      <div className="label mb-2 flex items-center gap-1.5"><MessageCircle size={12} /> Order chat · Scam Shield on</div>
      <div className="max-h-52 space-y-1.5 overflow-y-auto no-scrollbar">
        {msgs.length === 0 && <p className="py-3 text-center text-xs text-white/40">Say hi. Links, phone numbers and outside-payment requests are blocked for your safety.</p>}
        {msgs.map((m) => <div key={m.id} className={cls("max-w-[80%] rounded-2xl px-3 py-1.5 text-sm", m.sender_id === me ? "ml-auto bg-gradient-to-br from-crimson/50 to-gold/40" : "bg-white/10")}>{m.body}</div>)}<div ref={end} />
      </div>
      {err && <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200"><ShieldCheck size={14} className="mt-0.5 shrink-0" /> {err}</p>}
      <form onSubmit={send} className="mt-2 flex gap-2"><input className="input !py-2.5" placeholder="Message" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
        <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15" aria-label="Send"><Send size={16} /></button></form>
    </div>
  );
}

function Dispute({ order, done, back }: { order: Order; done: () => void; back: () => void }) {
  const [reason, setReason] = useState("damaged"); const [details, setDetails] = useState(""); const [files, setFiles] = useState<File[]>([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const submit = async () => {
    if (!files.length) { setErr("Add at least one photo or video as evidence."); return; } setBusy(true); setErr("");
    try {
      const paths: string[] = [];
      for (const f of files.slice(0, 6)) { const p = `${order.id}/${crypto.randomUUID()}.${(f.name.split(".").pop() || "jpg").toLowerCase().slice(0, 5)}`;
        const { error } = await sb.storage.from("bz-evidence").upload(p, f, { contentType: f.type }); if (error) throw error; paths.push(p); }
      const { error } = await sb.rpc("bz_open_dispute", { p_order: order.id, p_reason: reason, p_details: details.slice(0, 2000), p_evidence: paths }); if (error) throw error; done();
    } catch (e) { setErr(nice(e)); } setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl bg-rose-500/10 p-3 text-sm text-rose-100"><Gavel size={18} className="mt-0.5 shrink-0" /> Opening a dispute freezes the payment in the vault. Our team reviews your evidence and refunds you if the item is damaged, fake or wrong.</div>
      <div className="grid grid-cols-2 gap-2">{[["damaged", "Damaged"], ["counterfeit", "Counterfeit"], ["wrong_item", "Wrong item"], ["not_delivered", "Not delivered"], ["other", "Other"]].map(([id, l]) => (
        <button key={id} onClick={() => setReason(id)} className={cls("rounded-2xl py-2.5 text-sm font-medium", reason === id ? "led bg-white/12" : "bg-white/5 text-white/65")}>{l}</button>))}</div>
      <textarea className="input min-h-[96px]" placeholder="What's wrong? Be specific." value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} />
      <label className="glass-soft flex cursor-pointer items-center justify-center gap-2 rounded-2xl py-4 text-sm"><Upload size={16} /> {files.length ? `${files.length} file(s) ready` : "Add photos or video (Evidence Vault)"}
        <input type="file" hidden multiple accept="image/*,video/*" onChange={(e) => setFiles([...(e.target.files ?? [])].filter((f) => f.size < 50e6))} /></label>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      <div className="flex gap-2"><button className="btn-glass flex-1" onClick={back}>Back</button><button className="btn-led flex-1" onClick={submit} disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Open dispute</button></div>
    </div>
  );
}

function ReviewForm({ order, done, back }: { order: Order; done: () => void; back: () => void }) {
  const { session } = useApp(); const item = order.items?.[0];
  const [pid, setPid] = useState(item?.product_id ?? ""); const [rating, setRating] = useState(5); const [fit, setFit] = useState("true"); const [body, setBody] = useState(""); const [files, setFiles] = useState<File[]>([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const it = order.items?.find((i) => i.product_id === pid);
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const media: string[] = [];
      for (const f of files.slice(0, 4)) { const p = `${session!.user.id}/reviews/${crypto.randomUUID()}.${(f.name.split(".").pop() || "jpg").toLowerCase().slice(0, 5)}`;
        const { error } = await sb.storage.from("bz-media").upload(p, f, { contentType: f.type }); if (error) throw error; media.push(sb.storage.from("bz-media").getPublicUrl(p).data.publicUrl); }
      const { error } = await sb.from("bz_reviews").insert({ order_id: order.id, product_id: pid, buyer_id: session!.user.id, rating, fit: it?.size ? fit : null, size: it?.size ?? null, body: body.slice(0, 1500), media });
      if (error) throw new Error(error.code === "23505" ? "You already reviewed this item." : nice(error)); done();
    } catch (e) { setErr(nice(e)); } setBusy(false);
  };
  return (
    <div className="space-y-4">
      {(order.items?.length ?? 0) > 1 && <select className="input" value={pid} onChange={(e) => setPid(e.target.value)}>{order.items!.map((i) => <option key={i.id} value={i.product_id}>{i.title}</option>)}</select>}
      <div className="flex justify-center gap-2">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setRating(n)} aria-label={`${n} stars`}><Star size={34} className="text-amber-300" fill={n <= rating ? "currentColor" : "none"} /></button>)}</div>
      {it?.size && <div className="grid grid-cols-3 gap-2">{[["small", "Runs small"], ["true", "True to size"], ["large", "Runs large"]].map(([v, l]) => (
        <button key={v} onClick={() => setFit(v)} className={cls("rounded-2xl py-2 text-sm", fit === v ? "led bg-white/12" : "bg-white/5 text-white/65")}>{l}</button>))}</div>}
      <textarea className="input min-h-[90px]" placeholder="How is it in real life?" value={body} onChange={(e) => setBody(e.target.value)} maxLength={1500} />
      <label className="glass-soft flex cursor-pointer items-center justify-center gap-2 rounded-2xl py-3 text-sm"><Upload size={16} /> {files.length ? `${files.length} file(s)` : "Add photo or video"}
        <input type="file" hidden multiple accept="image/*,video/*" onChange={(e) => setFiles([...(e.target.files ?? [])].filter((f) => f.size < 50e6))} /></label>
      <p className="flex items-center gap-1.5 text-xs text-emerald-300"><Stars value={5} size={10} /> Shown with a Verified Purchase badge.</p>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      <div className="flex gap-2"><button className="btn-glass flex-1" onClick={back}>Back</button><button className="btn-led flex-1" onClick={submit} disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Post review</button></div>
    </div>
  );
}
