// Stands in for npm:@anthropic-ai/sdk in the function tests: records each request and streams what the test asks for.
export default class Anthropic {
  constructor(opts) { this.opts = opts; const self = this;
    const stream = (beta) => (params, o) => { (globalThis.__anthropicCalls ??= []).push({ beta, params, key: self.opts.apiKey }); const parts = (globalThis.__anthropicReply ?? ['Hello ', 'from Claude']);
      return (async function* () { if (parts instanceof Error) throw parts; for (const p of parts) yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: p } }; })(); };
    // non-streaming calls (chat with connected apps): globalThis.__anthropicCreate (a list of replies) or a plain answer
    const create = async (params) => { (globalThis.__anthropicCalls ??= []).push({ create: true, params, key: self.opts.apiKey }); const next = (globalThis.__anthropicCreate ?? []).shift(); return next ?? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'From Claude' }] }; };
    this.messages = { stream: stream(false), create }; this.beta = { messages: { stream: stream(true) } }; }
}
