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
  assert.equal(own.length, 36);
  for (const link of own) {
    const file = readFileSync(new URL(`../${link.href}`, import.meta.url));
    assert.equal(link['data-sha256'], createHash('sha256').update(file).digest('hex'), link.href);
    assert.match(link['data-version'], /^[1-9]\d*$/, link.href);
  }
});

// Windows installers are plain download links (no package name), so they get their own check.
test('every Windows download matches the hash on the page', () => {
  const tags = [...page.matchAll(/<a [^>]*href="downloads\/[^"]+\.exe"[^>]*>/g)].map(([tag]) =>
    Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])));
  assert.ok(tags.some(tag => tag.href === 'downloads/Aurora-Browser-Windows.exe'), 'Aurora Browser has a Windows download');
  for (const tag of tags) {
    const file = readFileSync(new URL(`../${tag.href}`, import.meta.url));
    assert.equal(tag['data-sha256'], createHash('sha256').update(file).digest('hex'), tag.href);
    assert.match(tag['data-version'], /^\d+\.\d+\.\d+$/, tag.href);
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

// The reviews database refuses apps it doesn't know, so a new listing has to be added to its list too.
test('every app with reviews is on the list the reviews database accepts', () => {
  const sql = readFileSync(new URL('../backend/store-reviews/allow-every-app.sql', import.meta.url), 'utf8');
  for (const [, id] of page.matchAll(/data-reviews="([^"]+)"/g)) assert.ok(sql.includes(`''${id}''`), id);
});
