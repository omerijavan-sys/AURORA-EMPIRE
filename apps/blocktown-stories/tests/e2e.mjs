// Drives the real app: New Series, refresh, Next Episode, the series page, failures, and an export while using the app.
// The writer and the voice are stubbed. LIVE=1 uses the real Groq and Edge services (needs GROQ_API_KEY) for the series part.
// Run it with: node --import tsx tests/e2e.mjs. Needs: npm run build, Playwright with Chromium, ffmpeg. PART=series or PART=export runs one half.
import { writeFileSync } from 'node:fs';
import { addNotes, readStory } from '../server/writer.ts';
import { NOTES_ONE, NOTES_TWO, ONE, RULE, TWO } from './fixtures/stories.ts';
import { check, download, fakeVoice, inspect, out, results, sleep, start } from './lib.mjs';

const live = process.env.LIVE === '1', part = process.env.PART;
const app = await start({ port: Number(process.env.PORT || 8799), live });
const { page, calls } = app;
/** What the writer would send for this brief. */
const draftFor = (brief) => addNotes(readStory(brief.part === 1 ? ONE : TWO, brief), brief.part === 1 ? NOTES_ONE : NOTES_TWO);
const button = (name) => page.getByRole('button', { name, exact: true });
const words = (s) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w.length > 3).map((w) => w.replace(/(ing|ed|es|s)$/, '')));
const common = new Set([...words('that this with from they them their then than have what when where will would could should your about into just only even still were been because after before everyone someone said like there every town more most very'), '']);
const shared = (a, b) => [...words(a)].filter((w) => words(b).has(w) && !common.has(w));
const memory = () => page.evaluate(() => JSON.parse(localStorage.getItem('blocktown-series') ?? '[]'));
const written = (n) => page.waitForFunction((k) => (JSON.parse(localStorage.getItem('blocktown-series') ?? '[]').at(-1)?.episodes.length ?? 0) >= k && !document.querySelector('.steps .active'), n, { timeout: 120_000 });

