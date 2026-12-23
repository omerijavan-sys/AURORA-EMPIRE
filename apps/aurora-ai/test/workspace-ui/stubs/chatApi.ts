// A stand-in for the chat client. sendAgent runs the real server agent loop (backend/functions/_shared/aurora-ws-agent.ts)
// right here, with a stand-in model whose answers the test queues in `answers` (and whose requests land in `sent`).
import { runAgent, newState, type Event, type RunState, type Turn } from "../../../../../backend/functions/_shared/aurora-ws-agent.ts";

export const answers: string[] = []; export const sent: any[] = [];
export class NeedPlan extends Error { needs?: string }
export class NeedSignIn extends Error {}
export async function sendChat(messages: any, extra: any) {
  sent.push({ messages, extra });
  const text = answers.shift() ?? "Done.";
  const body = new ReadableStream({ start(c) { const e = new TextEncoder(); c.enqueue(e.encode("data: " + JSON.stringify({ choices: [{ delta: { content: text } }] }) + "\n")); c.enqueue(e.encode("data: [DONE]\n")); c.close(); } });
  return new Response(body, { status: 200 });
}
export async function sendAgent(body: any) {
  const model = async (_url: string, init: RequestInit) => {
    const req = JSON.parse(String(init.body));
    sent.push({ messages: req.messages, extra: { mode: "agent" } });
    const text = answers.shift() ?? "Done.";
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: text } }] }), { status: 200 });
  };
  const files = new Map<string, string>(Object.entries(body.files ?? {}));
  for (const [p, c] of Object.entries(body.pending ?? {})) { if (c === null) files.delete(p); else files.set(p, c as string); }
  const history: Turn[] = (body.messages ?? []).map((m: any) => m.role === "user" ? { role: "user", text: m.content } : { role: "assistant", text: m.content, calls: [] });
  const events: Event[] = [];
  await runAgent({
    fetch: model as any, cands: [{ url: "https://model.test", headers: {}, model: "stand-in", label: "stand-in" }],
    project: body.name ?? "Project", mode: body.permission_mode ?? "safe", rules: new Set(body.rules ?? []), context: body.context ?? "", files,
    store: { save: async () => {}, remove: async () => {} }, sandbox: null, emit: (e) => events.push(e), signal: new AbortController().signal, charge: async () => true,
  }, (body.state as RunState) ?? newState(history), body.answer);
  const stream = new ReadableStream({ start(c) { const e = new TextEncoder(); for (const ev of events) c.enqueue(e.encode(`data: ${JSON.stringify({ agent: JSON.parse(JSON.stringify(ev)) })}\n\n`)); c.enqueue(e.encode("data: [DONE]\n\n")); c.close(); } });
  return new Response(stream, { status: 200, headers: { "X-Aurora-Agent": "1", "X-Aurora-Model": "Aurora Code" } });
}
