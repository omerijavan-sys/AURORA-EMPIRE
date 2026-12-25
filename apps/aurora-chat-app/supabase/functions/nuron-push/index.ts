// Sends a notification to someone's Nuron Android app through Firebase Cloud Messaging.
// Called only by the database (nuron_notify), which sends the private push secret.
// Uses the project's FCM_SERVICE_ACCOUNT, the same Firebase project as Primegram.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const same = (a: string, b: string) => {
  if (!a || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};
const b64u = (b: ArrayBuffer | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b);
  let s = "";
  bytes.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function accessToken(sa: { client_email: string; private_key: string }) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64u(sig)}` }),
  });
  if (!r.ok) throw new Error(`FCM auth failed (${r.status})`);
  return (await r.json()).access_token as string;
}

Deno.serve(async (req) => {
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: sec } = await db.from("app_private").select("value").eq("key", "push_secret").maybeSingle();
    if (!same(req.headers.get("x-push-secret") ?? "", String(sec?.value ?? ""))) return json({ error: "Unauthorized" }, 401);
    const raw = Deno.env.get("FCM_SERVICE_ACCOUNT");
    if (!raw) return json({ skipped: "FCM_SERVICE_ACCOUNT not set" });
    const sa = JSON.parse(raw);
    const b = (await req.json().catch(() => ({}))) as { user_id?: string; title?: string; body?: string; url?: string };
    if (!b.user_id) return json({ error: "user_id required" }, 400);
    const { data: tokens } = await db.from("nuron_push_tokens").select("token").eq("user_id", b.user_id);
    if (!tokens?.length) return json({ skipped: "no devices" });

    const title = String(b.title ?? "Nuron").slice(0, 80);
    const call = /^(incoming|group incoming) /i.test(title);
    // Data only, so the app draws it (and stays quiet while it's on screen).
    const data = { title, body: String(b.body ?? "").slice(0, 200), url: String(b.url ?? ""), kind: call ? "call" : "message" };
    const at = await accessToken(sa);
    let sent = 0;
    for (const { token } of tokens) {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: "POST",
        headers: { Authorization: `Bearer ${at}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { token, data, android: { priority: "HIGH", ...(call ? { ttl: "45s" } : {}) } } }),
      });
      if (r.ok) sent++;
      else {
        const why = await r.text();
        console.error("nuron-push", r.status, why.slice(0, 300));
        if (why.includes("UNREGISTERED")) await db.from("nuron_push_tokens").delete().eq("token", token);
      }
    }
    return json({ sent });
  } catch (e) {
    console.error("nuron-push", e);
    return json({ error: "error" }, 500);
  }
});
