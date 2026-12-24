import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';

execFileSync('node', ['make-offline.mjs'], { cwd: new URL('..', import.meta.url) });
const page = readFileSync(new URL('../build/assets/index.html', import.meta.url), 'utf8');

test('the Android page loads nothing from the internet', () => {
  assert.doesNotMatch(page, /<script[^>]+src=/);
  assert.doesNotMatch(page, /<link[^>]+href="https?:/);
  assert.doesNotMatch(page, /import\(['"]three/);
  assert.match(page, /THREE = window\.__AFV;/);
});

test('the Android page still holds the game and its rules', () => {
  assert.match(page, /<title>AURA FIGHTERS<\/title>/);
  assert.match(page, /<script id="core">/);
  assert.match(page, /window\.gameBack =/);
});
