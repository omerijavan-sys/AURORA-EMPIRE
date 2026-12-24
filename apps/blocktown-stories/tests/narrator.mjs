// One narrator, listening to voices, a whole script, folding the words away, and Generate and Export, on a phone's screen.
// node tests/narrator.mjs. PART=choose, long or export runs one part; VOICE=real uses the real voice.
import { check, download, fakeVoice, inspect, out, results, sleep, start, pick } from './lib.mjs';

const app = await start({ port: Number(process.env.PORT || 8806) });
const { page, errors } = app, part = process.env.PART;
const button = (name) => page.getByRole('button', { name, exact: true });
const shot = (name, more = {}) => page.screenshot({ path: `${out}/one-${name}.png`, ...more });
const asked = [];
page.on('request', (r) => { if (r.url().endsWith('/api/tts')) asked.push(r.postDataJSON()); });
await page.setViewportSize({ width: 390, height: 844 });
await page.addInitScript(() => { window.heard = []; const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.addEventListener('timeupdate', () => { if (this.currentTime > 0.2 && !window.heard.includes(this)) window.heard.push(this); }); return play.call(this); }; });
const heard = () => page.evaluate(() => window.heard.map((a) => ({ file: a.src.split('/').pop(), playing: !a.paused, rate: a.playbackRate })));
const talk = 'Leo: In this town, lying grows your nose!\nMia: Leo! Your nose hit my ball!\nLeo: I never touched that ball!\nMia: Then who opened that door?';
const until = (f, ms = 30_000) => page.waitForFunction(f, null, { timeout: ms });

async function choose() {
  await fakeVoice(page, 6);
  await page.goto(app.url);
  check(/Every character/.test(await page.locator('#set-reader .line').textContent()), 'characters speak for themselves until somebody chooses otherwise');
  await button('Paste whole script').click();
  await page.fill('#script', talk);
  await pick(page, 'reader', 'One narrator');
  const names = await page.locator('.voices .name b').allTextContents();
  check(names.length === 16 && names[0] === 'Viral storyteller' && names.includes('Kenyan storyteller') && names.includes('Swahili storyteller'), `${names.length} voices to choose from: ${names.join(', ')}`);
  await pick(page, 'speed'); check((await page.locator('.choices').count()) === 1, 'one list is open at a time');
  await page.locator('#speed').fill('1.2');
  await pick(page, 'voice'); await shot('voices');
  await button('Listen to Viral storyteller 2').click(); await until(() => window.heard.length === 1);
  await button('Listen to Kenyan storyteller').click(); await until(() => window.heard.length === 2);
  const all = await heard();
  check(all[0].file === 'ava.mp3' && !all[0].playing && all[1].file === 'asilia.mp3' && all[1].playing, 'a sample plays, and the next one stops it');
  check(all[1].rate === 1.2, 'samples play at the speed of the video');
  await pick(page, 'voice', 'Kenyan storyteller');
  check((await page.locator('.choices').count()) === 0 && !(await heard())[1].playing && /Kenyan storyteller/.test(await page.locator('#set-voice .line').textContent()), 'choosing closes the list, stops the sample and shows the voice');
  const tall = (await page.locator('.settings').boundingBox()).height;
  check(tall < 310, `all six settings together are ${tall.toFixed(0)} px high`);
  await pick(page, 'caption'); check((await page.locator('#set-caption .name').count()) > 1, 'captions are a list too'); await shot('captions'); await pick(page, 'caption', 'Bold yellow');
  check(asked.length === 0, 'listening and choosing asks nothing of the server');
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no sideways scrolling');

  // Folding the words away.
  await button('Hide the words').click();
  check(!(await page.locator('#script').count()) && /Show and edit the words/.test(await page.locator('.peek').textContent()), 'the words are hidden');
  await page.locator('.peek').scrollIntoViewIfNeeded(); await shot('hidden');
  await page.locator('.peek').click(); check((await page.inputValue('#script')) === talk, 'and come back as they were');
  await sleep(600); await page.reload(); await page.locator('.peek').waitFor();
  check(/One narrator/.test(await page.locator('#set-reader .line').textContent()) && /Kenyan/.test(await page.locator('#set-voice .line').textContent()), 'the narrator and the voice are remembered');
  await page.locator('.peek').click(); check((await page.inputValue('#script')) === talk, 'so is the script');

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((t) => navigator.clipboard.writeText(`${t}\nLeo: Not me!`), talk);
  await button('Paste from clipboard').click(); await until(() => /Not me!$/.test(document.querySelector('#script').value));
  check(true, 'one tap pastes from the clipboard');
  await page.fill('#script', 'word '.repeat(701)); await button('Generate Video').click();
  check(/701 words. One video holds 700/.test(await page.locator('.notice.error').textContent()) && asked.length === 0, 'a script that is too long is refused, not cut');
}

