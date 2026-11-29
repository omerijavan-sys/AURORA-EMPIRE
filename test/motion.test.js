import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, MODEL } from '../lib/motion.js';

const CODE = 'test-code-1234567';
const request = (body, type = 'application/json') =>
  new Request('http://localhost/api/motion', { method: 'POST', headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const good = { code: CODE, action: 'start', prompt: 'a paper boat', duration: 4, aspect: '16:9', audio: false };
const setup = (overrides = {}) => {
  const started = [];
  const handle = createHandler({
    accessCode: () => CODE,
    failureDelayMs: 0,
    startVideo: async options => { started.push(options); return { operation: { id: 'job' } }; },
    getVideoStatus: async () => ({ status: 'pending' }),
    ...overrides,
  });
  return { handle, started };
};

test('refuses everything when no strong code is configured', async () => {
  for (const code of [undefined, '', 'short']) {
    const { handle, started } = setup({ accessCode: () => code });
    assert.equal((await handle(request({ ...good, code }))).status, 503);
    assert.equal(started.length, 0);
  }
});

test('never starts a paid video with a wrong or missing code', async () => {
  const { handle, started } = setup();
  for (const code of [undefined, '', 'wrong', `${CODE}x`, [CODE, 'x'], { toString: 1 }]) {
    assert.equal((await handle(request({ ...good, code }))).status, 401);
  }
  assert.equal((await handle(request({ action: 'status', operation: {}, code: 'no' }))).status, 401);
  assert.equal(started.length, 0);
});

test('rejects bad input before spending anything', async () => {
  const { handle, started } = setup();
  for (const change of [{ prompt: '  ' }, { prompt: 'x'.repeat(1001) }, { duration: 60 }, { duration: '4' }, { aspect: '1:1' }, { aspect: '__proto__' }, { action: 'other' }]) {
    assert.equal((await handle(request({ ...good, ...change }))).status, 400);
  }
  assert.equal((await handle(request('{', 'application/json'))).status, 400);
  assert.equal((await handle(request(good, 'text/plain'))).status, 415);
  assert.equal(started.length, 0);
});

test('fixes the model, size and count whatever the request says', async () => {
  const { handle, started } = setup();
  const response = await handle(request({ ...good, aspect: '9:16', model: 'expensive/model', resolution: '3840x2160', n: 50 }));
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { operation: { id: 'job' } });
  assert.equal(started[0].model, MODEL);
  assert.equal(started[0].resolution, '720x1280');
  assert.equal(started[0].n, 1);
  assert.equal(started[0].maxRetries, 0);
});

test('explains a billing refusal', async () => {
  const { handle } = setup({ startVideo: async () => { throw Object.assign(new Error('Insufficient funds'), { statusCode: 402 }); } });
  const response = await handle(request(good));
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /credit balance/);
});

test('reports pending and failed jobs, and returns finished video bytes', async () => {
  const ask = async result => {
    const { handle } = setup({ getVideoStatus: async () => result, fetchVideo: async () => new Response('from-url') });
    return handle(request({ code: CODE, action: 'status', operation: { id: 'job' } }));
  };
  assert.equal((await (await ask({ status: 'pending' })).json()).status, 'pending');
  assert.equal((await (await ask({ status: 'error', error: 'blocked prompt' })).json()).status, 'failed');
  const inline = await ask({ status: 'completed', videos: [{ type: 'base64', data: Buffer.from('bytes').toString('base64'), mediaType: 'video/mp4' }] });
  assert.equal(inline.headers.get('content-type'), 'video/mp4');
  assert.equal(await inline.text(), 'bytes');
  assert.equal(await (await ask({ status: 'completed', videos: [{ type: 'url', url: 'https://example.com/v.mp4' }] })).text(), 'from-url');
  assert.equal((await (await ask({ status: 'completed', videos: [] })).json()).status, 'failed');
});