async function seriesPart() {
  const briefs = [];
  await page.route('**/api/episode', async (r) => {
    const { brief } = r.request().postDataJSON();
    briefs.push(brief);
    if (live) return r.fallback();
    await sleep(500);
    await r.fulfill({ json: { draft: draftFor(brief), rounds: 1, words: 130, model: 'stub', mended: [] } });
  });
  if (!live) await fakeVoice(page, 40);
  await page.goto(app.url);
  await button('New Series').click();
  const idea = page.locator('.idea span'), first = await idea.textContent();
  await button('Another').click();
  check((await idea.textContent()) !== first, `idea bank: "${first}" then "${await idea.textContent()}"`);
  await page.fill('#idea', live ? process.env.IDEA || 'every lie makes your nose grow' : RULE);
  await page.screenshot({ path: `${out}/ui-new.png` });
  await button('Write Part 1').dblclick();
  check(await button('Writing…').isVisible(), 'the button says "Writing…" at once');
  await written(1);
  check(calls.episode === 1, `a double click writes once (${calls.episode} request)`);
  let [series] = await memory();
  const p1 = series.episodes[0];
  check(/^Part 1: .+\p{Extended_Pictographic}/u.test(p1.title), `title: ${p1.title}`);

  // The words are folded away until somebody wants them.
  const unfold = async () => { await page.locator('.peek').click(); };
  check(await page.locator('.peek').isVisible() && !(await page.locator('.lines').count()), 'a new script is folded away');
  await unfold();
  check((await page.locator('.lines > li').count()) > 9, 'one tap shows every line');

  // Refresh in the middle of the work.
  const line = page.getByLabel('Line 5', { exact: true }), before = await line.inputValue();
  await line.fill('I like my long nose.');
  await sleep(700);
  await page.reload();
  await unfold();
  await line.waitFor();
  check((await line.inputValue()) === 'I like my long nose.' && (await memory())[0].episodes[0].script.includes('I like my long nose.'), 'lines and series are still there after a refresh');
  await line.fill('My honesty is a very long and quiet river of rules and menus.');
  check(await page.getByText(/^Script check · [1-9]/).isVisible(), `the checker objects at once: ${(await page.locator('.lines .why').allTextContents()).join(' ')}`);
  await page.locator('#export').click();
  check(await button('Make it anyway').isVisible(), 'no video from a script that fails the check, unless you insist');
  await page.screenshot({ path: `${out}/ui-check.png` });
  await line.fill(before);
  await page.getByRole('button', { name: /croissant/ }).first().click();
  await page.screenshot({ path: `${out}/ui-line.png` });
  await sleep(700);

  if (live) await sleep(35_000); // the free Groq plan counts per minute
  await button('Write Part 2').click();
  await written(2);
  [series] = await memory();
  const [a, b] = series.episodes, brief = briefs.at(-1);
  console.log(`\n--- ${series.title} ---\n${a.title}  [${a.district}]\n${a.script}\n\n${b.title}  [${b.district}]\n${b.script}\n`);
  writeFileSync(`${out}/series.json`, JSON.stringify(series, null, 2));
  const name = (id) => series.cast.find((c) => c.id === id)?.name;
  check(/^Part 2: .+\p{Extended_Pictographic}/u.test(b.title), `title: ${b.title}`);
  check(brief.past[0].cliffhanger === a.cliffhanger && brief.past[0].summary === a.summary && brief.past[0].changes === a.changes && brief.cast.every((c) => c.relationship), 'Part 2 was written from the summary, the changes, the relationships and the cliffhanger of Part 1');
  const opening = b.script.split('\n').slice(0, 5).join(' '), picked = shared(opening, `${a.cliffhanger} ${a.question}`);
  check(picked.length > 0, `Part 2 opens on the cliffhanger of Part 1 (${picked.join(', ')})`);
  const back = shared(b.script, `${a.joke} ${a.summary} ${a.changes}`);
  check(back.length >= 2, `things from Part 1 come back (${back.slice(0, 8).join(', ')})`);
  check(a.featured.includes(b.returning) && b.featured.includes(b.returning), `returning character: ${name(b.returning)}`);
  check(!!b.newcomer && b.newcomer !== a.newcomer && b.featured.includes(b.newcomer), `new character: ${name(b.newcomer)} (Part 1: ${name(a.newcomer)})`);
  check(a.district !== b.district, `new district: ${a.district}, then ${b.district}`);
  check(a.play.lines.length > 9 && b.play.lines.length > 9 && a.play.lines.every((l) => l.action && l.prop && l.location && l.shot), 'every line has a speaker, an action, a prop, a place and a shot');
  check(b.hook.split(' ').slice(0, 3).join(' ') !== a.hook.split(' ').slice(0, 3).join(' ') && !/^in this town/i.test(b.hook), `different hook: "${a.hook}" / "${b.hook}"`);
  check(b.question.endsWith('?') && b.question !== a.question && b.cliffhanger !== a.cliffhanger, `new cliffhanger question: ${b.question}`);
  check(calls.episode === 2, `two requests for two parts (${calls.episode})`);

  // The same faces on screen, and a picture for the series page.
  for (const [n, e] of [[2, b], [1, a]]) {
    await page.getByRole('button', { name: /^My Series/ }).click();
    await page.getByRole('button', { name: `Open ${e.title}` }).click();
    await button('Preview only').click();
    await page.locator('.bar.playing').waitFor({ timeout: 120_000 });
    await page.screenshot({ path: `${out}/ui-part${n}.png` });
    await button('Stop').click();
    await page.locator('.bar.playing').waitFor({ state: 'detached' });
  }
  await page.getByRole('button', { name: /^My Series/ }).click();
  await sleep(300);
  check((await page.locator('.episodes img').count()) === 2, 'the series page shows a picture and a title for each part');
  check(await page.getByRole('button', { name: /^Continue Series/ }).isVisible(), 'Continue Series button');
  await page.screenshot({ path: `${out}/ui-series.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${out}/ui-mobile.png`, fullPage: true });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no sideways scrolling on a phone');
  await page.setViewportSize({ width: 1280, height: 860 });

  if (!live) {
    // The writer is down, then sends rubbish: a message and a way on, never a blank page.
    for (const answer of [{ status: 502, json: { error: 'Groq did not answer.' } }, { status: 200, contentType: 'application/json', body: '{"draft": {"hook"' }]) {
      await page.route('**/api/episode', (r) => r.fulfill(answer));
      await page.getByRole('button', { name: /^Continue Series/ }).click();
      await page.getByRole('alert').waitFor();
      check(await button('Try again').isVisible() && await button('Generate Video').isVisible(), `writer fails: "${await page.getByRole('alert').locator('p').first().textContent()}" and Try again`);
      await page.getByRole('button', { name: /^My Series/ }).click();
    }
    check((await memory())[0].episodes.length === 2, 'the series is untouched after the failures');
  }
}

