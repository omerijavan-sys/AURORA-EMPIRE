import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHandler } from '../server/web';
import { scriptHash } from '../server/access';

const KEY = 'k'.repeat(43);
const post = (action: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://site.test/api/blocktown?do=${action}`, { method: 'POST', headers: { 'content-type': 'application/json', host: 'site.test', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
/** Stands in for the accounts server and remembers what it was asked. */
function accounts(answer: (b: any) => { status?: number; body: unknown }) {
  const asked: any[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => { const b = JSON.parse(init.body as string); asked.push(b); const a = answer(b); return Response.json(a.body, { status: a.status ?? 200 }); });
  return asked;
}
afterEach(() => vi.unstubAllGlobals());

describe('website function', () => {
  it('refuses other sites, unknown actions and bad bodies', async () => {
    const handle = createHandler();
    expect((await handle(post('script', { idea: 'x' }, { origin: 'https://elsewhere.test' }))).status).toBe(403);
    expect((await handle(post('delete', {}))).status).toBe(404);
    expect((await handle(post('script', '{'))).status).toBe(400);
    expect((await handle(post('script', { idea: 'x'.repeat(40_000) }))).status).toBe(413);
  });
  it('does nothing for anybody who is not signed in, and asks nobody', async () => {
    const asked = accounts(() => ({ body: {} })), handle = createHandler();
    for (const name of ['script', 'episode', 'direct', 'tts']) for (const authorization of ['', 'Bearer x', 'Basic abc']) {
      const res = await handle(post(name, { idea: 'x' }, authorization ? { authorization } : {}));
      expect(res.status).toBe(401);
      expect((await res.json() as any).code).toBe('signin');
    }
    expect(asked).toEqual([]);
  });
  it('passes on what the account says: used up, needs a plan, queue', async () => {
    const lines = [{ text: 'That is my bike!', voice: 'hero' }], authorization = `Bearer ${KEY}`, handle = createHandler();
    accounts((b) => ({ status: 402, body: { code: b.later ? 'plan' : 'limit', error: 'no' } }));
    const used = await handle(post('tts', { lines }, { authorization }));
    expect([used.status, (await used.json() as any).code]).toEqual([402, 'limit']);
    const brief = { mode: 'new', part: 1, rule: 'lying grows your nose', district: 'town', heroName: 'Leo', cast: [], past: [] };
    // Part 2 cannot be passed off as something else.
    for (const trick of [{ mode: 'next' }, { part: 2 }, { past: [{ part: 1, title: 'x' }] }]) expect((await (await handle(post('episode', { brief: { ...brief, ...trick } }, { authorization }))).json() as any).code).toBe('plan');
    accounts(() => ({ status: 429, body: { code: 'queue', error: 'busy', wait: 9 } }));
    const queue = await handle(post('episode', { brief }, { authorization }));
    expect([queue.status, (await queue.json() as any).wait]).toEqual([429, 9]);
  });
  it('stays shut when the accounts server is down', async () => {
    accounts(() => ({ status: 500, body: 'oops' }));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await createHandler()(post('tts', { lines: [{ text: 'Hello there Mia!' }] }, { authorization: `Bearer ${KEY}` }))).status).toBe(503);
    quiet.mockRestore();
  });
  it('keeps the receipt to itself, and hashes the phone and the network', async () => {
    const asked = accounts(() => ({ body: { id: 'g1', receipt: 'secret', again: false, width: 720, watermark: true, account: { used: 1 } } }));
    const res = await createHandler()(post('tts', { lines: [{ text: 'Hello there Mia!' }], silent: true }, { authorization: `Bearer ${KEY}`, 'x-real-ip': '41.90.1.2', 'x-device': 'Tecno' }));
    const text = await res.text();
    expect(text).not.toContain('secret');
    expect(JSON.parse(text)).toEqual({ ticket: { id: 'g1', width: 720, watermark: true, account: { used: 1 } } });
    expect(asked[0].net).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(asked)).not.toMatch(/41\.90|Tecno/);
  });
  it('gives the video back when it cannot be voiced', async () => {
    // Nobody listens here, so the voice service cannot be reached.
    vi.stubEnv('HTTPS_PROXY', 'http://127.0.0.1:1');
    const asked = accounts((b) => ({ body: b.action === 'refund' ? { refunded: true } : { id: 'g1', receipt: 'secret', width: 720, watermark: true, account: {} } }));
    const res = await createHandler()(post('tts', { script: 'My nose grew again.' }, { authorization: `Bearer ${KEY}` }));
    expect(res.status).toBe(502);
    expect(asked.map((b) => [b.action, b.receipt])).toEqual([['start', undefined], ['refund', 'secret']]);
  }, 15_000);
  it('does not even count a script that is too long', async () => {
    const asked = accounts(() => ({ body: { id: 'g1' } }));
    const res = await createHandler()(post('tts', { script: 'word '.repeat(701) }, { authorization: `Bearer ${KEY}` }));
    expect([res.status, (await res.json()).error, asked.length]).toEqual([400, 'The script is too long (701 words, limit 700).', 0]);
  });
  it('the same words are the same video, whatever the voice', () => {
    const a = scriptHash({ lines: [{ text: 'That is my bike!', voice: 'hero' }] });
    expect(scriptHash({ lines: [{ text: 'that is  my bike', voice: 'girl' }], speed: 1.2 })).toBe(a);
    expect(scriptHash({ lines: [{ text: 'That is your bike!', voice: 'hero' }] })).not.toBe(a);
  });
  it('stops floods from one person, then lets them back after ten minutes', async () => {
    accounts(() => ({ status: 402, body: { code: 'limit', error: 'no' } }));
    let clock = 0;
    const handle = createHandler(() => clock);
    const ask = (key: string) => handle(post('script', {}, { 'x-real-ip': '1.1.1.1', authorization: `Bearer ${key}` })).then((r) => r.status);
    const first = [];
    for (let i = 0; i < 61; i++) first.push(await ask(KEY));
    expect(first).toEqual([...Array(60).fill(402), 429]);
    expect(await ask('z'.repeat(43))).toBe(402);
    clock += 11 * 60_000;
    expect(await ask(KEY)).toBe(402);
  });
});
