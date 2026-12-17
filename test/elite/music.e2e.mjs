// Music on posts: "Add music" on New post finds PrimeGram's music (songs uploaded to PrimeGram, then the Audius
// catalogue, as in PrimeGram X) and saves the song in PrimeGram X's columns. In the feed, a post's song plays when the
// post is on screen and sound is on, and it is in the same one-at-a-time queue as videos and stories.
// Also checks the Instagram Lite-style Settings: search, and the Sound switch.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, SHOTS, FIXTURES, PUBLIC, U2, ME } from './harness.mjs';

const SONG = fs.readFileSync(path.join(FIXTURES, 'song.wav'));
/** Answers like a real file host: with byte ranges, so the song can be played from its start point. */
const audio = r => {
  const range = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range || '');
  const head = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' };
  if (!range) return r.fulfill({ status: 200, contentType: 'audio/wav', headers: head, body: SONG });
  const from = Number(range[1]), to = range[2] ? Math.min(Number(range[2]), SONG.length - 1) : SONG.length - 1;
  return r.fulfill({ status: 206, contentType: 'audio/wav', headers: { ...head, 'content-range': `bytes ${from}-${to}/${SONG.length}` }, body: SONG.subarray(from, to + 1) });
};
const AUDIUS_HOST = 'https://discovery.audius.test';
const audiusTrack = (id, title, artist, duration = 180) => ({ id, title, user: { name: artist }, artwork: null, duration, is_streamable: true });

const data = () => {
  const d = sampleData();
  d.music_tracks = [{ id: 't1', user_id: U2, title: 'Malaika', artist: 'Fadhili William', audio_url: `${PUBLIC}songs/malaika.wav`, cover_url: null, duration: 200, created_at: new Date().toISOString() }];
  // A photo post with a song, first in the feed.
  d.posts.unshift({ id: 'post-song', user_id: U2, caption: 'Sunday vibes', media_url: `${PUBLIC}${U2}/9.jpg`, media_type: 'image', media_items: null, thumbnail_url: null,
    likes_count: 2, hide_likes: false, allow_comments: true, visibility: 'public', location: null, is_adult: false, created_at: new Date().toISOString(),
    music_title: 'Malaika', music_artist: 'Fadhili William', music_url: `${PUBLIC}songs/malaika.wav`, music_start: 1, music_len: 30, music_volume: 1 });
  d.posts.push({ id: 'story-1', user_id: U2, media_type: 'story', media_url: `${PUBLIC}${U2}/s.jpg`, thumbnail_url: null, caption: 'Story', music_title: null, music_artist: null,
    is_adult: false, visibility: 'public', created_at: new Date(Date.now() - 60e3).toISOString() });
  return d;
};

const site = await serve();
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = watchErrors(page);
await login(page);
const db = await fakeSupabase(page, data());
const searches = [];
// The Audius catalogue (no key needed), pretended here.
await page.route('https://api.audius.co/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ data: [AUDIUS_HOST] }) }));
await page.route(`${AUDIUS_HOST}/**`, r => {
  const u = new URL(r.request().url());
  if (u.pathname.endsWith('/stream')) return audio(r);
  searches.push(u.pathname + u.search);
  const list = u.pathname.endsWith('/trending') ? [audiusTrack('a1', 'Sura Yako', 'Sauti Sol'), audiusTrack('a2', 'Malaika', 'Somebody else')]
    : [audiusTrack('a3', `Result for ${u.searchParams.get('query')}`, 'Audius artist')];
  return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ data: list }) });
});
await page.route('**/storage/v1/object/public/media/songs/**', audio);