async function exportPart() {
  const voice = await fakeVoice(page, 6);
  await page.goto(app.url);
  await button('Paste whole script').click();
  await page.fill('#script', 'Leo: In this town, lying grows your nose!\nMia: Leo! Your nose hit my ball!\nLeo: I never touched that ball!\nMia: Then who opened that door?');
  await button('Check the lines').click();
  check((await page.locator('.lines > li').count()) === 4, 'a pasted dialogue becomes lines');
  await page.selectOption('#quality', '720');
  await page.getByLabel('Quiet background music').uncheck();
  await sleep(2000);

  await page.route('**/api/tts', (r) => r.fulfill({ status: 502, json: { error: 'The voice service did not answer.' } }));
  await page.locator('#export').click();
  await button('Make it anyway').click();
  await button('Make it without a voice').waitFor({ timeout: 30_000 });
  check(true, `voice fails twice: "${await page.getByRole('alert').locator('p').first().textContent()}"`);
  await page.unroute('**/api/tts');
  await fakeVoice(page, 6);

  await button('Try again').click();
  await page.locator('.exporting').waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => /Frame [1-9]/.test(document.querySelector('.exporting').textContent), null, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.exporting').waitFor({ state: 'detached', timeout: 5000 });
  check((await page.locator('.ready').count()) === 0 && (await page.getByRole('alert').count()) === 0, 'Cancel stops the export and leaves no file and no error');

  await page.locator('#export').click();
  await page.waitForFunction(() => /Frame [1-9]/.test(document.querySelector('.exporting')?.textContent ?? ''), null, { timeout: 60_000 });
  await page.getByRole('button', { name: /^My Series/ }).click();
  await sleep(6000);
  const bar = await page.locator('.exporting').textContent();
  check(/\d+%.*Frame [\d,]+ of [\d,]+/.test(bar), `another page of the app is open, the export goes on: ${bar.slice(0, 120)}`);
  // The page stays quick because the work is elsewhere.
  const lag = await page.evaluate(() => new Promise((r) => { let worst = 0, last = performance.now(), n = 0; const go = () => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; if (++n > 200) r(worst); else setTimeout(go, 10); }; go(); }));
  check(lag < 250, `the page answers within ${lag.toFixed(0)} ms during the export`);
  await page.screenshot({ path: `${out}/ui-exporting.png` });
  await page.locator('.exports .toast').waitFor({ timeout: 300_000 });
  check(true, `message when done: ${await page.locator('.exports .toast').textContent()}`);
  await page.screenshot({ path: `${out}/ui-done.png` });
  inspect(await download(page, page.locator('a.download')), { width: 720, voice, name: 'export' });
}

try {
  if (part !== 'export') await seriesPart();
  if (part !== 'series') await exportPart();
  check(app.errors.length === 0, `no page errors ${app.errors.join('; ')}`);
} catch (e) {
  check(false, e.stack);
  await page.screenshot({ path: `${out}/failed.png` }).catch(() => undefined);
  console.log(app.log.slice(-15).join('\n'));
} finally {
  await app.stop();
}
process.exit(results.failed ? 1 : 0);
