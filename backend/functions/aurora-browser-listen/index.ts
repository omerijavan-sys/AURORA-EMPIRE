/**
 * Cloud speech-to-text for Aurora Browser's voice orb. Used when the phone or browser has no speech recognition of its own.
 * Only for people signed in with Primegram (checked with ai_me), so the speech service can't be used by strangers.
 * Needs GROQ_API_KEY (or AI_API_KEY for an OpenAI-style service); without one it says so and the browser falls back to typing.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const EXT: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-m4a": "m4a" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Send a request from Aurora Browser." }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 1_400_000) return json({ error: "That recording is too long. Keep it under 15 seconds." }, 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw); } catch { return json({ error: "That request didn't arrive whole." }, 400); }
    const token = typeof body.token === "string" ? body.token : null;
    const mime = typeof body.mime === "string" ? body.mime.split(";")[0].toLowerCase() : "";
    const audio = typeof body.audio === "string" ? body.audio : "";
    if (!token) return json({ error: "Sign in with Primegram to use cloud speech.", signin: true }, 401);
    if (!EXT[mime] || !audio) return json({ error: "That recording is not in a format Aurora can read." }, 400);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: me, error } = await db.rpc("ai_me", { p_token: token });
    if (error) { console.error("ai_me failed:", error.message); return json({ error: "Cloud speech is unavailable right now." }, 503); }
    if (!me) return json({ error: "Sign in with Primegram again.", signin: true }, 401);

    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0)); } catch { return json({ error: "That recording didn't arrive whole." }, 400); }
    if (bytes.length < 800) return json({ error: "That recording was empty." }, 400);

    const groq = Deno.env.get("GROQ_API_KEY"), own = Deno.env.get("AI_API_KEY");
    const tries: { url: string; key: string; model: string }[] = [];
    if (groq) tries.push({ url: "https://api.groq.com/openai/v1/audio/transcriptions", key: groq, model: "whisper-large-v3-turbo" });
    if (own && !Deno.env.get("AI_BASE_URL")) tries.push({ url: "https://api.openai.com/v1/audio/transcriptions", key: own, model: "whisper-1" });
    if (!tries.length) return json({ error: "Cloud speech is not switched on yet. Type your command instead." , off: true }, 503);

    for (const t of tries) {
      try {
        const form = new FormData();
        form.append("file", new Blob([bytes], { type: mime }), `voice.${EXT[mime]}`);
        form.append("model", t.model);
        form.append("response_format", "json");
        const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 12000);
        const r = await fetch(t.url, { method: "POST", headers: { Authorization: `Bearer ${t.key}` }, body: form, signal: ctrl.signal });
        clearTimeout(timer);
        if (!r.ok) { console.error("stt failed:", t.model, r.status); continue; }
        const out = await r.json();
        const text = typeof out.text === "string" ? out.text.trim() : "";
        return json({ ok: true, text });
      } catch (e) { console.error("stt error:", e instanceof Error ? e.message : e); }
    }
    return json({ error: "Aurora could not hear that. Try again or type it." }, 502);
  } catch (e) {
    console.error("listen error:", e instanceof Error ? e.message : e);
    return json({ error: "Cloud speech is unavailable right now." }, 500);
  }
});
