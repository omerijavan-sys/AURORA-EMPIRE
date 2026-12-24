// Turns the web game (../../aurafighters/index.html) into a page that works with no internet,
// for the Android app: Three.js and the fonts go inside the page, so nothing loads from a CDN.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';

const here = new URL('./', import.meta.url);
const read = p => readFileSync(new URL(p, here));
let html = read('../../aurafighters/index.html').toString();

const vendor = (await build({ entryPoints: [new URL('vendor.js', here).pathname], bundle: true, minify: true, format: 'iife', globalName: '__AFV', target: 'es2020', write: false, legalComments: 'none' })).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const font = (family, weight, file) => `@font-face{font-family:${family};font-style:normal;font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${read(file).toString('base64')}) format('woff2')}`;
const fonts = [
  font('Bungee', 400, 'node_modules/@fontsource/bungee/files/bungee-latin-400-normal.woff2'),
  font('Fredoka', 500, 'node_modules/@fontsource/fredoka/files/fredoka-latin-500-normal.woff2'),
  font('Fredoka', 600, 'node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff2'),
  font('Fredoka', 700, 'node_modules/@fontsource/fredoka/files/fredoka-latin-700-normal.woff2')
].join('');

const swap = (from, to) => { if (!html.includes(from)) throw new Error('not found in the web game: ' + from); html = html.replace(from, () => to); };
swap('<link rel="preconnect" href="https://fonts.googleapis.com">\n', '');
html = html.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>\n/, () => `<style>${fonts}</style>\n`);
html = html.replace(/<script type="importmap">[^<]*<\/script>\n/, '');
swap('<script id="core">', `<script>${vendor}</script>\n<script id="core">`);
swap("THREE = await import('three');", 'THREE = window.__AFV;');
swap("({ RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js'));", '({ RoundedBoxGeometry } = window.__AFV);');
swap('AURA FIGHTERS needs an internet connection the first time it opens, to fetch Three.js from cdn.jsdelivr.net. Check the connection and reload the page.', 'Please reinstall AURA FIGHTERS from the Prime Store.');
if (/https:\/\/(cdn\.jsdelivr|fonts\.g)/.test(html)) throw new Error('the offline page still loads something from the internet');

mkdirSync(new URL('build/assets/', here), { recursive: true });
writeFileSync(new URL('build/assets/index.html', here), html);
copyFileSync(new URL('node_modules/three/LICENSE', here), new URL('build/assets/LICENSE-three.txt', here));
copyFileSync(new URL('node_modules/@fontsource/bungee/LICENSE', here), new URL('build/assets/LICENSE-bungee.txt', here));
copyFileSync(new URL('node_modules/@fontsource/fredoka/LICENSE', here), new URL('build/assets/LICENSE-fredoka.txt', here));
console.log(`build/assets/index.html: ${(html.length / 1024).toFixed(0)} KB`);
