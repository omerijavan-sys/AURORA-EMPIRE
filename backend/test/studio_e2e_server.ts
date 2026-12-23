/**
 * For the browser test (studio_e2e.mjs): the real astria-studio function on http://localhost:8790, on a local Postgres, with
 * storage in memory (/__put, /__get) and aurora-ai-create faked: a "generation" makes a short real WAV (a chord) instead of
 * calling Lyria, so nothing is paid for. Started by studio_e2e.sh.
 */
import { objects, sql } from "./studio_mock_supabase.ts";

Deno.env.set("SUPABASE_URL", "https://project.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service");
Deno.env.set("SUPABASE_ANON_KEY", "anon-key");
Deno.env.set("GEMINI_API_KEY", "AIzaFAKEKEYFORTESTS000000000000");
const bytes = new Map<string, Uint8Array>();
const realFetch = globalThis.fetch;

/** A 3-second stereo WAV of an A minor chord. */
function chordWav(): Uint8Array {
  const rate = 44100, n = rate * 3, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 4, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    const t = i / rate, s = 0.2 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 261.63 * t) + Math.sin(2 * Math.PI * 329.63 * t)) * Math.min(1, (3 - t) * 4);
    const x = Math.round(Math.max(-1, Math.min(1, s)) * 32767);
    v.setInt16(44 + i * 4, x, true); v.setInt16(46 + i * 4, x, true);
  }
  return new Uint8Array(buf);
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://project.test/functions/v1/aurora-ai-create")) {
    const body = JSON.parse(String(init?.body ?? "{}"));
    const tok = (new Headers(init?.headers).get("Authorization") ?? "").replace(/^Bearer\s+/, "");
    const uid = tok.includes(".") ? JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub : tok.replace("user:", "");
    if (body.action === "create") {
      const id = crypto.randomUUID();
      await sql(`insert into public.ai_media_jobs (id, user_id, model, kind, prompt, credits) values ('${id}', '${uid}', '${body.model}', 'music', ${"$p$" + String(body.prompt).replace(/\$/g, "") + "$p$"}, 60)`);
      return Response.json({ job: { id, model: body.model, kind: "music", prompt: body.prompt, status: "running", url: null, mime: null, lyrics: null, credits: 60, error: null, created_at: new Date().toISOString() }, account: { available: 9940 } });
    }
    if (body.action === "status") {
      const path = `${uid}/${body.id}.wav`;
      if (!objects.get("aurora-ai-media")?.has(path)) {
        const wav = chordWav();
        if (!objects.has("aurora-ai-media")) objects.set("aurora-ai-media", new Map());
        objects.get("aurora-ai-media")!.set(path, wav.length); bytes.set(`aurora-ai-media/${path}`, wav);
        await sql(`update public.ai_media_jobs set status = 'done', path = '${path}', mime = 'audio/wav' where id = '${body.id}' and user_id = '${uid}'`);
      }
      return Response.json({ job: { id: body.id, model: "lyria-clip", kind: "music", prompt: "", status: "done", url: `https://signed.test/aurora-ai-media/${path}`, mime: "audio/wav", lyrics: null, credits: 60, error: null, created_at: new Date().toISOString() } });
    }
  }
  if (url.startsWith("https://generativelanguage.googleapis.com/v1beta/models")) {
    return Response.json({ models: [{ name: "models/lyria-3-clip-preview" }, { name: "models/lyria-3-pro-preview" }, { name: "models/lyria-3.5" }, { name: "models/lyria-4" }] });
  }
  return realFetch(input, init);
}) as typeof fetch;

const realServe = Deno.serve.bind(Deno);
let handler: (r: Request) => Promise<Response> = () => Promise.resolve(new Response("not ready", { status: 503 }));
(Deno as unknown as { serve: (h: typeof handler) => void }).serve = (h) => { handler = h; };
await import("../functions/astria-studio/index.ts");

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };
realServe({ port: 8790, onListen: () => console.log("studio test server on 8790") }, async (req) => {
  const u = new URL(req.url);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (u.pathname === "/__put") {
    const b = u.searchParams.get("bucket")!, p = u.searchParams.get("path")!;
    const data = new Uint8Array(await req.arrayBuffer());
    if (!objects.has(b)) objects.set(b, new Map());
    objects.get(b)!.set(p, data.length); bytes.set(`${b}/${p}`, data);
    return Response.json({ ok: true }, { headers: cors });
  }
  if (u.pathname === "/__get") {
    const d = bytes.get(`${u.searchParams.get("bucket")}/${u.searchParams.get("path")}`);
    return d ? new Response(d, { headers: { ...cors, "Content-Type": "application/octet-stream" } }) : new Response("missing", { status: 404, headers: cors });
  }
  const r = await handler(req);
  const h = new Headers(r.headers); for (const [k, v] of Object.entries(cors)) h.set(k, v);
  return new Response(r.body, { status: r.status, headers: h });
});
