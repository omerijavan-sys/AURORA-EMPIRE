import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { APPS, SITE, build } from '../scripts/app-pages.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const fileFor = path => (path.endsWith('/') ? `${path}index.html` : path).replace(/^\//, '');
const sitemap = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);

test('app pages and sitemap are up to date with store.html (run: node scripts/app-pages.mjs)', () => {
  for (const [path, contents] of Object.entries(build())) assert.equal(read(path), contents, path);
});

test('every page in the sitemap has its own title, description and canonical address', () => {
  // App pages, plus: home, experience, store, motion, vibe, dare, browser, and the six legal pages.
  assert.equal(sitemap.length, APPS.length + 13);
  const titles = new Set();
  const descriptions = new Set();
  for (const url of sitemap) {
    assert.ok(url.startsWith(`${SITE}/`), url);
    const html = read(fileFor(url.slice(SITE.length)));
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert.ok(title && title.length <= 65, `title of ${url}: ${title}`);
    assert.ok(description && description.length >= 70 && description.length <= 160, `description of ${url}: ${description?.length}`);
    assert.equal(html.match(/<link rel="canonical" href="([^"]+)"/)?.[1], url);
    assert.doesNotMatch(html, /noindex/);
    titles.add(title);
    descriptions.add(description);
  }
  assert.equal(titles.size, sitemap.length);
  assert.equal(descriptions.size, sitemap.length);
});

test('structured data parses and claims no ratings', () => {
  for (const url of sitemap) {
    for (const [, block] of read(fileFor(url.slice(SITE.length))).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      assert.doesNotThrow(() => JSON.parse(block), url);
      assert.doesNotMatch(block, /aggregateRating|ratingValue|"review"/, url);
    }
  }
});

test('links and pictures on the home, store and app pages point at files that exist', () => {
  const pages = ['index.html', 'store.html', 'motion.html', ...APPS.map(app => `get/${app.slug}.html`)];
  for (const page of pages) {
    for (const [, target] of read(page).matchAll(/\b(?:href|src)="([^"]*)"/g)) {
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const path = target.split(/[?#]/)[0];
      const file = path.startsWith('/') ? fileFor(path) : fileFor(new URL(path, `${SITE}/${page}`).pathname);
      assert.ok(existsSync(new URL(`../${file || 'index.html'}`, import.meta.url)), `${page} → ${target}`);
    }
  }
});

test('the home page links to every app page, and the Netlify build copies them', () => {
  const home = read('index.html');
  for (const app of APPS) assert.ok(home.includes(`href="get/${app.slug}.html"`), app.slug);
  assert.match(read('netlify.toml'), /cp -r [^\n]*\bget\b[^\n]*dist\//);
});
