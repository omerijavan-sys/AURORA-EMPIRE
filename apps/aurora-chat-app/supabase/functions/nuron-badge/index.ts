// Nuron Verified: a paid badge through Primegram's Paystack account.
//   { action: "info" }   price, your expiry, and why you can't buy (if you can't)
//   { action: "start" }  a Paystack checkout for one period (M-Pesa or card, no auto-renewal)
//   { action: "check" }  asks Paystack about your unfinished payments and grants the ones that succeeded
//   { action: "sweep" }  the same for everyone's recent payments, run by the database every 5 minutes, so a buyer who
//                        never comes back still gets the badge. Anyone may call it: it only grants what Paystack
//                        confirms, returns nothing about anyone, and asks about one payment at most every 4 minutes.
// Access is only ever granted after Paystack's own verify endpoint says the payment succeeded.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const RETURN = "https://auroraprime.co.ke/chat/?badge=1";

async function paystack(path: string, body?: unknown) {
  const r = await fetch(`https://api.paystack.co${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${Deno.env.get("PAYSTACK_SECRET_KEY")}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d?.status) throw new Error(d?.message || `Paystack error (${r.status})`);
  return d.data;
}

/** Grants a payment if Paystack says it succeeded for the right amount. True when this call added the days. */
async function settle(admin: any, w: { reference: string; amount_kes: number }): Promise<boolean> {
  const d = await paystack(`/transaction/verify/${encodeURIComponent(w.reference)}`).catch(() => null);
  if (d?.status !== "success" || d.currency !== "KES" || Number(d.amount) !== w.amount_kes * 100) return false;
  const { data: until, error } = await admin.rpc("nuron_badge_grant", { _reference: w.reference });
  if (error) throw error;
  return !!until;
}

const serviceClient = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    if (!Deno.env.get("PAYSTACK_SECRET_KEY")) return json({ error: "Payments aren't set up yet" }, 503);
    const { action } = await req.json().catch(() => ({}));

    if (action === "sweep") {
      const admin = serviceClient();
      const now = Date.now();
      // Claim the rows first (stamp checked_at), so repeated calls can't make us ask Paystack over and over.
      const { data: due, error } = await admin.from("nuron_badge_payments").update({ checked_at: new Date(now).toISOString() })
        .eq("status", "pending").gte("created_at", new Date(now - 7 * 86400_000).toISOString())
        .or(`checked_at.is.null,checked_at.lt.${new Date(now - 240_000).toISOString()}`)
        .select("reference, amount_kes");
      if (error) throw error;
      for (const w of due ?? []) await settle(admin, w).catch((e) => console.error("nuron-badge sweep", w.reference, e));
      return json({ ok: true });
    }

    const auth = req.headers.get("Authorization") ?? "";
    const url = Deno.env.get("SUPABASE_URL")!;
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await asUser.auth.getUser(auth.replace("Bearer ", ""));
    const me = u?.user;
    if (!me || me.is_anonymous) return json({ error: "Sign in first" }, 401);
    // Someone with two-step verification must have passed it in this session.
    const { data: aal } = await asUser.rpc("aal_ok");
    if (aal === false) return json({ error: "Finish two-step verification first" }, 403);
    const admin = serviceClient();

    const { data: plan } = await admin.from("nuron_badge_plan").select("price_kes, days").eq("id", "monthly").single();
    if (!plan) return json({ error: "No badge plan" }, 503);

    const blocker = async (): Promise<string | null> => {
      const { data: p } = await admin.from("profiles").select("email_verified, phone_verified").eq("user_id", me.id).maybeSingle();
      if (!p) return "Finish setting up your Primegram profile first";
      if (!(p.email_verified || p.phone_verified || me.email_confirmed_at || me.phone_confirmed_at)) return "Verify your email or phone number first";
      const { data: adult } = await admin.rpc("_is_adult", { _uid: me.id });
      if (adult !== true) return "The badge is for accounts 18 or older. Add your date of birth on Primegram";
      if (!me.email) return "Add an email to your account to pay";
      return null;
    };
    const status = async () => {
      const { data: b } = await admin.from("nuron_badges").select("expires_at").eq("user_id", me.id).maybeSingle();
      return { price_kes: plan.price_kes, days: plan.days, expires_at: b?.expires_at ?? null };
    };

    if (action === "info") return json({ ...(await status()), blocker: await blocker() });

    if (action === "start") {
      const why = await blocker();
      if (why) return json({ error: why }, 403);
      const since = new Date(Date.now() - 3600_000).toISOString();
      const { count } = await admin.from("nuron_badge_payments").select("reference", { count: "exact", head: true }).eq("user_id", me.id).gte("created_at", since);
      if ((count ?? 0) >= 10) return json({ error: "Too many tries. Wait an hour" }, 429);
      const reference = `nv_${crypto.randomUUID().replace(/-/g, "")}`;
      const { error } = await admin.from("nuron_badge_payments").insert({ reference, user_id: me.id, amount_kes: plan.price_kes, days: plan.days });
      if (error) throw error;
      const d = await paystack("/transaction/initialize", {
        email: me.email, amount: plan.price_kes * 100, currency: "KES", reference, callback_url: RETURN,
        channels: ["mobile_money", "card"],
        metadata: { buyer_id: me.id, payment_type: "nuron_badge", item: "Nuron Verified" },
      });
      return json({ url: d.authorization_url, reference });
    }

    if (action === "check") {
      const since = new Date(Date.now() - 90 * 86400_000).toISOString();
      const { data: waiting } = await admin.from("nuron_badge_payments").select("reference, amount_kes")
        .eq("user_id", me.id).eq("status", "pending").gte("created_at", since).order("created_at", { ascending: false }).limit(10);
      let granted = false;
      for (const w of waiting ?? []) granted = (await settle(admin, w)) || granted;
      return json({ ...(await status()), granted });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("nuron-badge", e);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