const story = Array.from({ length: 42 }, (_, i) => ['My shadow waved at my mom this morning.', 'I told her I was sick, but my nose grew again and hit the door!', 'Then Grandma came out of the bakery and laughed.', 'Nobody in the market knew what to say about it.'][i % 4].replace(/\.$/, ` on day ${i + 1}.`)).join(' ');
async function long() {
  const n = story.split(' ').length;
  if (process.env.VOICE !== 'real') await fakeVoice(page, n / 2.7);
  await page.goto(app.url); await button('Paste whole script').click(); await page.fill('#script', `**My story** 😱\n[music]\n${story}`); await pick(page, 'reader', 'One narrator');
  await sleep(2000); const began = Date.now();
  await button('Generate Video').click();
  await page.locator('.bar.playing, .notice.error').first().waitFor({ timeout: 110_000 });
  if (await page.locator('.notice.error').count()) throw new Error(await page.locator('.notice.error').textContent());
  check(true, `a whole script of ${n} words is ready after ${((Date.now() - began) / 1000).toFixed(0)} s: ${await page.locator('.words .count').first().textContent()}`);
  check(asked.length === 1 && asked[0].script.startsWith('My story') && asked[0].script.endsWith(story.slice(-60)) && !/music|\*|😱/.test(asked[0].script), 'every word is sent, without the marks');
  check(app.calls.direct === 1, 'the AI director is asked once, and without it the story is made all the same');
  const words = await page.locator('.shots pre').textContent().then((t) => t.split('\n').length);
  check(words > 40, `${words} shots for it`);
  await sleep(6000); await page.locator('.preview').screenshot({ path: `${out}/one-long.png` });
  await button('Stop').click(); await page.locator('.bar.playing').waitFor({ state: 'detached' });
  console.log(await page.locator('.notice.warn').allTextContents());
}

async function exporting() {
  const voice = await fakeVoice(page, 5);
  await page.goto(app.url); await button('Paste whole script').click(); await page.fill('#script', talk); await pick(page, 'reader', 'One narrator');
  await pick(page, 'voice', 'Kenyan presenter');
  await pick(page, 'size', '720p'); await page.getByLabel('Background music').uncheck(); await sleep(2000);
  await button('Generate Video').click(); await page.locator('.bar.playing').waitFor({ timeout: 60_000 });
  check(asked.length === 1 && asked[0].voice === 'chilemba' && asked[0].lines.length === 4 && asked[0].lines.every((l) => l.voice === 'narrator') && !/Leo:/.test(JSON.stringify(asked[0].lines)), 'one narrator reads every line of the dialogue, without the names');
  check(await page.locator('#export').isEnabled() && !(await page.locator('.exporting').count()), 'Generate plays the video and makes no file yet');
  await sleep(700); await shot('playing');
  await page.locator('#export').click(); await page.locator('.exporting').waitFor({ timeout: 10_000 });
  check(asked.length === 1, 'Export, also while it plays, saves that same video: nothing is made or counted again');
  await page.locator('.exports .toast').waitFor({ timeout: 400_000 });
  await page.locator('#export').scrollIntoViewIfNeeded(); await shot('exported');
  inspect(await download(page, page.locator('a.download')), { width: 720, voice, name: 'export' });
  check(await page.locator('.quick').isVisible(), 'on a phone there is an Export button under the picture too');
  await button('Play it again').click(); await page.locator('.bar.playing').waitFor({ timeout: 5000 }); await button('Stop').click(); await page.locator('.bar.playing').waitFor({ state: 'detached' });
  check(asked.length === 1, 'playing it again makes nothing new');
  await pick(page, 'reader', 'Every character'); check(!(await page.locator('.quick').count()) && await button('Generate Video').isVisible(), 'after a change it has to be generated again');
  await button('Generate Video').click(); await button('Make it anyway').click(); await page.locator('.bar.playing').waitFor({ timeout: 60_000 });
  check(new Set(asked[1].lines.map((l) => l.voice)).size === 2 && !asked[1].lines.some((l) => l.voice === 'narrator'), 'characters have their own voices again');
}

try {
  if (!part || part === 'choose') await choose();
  if (!part || part === 'long') await long();
  if (!part || part === 'export') await exporting();
  check(errors.length === 0, `no page errors ${errors.join('; ')}`);
} catch (e) { check(false, e.stack); await shot(`stopped-${part}`).catch(() => undefined); console.log(app.log.slice(-10).join('\n')); } finally { await app.stop(); }
process.exit(results.failed ? 1 : 0);
