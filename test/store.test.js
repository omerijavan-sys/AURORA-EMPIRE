import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = readFileSync(new URL('../store.html', import.meta.url), 'utf8');
const links = [...page.matchAll(/<a [^>]*data-package="[^>]*>/g)].map(([tag]) =>
  Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])));

// The Prime Store app refuses a download whose hash differs from the page, so a new APK needs new values.
test('every app file Prime Store serves matches the hash on the page', () => {
  const own = links.filter(link => link.href.startsWith('downloads/'));
  assert.equal(own.length, 13);
  for (const link of own) {
    const file = readFileSync(new URL(`../${link.href}`, import.meta.url));
    assert.equal(link['data-sha256'], createHash('sha256').update(file).digest('hex'), link.href);
    assert.match(link['data-version'], /^[1-9]\d*$/, link.href);
  }
});

test('each app is listed once', () => {
  const names = links.map(link => link['data-package']);
  assert.equal(new Set(names).size, names.length);
});

test('Primegram X is featured above the apps and opens its downloads', () => {
  const feature = page.indexOf('<a class="feature glass" href="#primegram"');
  assert.ok(feature > 0 && feature < page.indexOf('<ul class="apps rows">'));
  assert.match(page, /<dialog class="sheet" id="primegram"/);
});
