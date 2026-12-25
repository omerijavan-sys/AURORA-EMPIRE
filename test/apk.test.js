import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../admin/apk.js';

const page = readFileSync(new URL('../store.html', import.meta.url), 'utf8');
const links = [...page.matchAll(/<a [^>]*data-package="[^>]*>/g)].map(([tag]) =>
  Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])));

// The review page trusts this reader, so it has to agree with every app the store already serves.
test('the APK reader finds the package and version of every app in the store', async () => {
  for (const link of links.filter(link => link.href.startsWith('downloads/'))) {
    const file = readFileSync(new URL(`../${link.href}`, import.meta.url));
    const got = await globalThis.readApk(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    assert.equal(got.package, link['data-package'], link.href);
    assert.equal(got.versionCode, Number(link['data-version']), link.href);
  }
});

test('a file that is not an app is refused', async () => {
  await assert.rejects(globalThis.readApk(new Uint8Array(100).buffer), /not a readable/);
});
