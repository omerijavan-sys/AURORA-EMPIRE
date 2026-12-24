import test from 'node:test';
import assert from 'node:assert/strict';

/* film-dub's translator, with the AI services played by this file. */
const keys = { ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g' };
globalThis.Deno = { env: { get: (k) => keys[k] } };
let gemini; let asked;
globalThis.fetch = async (u, init) => {
  if (String(u).includes('anthropic')) return new Response('credit balance is too low', { status: 400 });
  const lines = JSON.parse(JSON.parse(init.body).messages[1].content);
  asked.push(Object.keys(lines).length);
  const answer = gemini(lines, asked.length);
  return answer === null ? new Response('busy', { status: 503 }) : new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }));
};
const { translate } = await import('../apps/aurora-cinema/supabase/functions/_shared/translate.ts');
const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`);
const say = (l, skip = []) => JSON.stringify(Object.fromEntries(Object.entries(l).filter(([k]) => !skip.includes(Number(k))).map(([k, t]) => [k, `T ${t}`])));
const run = (f) => { asked = []; gemini = f; return translate(lines, 'English'); };
const all = lines.map((l) => `T ${l}`);

test('every line comes back at its own place', async () => {
  assert.deepEqual(await run((l) => '```json\n' + say(l) + '\n```'), all);
  assert.deepEqual(asked, [20, 20]);
});
test('a line the AI leaves out is asked for again, and the others stay where they are', async () => {
  assert.deepEqual(await run((l) => say(l, Object.keys(l).length === 20 ? [7] : [])), all);
  assert.deepEqual(asked, [20, 20, 1, 1]);
});
test('a line that never comes stays empty; more than a few is a failure', async () => {
  const out = await run((l) => say(l, [7]));
  assert.equal(out.filter((x) => !x).length, 2); assert.equal(out[7], 'T line 7');
  await assert.rejects(run((l) => say(l, [1, 2, 3, 4, 5])));
  await assert.rejects(run(() => null));
  await assert.rejects(run(() => 'Sorry, I can’t.'));
});
test('a busy answer is followed by another try', async () => { assert.deepEqual(await run((l, n) => (n <= 2 ? null : say(l))), all); });
