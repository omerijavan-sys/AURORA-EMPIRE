import { describe, expect, it } from 'vitest';
import { createHandler } from '../server/web';

const post = (action: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://site.test/api/blocktown?do=${action}`, { method: 'POST', headers: { 'content-type': 'application/json', host: 'site.test', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('website function', () => {
  it('refuses other sites, unknown actions and bad bodies', async () => {
    const handle = createHandler();
    expect((await handle(post('script', { idea: 'x' }, { origin: 'https://elsewhere.test' }))).status).toBe(403);
    expect((await handle(post('delete', {}))).status).toBe(404);
    expect((await handle(post('script', '{'))).status).toBe(400);
    expect((await handle(post('script', { idea: 'x'.repeat(40_000) }))).status).toBe(413);
    expect((await handle(post('script', {}, { origin: 'https://site.test' }))).status).toBe(400);
  });
  it('limits each visitor, then lets them back after ten minutes', async () => {
    let clock = 0;
    const handle = createHandler(() => clock);
    const ask = (ip: string) => handle(post('script', {}, { 'x-real-ip': ip })).then((r) => r.status);
    const first = [];
    for (let i = 0; i < 9; i++) first.push(await ask('1.1.1.1'));
    expect(first).toEqual([...Array(8).fill(400), 429]);
    expect(await ask('2.2.2.2')).toBe(400);
    clock += 11 * 60_000;
    expect(await ask('1.1.1.1')).toBe(400);
  });
});
