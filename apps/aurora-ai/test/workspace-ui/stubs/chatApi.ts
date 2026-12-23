export const answers: string[] = []; export const sent: any[] = [];
export class NeedPlan extends Error { needs?: string }
export async function sendChat(messages: any, extra: any) {
  sent.push({ messages, extra });
  const text = answers.shift() ?? "Done.";
  const body = new ReadableStream({ start(c) { const e = new TextEncoder(); c.enqueue(e.encode("data: " + JSON.stringify({ choices: [{ delta: { content: text } }] }) + "\n")); c.enqueue(e.encode("data: [DONE]\n")); c.close(); } });
  return new Response(body, { status: 200 });
}
