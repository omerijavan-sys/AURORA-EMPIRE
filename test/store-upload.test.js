import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stripTypeScriptTypes } from 'node:module';

// The upload function guards what the store serves, so it is run here against a pretend Supabase.
const ID = '11111111-1111-4111-8111-111111111111';
const files = new Map();
const db = { admin: true, listed: true, published: null };
const createClient = (url, key, options = {}) => ({
  rpc: async (name, args) => {
    const isAdmin = options.global?.headers.Authorization === 'Bearer admin';
    if (name === 'store_submission_admin_path') return isAdmin ? { data: 'dev/a.apk' } : { error: { message: 'Admins only' } };
    if (name === 'store_publish') { db.published = args; return {}; }
    if (name === 'store_listing_file') return { data: db.listed ? { path: 'published/x.apk', name: 'My App!', version: '1.0' } : null };
    return { error: { message: name } };
  },
  storage: { from: () => ({
    copy: async (from, to) => (files.has(to) ? { error: { message: 'exists' } } : (files.set(to, files.get(from)), {})),
    download: async path => (files.has(path) ? { data: new Blob([files.get(path)]) } : { error: { message: 'no' } }),
    remove: async paths => { paths.forEach(path => files.delete(path)); return {}; },
    createSignedUrl: async (path, seconds, extra) => ({ data: { signedUrl: `signed:${path}:${extra?.download}` } }),
  }) },
});

let handler;
globalThis.Deno = { env: { get: name => name }, serve: fn => { handler = fn; } };
globalThis.pretendSupabase = createClient;
const source = readFileSync(new URL('../backend/functions/store-upload/index.ts', import.meta.url), 'utf8')
  .replace(/^import \{ createClient \}.*$/m, 'const createClient = globalThis.pretendSupabase;');
await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(source))}`);

const send = async (body, auth) => {
  const response = await handler(new Request('http://x', { method: 'POST', headers: auth ? { Authorization: auth } : {}, body: JSON.stringify({ id: ID, ...body }) }));
  return { status: response.status, ...(await response.json()) };
};
const sha = text => createHash('sha256').update(text).digest('hex');

test('only an admin can publish', async () => {
  files.set('dev/a.apk', 'checked');
  assert.equal((await send({ action: 'publish', sha256: sha('checked') })).status, 401);
  assert.equal((await send({ action: 'publish', sha256: sha('checked') }, 'Bearer someone')).status, 403);
  assert.equal(db.published, null);
});

test('a file swapped after it was checked is not published', async () => {
  files.set('dev/a.apk', 'swapped');
  assert.equal((await send({ action: 'publish', sha256: sha('checked') }, 'Bearer admin')).status, 409);
  assert.equal(db.published, null);
  assert.equal(files.has(`published/${ID}/${sha('checked')}.apk`), false);
});

test('the checked file is copied out of the developer’s reach and published', async () => {
  files.set('dev/a.apk', 'checked');
  assert.equal((await send({ action: 'publish', sha256: sha('checked'), package: 'com.a.b', versionCode: 1 }, 'Bearer admin')).status, 200);
  files.set('dev/a.apk', 'swapped later');
  assert.equal(files.get(`published/${ID}/${sha('checked')}.apk`), 'checked');
  assert.equal(db.published.p_sha256, sha('checked'));
});

test('anyone can get a listed app, and only a listed one', async () => {
  assert.equal((await send({ action: 'get' })).url, 'signed:published/x.apk:My-App-1.0.apk');
  db.listed = false;
  assert.equal((await send({ action: 'get' })).status, 404);
});