/* ---------- New post: Add music ---------- */
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#mAdd');
await page.click('#mAdd');
await page.waitForSelector('.m-song');
const titles = await page.locator('.m-pick b').allTextContents();
ok(titles[0] === 'Malaika' && titles.includes('Sura Yako'), `picker lists PrimeGram's own songs first, then trending: ${titles.join(', ')}`);
ok(titles.filter(t => t === 'Malaika').length === 1, 'a song with the same title is listed once');
ok(searches.some(s => /\/v1\/tracks\/trending\?.*app_name=Primegram/.test(s)), 'trending asked with app_name=Primegram, as PrimeGram X does');
await page.fill('#mQ', 'sauti');
await page.waitForFunction(() => /Result for sauti/.test(document.getElementById('mList')?.textContent || ''));
ok(searches.some(s => /\/v1\/tracks\/search\?query=sauti/.test(s)), 'typing searches the catalogue');
await page.fill('#mQ', '');
await page.waitForFunction(() => /Malaika/.test(document.getElementById('mList')?.textContent || ''));
await page.click('.m-play[data-i="0"]');
await page.waitForTimeout(400);
ok(await page.textContent('.m-play[data-i="0"]') === '❚❚', 'preview button plays the song');
await page.click('.m-pick[data-i="0"]');
await page.waitForSelector('.m-chosen');
ok(/Malaika/.test(await page.textContent('.m-chosen')), 'the chosen song shows');
await page.$eval('#mStart', el => { el.value = '42'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
ok(/0:42/.test(await page.textContent('.m-start')), 'start point can be chosen');
await page.screenshot({ path: path.join(SHOTS, 'music-picker.png'), fullPage: true });
await page.fill('#caption', 'With a song');
await page.click('#share');
await page.waitForFunction(() => location.hash === '#/feed');
const saved = db.data.posts.find(p => p.caption === 'With a song');
ok(saved && saved.music_title === 'Malaika' && saved.music_artist === 'Fadhili William' && saved.music_url === `${PUBLIC}songs/malaika.wav`
  && saved.music_start === 42 && saved.music_len === 30 && saved.music_volume === 1 && saved.music_youtube_id === 'up_t1',
  `saved in PrimeGram X's columns: ${JSON.stringify(saved && Object.fromEntries(Object.entries(saved).filter(([k]) => k.startsWith('music'))))}`);

// A video post keeps its own sound: no music there.
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#mAdd');
await page.setInputFiles('#videoFile', path.join(FIXTURES, 'clip.mp4'));
await page.waitForSelector('#videoBox video');
ok(await page.isHidden('#musicBox'), 'no Add music on a video post');

/* ---------- Feed: the song plays, one thing at a time ---------- */
const playing = () => page.evaluate(() => [...document.querySelectorAll('video, audio')].filter(m => !m.paused).map(m => m.className || m.tagName));
const song = () => page.evaluate(() => { const a = document.querySelector('.post[data-id=post-song] audio.auto-song'); return a && { paused: a.paused, t: a.currentTime }; });
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-song] .music-btn');
ok(/♪ Malaika · Fadhili William/.test(await page.textContent('.post[data-id=post-song] .post-head')), 'the song shows under the name');
await page.waitForTimeout(800);
ok(!(await song()), 'sound off: the song does not play by itself');
ok(await page.textContent('.post[data-id=post-song] .music-btn') === '🔇', 'the post shows 🔇');
await page.click('.post[data-id=post-song] .music-btn');
await page.waitForFunction(() => { const a = document.querySelector('.post[data-id=post-song] audio.auto-song'); return a && !a.paused; }, null, { timeout: 8000 }).catch(() => {});
let s = await song();
ok(s && !s.paused, 'tap 🔇: sound on, the song plays');
await page.waitForTimeout(800); s = await song();
ok(s && s.t >= 0.9, `it plays from music_start (${s?.t?.toFixed(1)} s)`);
ok(await page.textContent('.post[data-id=post-song] .music-btn') === '🔊', 'the button shows 🔊');
ok(await page.evaluate(() => localStorage.getItem('elite:sound')) === '1', 'the app-wide sound setting is now on');
ok((await playing()).length === 1, `only the song plays: ${await playing()}`);
await page.screenshot({ path: path.join(SHOTS, 'music-feed.png') });

// A story on top: the song stops; closing it lets the song play again.
await page.evaluate(() => document.querySelector('button.story-dot[data-i]:not([aria-label="Your story"])').click());
await page.waitForSelector('.story-viewer');
await page.waitForTimeout(500);
ok((await playing()).length === 0 && !(await song()), 'story open: the song stops');
await page.click('.story-close');
await page.waitForFunction(() => { const a = document.querySelector('.post[data-id=post-song] audio.auto-song'); return a && !a.paused; }, null, { timeout: 8000 }).catch(() => {});
ok((await song())?.paused === false, 'story closed: the song plays again');

// Scroll to the video: the song stops and the video plays instead, never both.
await page.evaluate(() => document.querySelector('.post[data-id=post-video] .media.video').scrollIntoView({ block: 'center' }));
await page.waitForSelector('.post[data-id=post-video] video.auto', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(800);
const now = await playing();
ok(!(await song()) && now.length === 1 && /auto/.test(now[0]), `scrolled to a video: the video plays, the song stopped (${now})`);
await page.evaluate(() => document.querySelector('.post[data-id=post-song]').scrollIntoView({ block: 'start' }));
await page.waitForFunction(() => { const a = document.querySelector('.post[data-id=post-song] audio.auto-song'); return a && !a.paused; }, null, { timeout: 8000 }).catch(() => {});
ok((await song())?.paused === false && (await playing()).length === 1, 'back on the post: its song plays again, alone');
// Tap 🔊: sound off, song stops.
await page.click('.post[data-id=post-song] .music-btn');
await page.waitForTimeout(300);
ok(!(await song()) && await page.textContent('.post[data-id=post-song] .music-btn') === '🔇', 'tap 🔊: sound off, the song stops');

// Data saver: nothing plays by itself, songs included.
await page.evaluate(() => { localStorage.setItem('elite:sound', '1'); localStorage.setItem('elite:data-saver', '1'); });
await page.goto('about:blank');
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-song] .music-btn');
await page.waitForTimeout(1200);
ok(!(await song()), 'data saver: the song waits');
await page.evaluate(() => localStorage.removeItem('elite:data-saver'));

/* ---------- Settings, Instagram Lite style ---------- */
await page.goto(`${site.url}/elite/#/settings`);
await page.waitForSelector('.ig-settings #logout');
ok(await page.textContent('.ig-top h2') === 'Settings and activity', 'Settings is titled like Instagram Lite');
ok(await page.locator('.ig-sec .ig-h').count() >= 6 && await page.locator('.ig-row svg.ig-ic').count() >= 10, 'sections of rows with icons');
await page.fill('#setSearch', 'dark');
const shown = await page.locator('.ig-row:visible').allTextContents();
ok(shown.length === 1 && /Dark mode/.test(shown[0]), `search "dark" shows only Dark mode: ${shown.length}`);
await page.fill('#setSearch', 'zzzz');
ok(await page.isVisible('#setNone'), 'search with no match says No results');
await page.fill('#setSearch', '');
ok(await page.isChecked('#soundPref'), 'Sound switch shows the app-wide setting');
await page.click('label:has(#soundPref)');
ok(await page.evaluate(() => localStorage.getItem('elite:sound')) === '0', 'Sound switch turns sound off for the whole app');
ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Settings fits the screen');
await page.screenshot({ path: path.join(SHOTS, 'settings-ig.png'), fullPage: true });

ok(errors.length === 0, `music: no errors ${errors.join(' | ')}`);
ok(db.unknown.filter(u => !/rpc|auth/.test(u)).length === 0, `no unknown database calls ${db.unknown.join(' | ')}`);
summary('music');
await browser.close(); site.close();
