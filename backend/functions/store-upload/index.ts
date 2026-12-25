/**
 * Prime Store uploads. Hands out short-lived permission to send one APK into the private "store-submissions" bucket,
 * lets an admin download one to check it, removes a file when a developer withdraws an app, publishes a checked
 * app, and gives anyone a short download link for a listed one.
 * Deploy with verify_jwt = false: developers use the Prime Store key; admins send their Primegram session.
 * The database decides who may do what (store_submission_path, store_submission_admin_path, store_submission_withdraw);
 * this function only turns those answers into storage permissions using the service role.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const BUCKET = "store-submissions";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const SHA = /^[0-9a-f]{64}$/;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Send a request from Prime Store." }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 12000) return json({ error: "That request is too big." }, 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw); } catch { return json({ error: "That request didn't arrive whole." }, 400); }
    const id = typeof body.id === "string" && UUID.test(body.id) ? body.id : null;
    if (!id) return json({ error: "Start again from Prime Store." }, 400);
    const url = Deno.env.get("SUPABASE_URL")!;
    const asAnon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!);
    const asService = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = typeof body.token === "string" ? body.token : null;

    if (body.action === "sign") {
      const { data: path, error } = await asAnon.rpc("store_submission_path", { p_token: token, p_id: id });
      if (error) { console.error("path failed:", error.message); return json({ error: "Uploads are unavailable right now. Try again soon." }, 503); }
      if (!path) return json({ error: "Sign in with Primegram again, or start the upload again." }, 401);
      const { data, error: e2 } = await asService.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: true });
      if (e2 || !data) { console.error("sign failed:", e2?.message); return json({ error: "Uploads are unavailable right now. Try again soon." }, 503); }
      return json({ url: data.signedUrl, token: data.token, path });
    }

    if (body.action === "remove") {
      const { data: path, error } = await asAnon.rpc("store_submission_withdraw", { p_token: token, p_id: id });
      if (error) return json({ error: error.code === "P0001" ? error.message : "That didn't go through. Try again." }, error.code === "P0001" ? 400 : 503);
      if (path) {
        const { error: e2 } = await asService.storage.from(BUCKET).remove([path]);
        if (e2) console.error("remove failed:", e2.message); // the app is withdrawn either way; Aurora cleans up the file
      }
      return json({ ok: true });
    }

    if (body.action === "download") {
      // an admin, with their Primegram session
      const auth = req.headers.get("Authorization");
      if (!auth?.startsWith("Bearer ")) return json({ error: "Sign in to Primegram as an admin." }, 401);
      const asAdmin = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
      const { data: path, error } = await asAdmin.rpc("store_submission_admin_path", { p_id: id });
      if (error || !path) return json({ error: "Admins only." }, 403);
      const { data, error: e2 } = await asService.storage.from(BUCKET).createSignedUrl(path, 600);
      if (e2 || !data) return json({ error: "The file is not there." }, 404);
      return json({ url: data.signedUrl });
    }
    if (body.action === "get") {
      // anyone: a listed app's file, under its own name. The database counts the download.
      const { data: file, error } = await asService.rpc("store_listing_file", { p_id: id });
      if (error) { console.error("file failed:", error.message); return json({ error: "Downloads are unavailable right now. Try again soon." }, 503); }
      if (!file?.path) return json({ error: "That app is not in the store any more." }, 404);
      const name = `${String(file.name).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app"}-${file.version}.apk`;
      const { data, error: e2 } = await asService.storage.from(BUCKET).createSignedUrl(file.path, 600, { download: name });
      if (e2 || !data) return json({ error: "The file is not there." }, 404);
      return json({ url: data.signedUrl });
    }

    if (body.action === "publish") {
      const auth = req.headers.get("Authorization");
      if (!auth?.startsWith("Bearer ")) return json({ error: "Sign in as an admin." }, 401);
      const sha = typeof body.sha256 === "string" && SHA.test(body.sha256) ? body.sha256 : null;
      if (!sha) return json({ error: "Check the file before approving it." }, 400);
      const asAdmin = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
      const { data: source, error } = await asAdmin.rpc("store_submission_admin_path", { p_id: id });
      if (error || !source) return json({ error: "Admins only." }, 403);
      // The developer's upload permission can still be live, so the store serves a copy they can't write to,
      // and only if that copy is byte for byte the file the admin inspected.
      const published = `published/${id}/${sha}.apk`;
      const bucket = asService.storage.from(BUCKET);
      const { error: copyError } = await bucket.copy(source, published); // fails harmlessly if it is there already
      const { data: blob, error: readError } = await bucket.download(published);
      if (readError || !blob) { console.error("copy failed:", copyError?.message, readError?.message); return json({ error: "The file could not be copied. Try again." }, 503); }
      if (hex(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())) !== sha) {
        await bucket.remove([published]);
        return json({ error: "The file changed since you checked it. Check it again." }, 409);
      }
      const { error: e3 } = await asAdmin.rpc("store_publish", {
        p_id: id, p_sha256: sha, p_package: body.package, p_version_code: body.versionCode, p_version: body.versionName,
        p_min_sdk: body.minSdk, p_permissions: body.permissions, p_seen: body.seen,
      });
      if (e3) return json({ error: e3.code === "P0001" ? e3.message : "That didn't go through. Try again." }, e3.code === "P0001" ? 400 : 503);
      return json({ ok: true });
    }
    return json({ error: "Unknown request." }, 400);
  } catch (e) {
    console.error("store upload error:", e instanceof Error ? e.message : e);
    return json({ error: "Uploads are unavailable right now. Try again soon." }, 500);
  }
});
