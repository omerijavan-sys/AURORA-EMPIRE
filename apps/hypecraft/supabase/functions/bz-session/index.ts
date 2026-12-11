// HypeCraft: "Sign in with Primegram" (Google included).
// Primegram's Connect page only sends people back to Aurora AI (/ai/), which hands the page that asked a Primegram key
// (the same key the home page and Aurora Bar use). This trades that key for an ordinary Supabase session for the same
// Primegram account, so Row-Level Security and the checkout work exactly as with an email sign-in.
// The key is checked against Primegram's own table of keys: unknown, expired or banned keys get nothing.
import { admin, CORS, env, json } from "../_shared/bz.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await req.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token : "";
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return json({ error: "That sign-in didn't finish. Try again." }, 400);

  const db = admin();
  const { data: row } = await db.from("connect_sessions").select("user_id, expires_at")
    .eq("token_hash", `\\x${await hex(token)}`).eq("app", "aurora-ai").gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!row?.user_id) return json({ error: "That Primegram sign-in has expired. Sign in again." }, 401);
  const { data: banned } = await db.rpc("connect_banned", { _uid: row.user_id });
  if (banned) return json({ error: "This account is suspended." }, 403);

  const { data: u, error: uErr } = await db.auth.admin.getUserById(row.user_id);
  const email = u?.user?.email;
  if (uErr || !email) return json({ error: "This Primegram account has no email address, so it can't sign in to HypeCraft yet." }, 400);

  // A one-use link, spent at once, so the browser receives a normal session for this person.
  const { data: link, error: linkErr } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const hash = link?.properties?.hashed_token;
  if (linkErr || !hash) return json({ error: "Couldn't sign you in. Try again in a minute." }, 500);
  const anon = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false } });
  const { data: s, error: sErr } = await anon.auth.verifyOtp({ token_hash: hash, type: "magiclink" });
  if (sErr || !s.session) return json({ error: "Couldn't sign you in. Try again in a minute." }, 500);
  return json({ access_token: s.session.access_token, refresh_token: s.session.refresh_token });
});
