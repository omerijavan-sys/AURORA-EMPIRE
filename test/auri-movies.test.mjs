// Auri's Movies section: only public-domain films stream from the Internet Archive, and only whole films count as whole films.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { heardTo, quietest, RATE, silent, wav } from '../apps/aurora-cinema/src/lib/movies/sound.ts';
import { heardLines, wavSeconds } from '../apps/aurora-cinema/supabase/functions/_shared/heard.ts';
import { partCount, speakingRate, spokenLines } from '../apps/aurora-cinema/supabase/functions/_shared/dub.ts';
import { fileChoices, isExpired, isSameFilm, newestExpiredYear, pickFile, plainName, toVtt } from '../apps/aurora-cinema/src/lib/movies/archiveService.ts';
import { filmName, isNollywood, toFilms } from '../apps/aurora-cinema/src/lib/movies/nollywood.ts';
import { isFullFilm, isOfficialName, nollywoodFilms, pickFilm, searchOfficial } from '../apps/aurora-cinema/supabase/functions/_shared/youtube.ts';

const classics = JSON.parse(readFileSync(new URL('../apps/aurora-cinema/public/classics.json', import.meta.url), 'utf8'));
const pins = JSON.parse(readFileSync(new URL('../apps/aurora-cinema/public/free-movies.json', import.meta.url), 'utf8'));
const night = { title: 'Night of the Living Dead', year: 1968, runtime: 96 };

test('copyright runs out after 95 full years', () => {
  assert.equal(newestExpiredYear(new Date('2026-12-31')), 1930);
  assert.equal(newestExpiredYear(new Date('2027-01-02')), 1931);
  assert.ok(isExpired(1922) && !isExpired(1954) && !isExpired(null));
});

test('classics.json is well formed and has the known titles', () => {
  assert.ok(classics.length >= 200);
  assert.equal(new Set(classics.map((c) => c.id)).size, classics.length);
  for (const c of classics) {
    assert.ok(Number.isInteger(c.id) && c.title && c.overview && /^\/\w+\.jpg$/.test(c.poster) && c.archive.length, c.title);
    assert.ok(c.year >= 1890 && c.year <= 1968, `${c.title} ${c.year}`);
  }
  for (const [t, y] of [['Night of the Living Dead', 1968], ['Charade', 1963], ['His Girl Friday', 1940]]) assert.ok(classics.some((c) => c.title === t && c.year === y), t);
  for (const t of ['Rear Window', 'King Kong', 'Frankenstein', 'Dracula', 'Bride of Frankenstein']) assert.ok(!classics.some((c) => c.title === t && c.year > 1930), t);
  for (const g of ['Horror', 'Action', 'Comedy', 'Sci-Fi', 'Western', 'Animation']) assert.ok(classics.filter((c) => c.genres.includes(g)).length >= 10, g);
});

test('pinned YouTube films are well formed', () => {
  for (const [k, p] of Object.entries(pins)) assert.ok(/^(movie|tv):\d+$/.test(k) && (!p.youtube || /^[\w-]{11}$/.test(p.youtube)), k);
});

test('an upload has to be the same film', () => {
  const yes = (title, year, film = night) => assert.ok(isSameFilm({ identifier: 'x', title, year }, film), title);
  const no = (title, year, film = night, identifier = 'x') => assert.ok(!isSameFilm({ identifier, title, year }, film), title);
  yes('Night of the Living Dead', 1968);
  yes('Night Of The Living Dead (1968) Full Movie');
  yes('Night of the Living Dead iPod version', 1968);
  yes('Charade ( 1963) Cary Grant & Audrey Hepburn Comedy', 1963, { title: 'Charade', year: 1963, runtime: 113 });
  yes('Stranger, The'.split(', ').reverse().join(' '), 1946, { title: 'The Stranger', year: 1946, runtime: 95 });
  no('Night of the Living Dead', 1990);
  no('Night of the Living Dead 3D', 2006);
  no('Night of the Living Dead - Criterion', 1968);
  no('Night of the Living Dead Trailer', 1968);
  no('Night of the Living Dead (Colorized)', 1968);
  no('Night of the Living Dead', 1968, night, 'night-1968-1080p-amzn-web-dl');
  no('Charade', 1953, { title: 'Charade', year: 1963, runtime: 113 });
  no('Detour to Danger', 1946, { title: 'Detour', year: 1945, runtime: 68 });
});

test('picks a whole, playable file with subtitles', () => {
  const files = [
    { name: 'a trailer.mp4', format: 'h.264', length: '120', height: '480' },
    { name: 'a_512kb.mp4', format: '512Kb MPEG4', length: '5740', height: '240' },
    { name: 'dir/a film.mp4', format: 'h.264', length: '1:35:40', height: '480' },
    { name: 'a.asr.srt', format: 'SubRip' },
  ];
  const s = pickFile('item', { files }, night);
  assert.equal(s.url, 'https://archive.org/download/item/dir/a%20film.mp4');
  assert.deepEqual(s.subtitles, { url: 'https://archive.org/cors/item/a.asr.srt', auto: true });
  assert.equal(pickFile('item', { files: files.slice(0, 1) }, night), null);
  assert.equal(pickFile('item', { files, is_dark: true }, night), null);
  assert.equal(pickFile('item', { files: [{ ...files[2], private: 'true' }] }, night), null);
});

test('subtitles become WebVTT', () => {
  assert.equal(toVtt('1\r\n00:01:01,95 --> 0:01:08,940\r\nHi, 5,000\r\n'), 'WEBVTT\n\n1\n00:01:01.950 --> 00:01:08.940\nHi, 5,000\n');
  assert.equal(plainName('Metropolis (1927) HD'), 'Metropolis');
});

const film = { names: ['Stalker', 'Сталкер'], year: 1979, runtime: 163 };
const video = (title, minutes, more) => ({ id: 'x', title, channel: 'Mosfilm', minutes, captions: false, ...more });
test('a YouTube video has to be the whole film', () => {
  const yes = (v, f = film) => assert.ok(isFullFilm(v, f), v.title);
  const no = (v, f = film) => assert.ok(!isFullFilm(v, f), v.title);
  yes(video('Stalker | FULL MOVIE | Directed by Andrey Tarkovsky', 162));
  yes(video('Stalker (1979) with English subtitles', 161));
  no(video('Stalker | Official Trailer', 2));
  no(video('Stalker explained | full movie', 163));
  no(video('Stalker | FULL MOVIE', 80));
  no(video('Stalker (2012) full movie', 160));
  no(video('Shadow Stalker full movie', 163));
  no(video('Stalker: Return to the Zone', 163));
  no(video('Stalker | FULL MOVIE', 163), { ...film, runtime: null });
  yes(video('Stalker 1979 full movie', 163), { ...film, runtime: null });
});

test('blocked and dubbed copies go last', () => {
  const v = [video('Stalker full movie hindi dubbed', 163, { id: 'dub' }), video('Stalker full movie', 163, { id: 'shut', blocked: ['KE'] }), video('Stalker full movie', 163, { id: 'ok' })];
  assert.deepEqual(pickFilm(v, film, 'KE').map((x) => x.id), ['ok', 'dub', 'shut']);
});

test('a movie search keeps long videos from official film channels only', async () => {
  assert.ok(isOfficialName('Mosfilm', 'movie') && !isOfficialName('Mosfilm') && !isOfficialName('Free Movies HD', 'movie'));
  const real = globalThis.fetch;
  const item = (id, ch) => ({ id: { videoId: id }, snippet: { channelTitle: ch } });
  const full = (id, ch, d, embeddable = true) => ({ id, snippet: { title: 'Stalker full movie', channelId: ch, channelTitle: ch }, contentDetails: { duration: d }, status: { embeddable, privacyStatus: 'public' } });
  globalThis.fetch = async (u) => Response.json(
    u.includes('/search?') ? { items: [item('a', 'Mosfilm'), item('b', 'Mosfilm'), item('c', 'Mosfilm'), item('p', 'Free Movies HD')] }
      : u.includes('/videos?') ? { items: [full('a', 'Mosfilm', 'PT2H42M'), full('b', 'Mosfilm', 'PT30M'), full('c', 'Mosfilm', 'PT2H42M', false)] }
        : { items: [{ id: 'Mosfilm', statistics: { subscriberCount: '5000000' } }] });
  try { assert.deepEqual((await searchOfficial('stalker', 'k', 'movie')).map((v) => v.id), ['a']); } finally { globalThis.fetch = real; }
});

test('subtitles become whole spoken lines, without sound notes', () => {
  const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,000\r\nThey are coming\r\n\r\n2\r\n00:00:02,100 --> 00:00:03,500\r\nto <i>get</i> you.\r\n\r\n3\r\n00:00:04,000 --> 00:00:05,000\r\n[MUSIC]\r\n\r\n4\r\n01:00:06,000 --> 01:00:07,000\r\n- Barbara!\r\n';
  const lines = [{ start: 1, end: 3.5, text: 'They are coming to get you.' }, { start: 3606, end: 3607, text: 'Barbara!' }];
  assert.deepEqual(spokenLines(srt), lines);
  assert.deepEqual(spokenLines('WEBVTT\n\n' + srt.replace('\uFEFF', '').replace(/(\d),(\d{3})/g, '$1.$2')), lines, 'the app and the server count lines the same way');
  assert.equal(partCount(81), 3);
});

test('dubbed lines speed up to fit, within reason', () => {
  assert.equal(speakingRate('Hello.', 5), 1);
  assert.equal(speakingRate('x'.repeat(400), 2), 1.6);
  const r = speakingRate('x'.repeat(56), 3);
  assert.ok(r > 1.2 && r < 1.5);
});

test('every film in streaming.json has an official upload and what its card needs', () => {
  const films = JSON.parse(readFileSync(new URL('../apps/aurora-cinema/public/streaming.json', import.meta.url), 'utf8'));
  assert.ok(films.length >= 140);
  assert.equal(new Set(films.map(f => f.id)).size, films.length, 'one entry per film');
  const videos = films.flatMap(f => f.youtube.map(y => y.id));
  assert.equal(new Set(videos).size, videos.length, 'no video stands for two films');
  for (const f of films) {
    assert.ok(f.title && f.year && f.runtime >= 40 && f.poster && f.overview && f.genres.length && f.language, f.title);
    for (const y of f.youtube) { assert.match(y.id, /^[\w-]{11}$/); assert.ok(isOfficialName(y.channel, 'movie'), `${f.title}: ${y.channel}`); }
  }
});

test('Nollywood uploads become films with clean names, casts and genres', () => {
  for (const [upload, name] of [
    ['MONICA 2 - UCHE MONTANA, BLESSING ONWUKWE, Latest 2026 Nigerian Movie', 'Monica 2'],
    ['MY 30TH WEDDING.  STARRING BIMBO ADEMOYE,TIMINI EGBUSON, 2026 LATEST ROMANCE MOVIE.', 'My 30th Wedding'],
    ['DAMAGED (THE MOVIE) VAN VICKER, GEORGINA IBEH - 2026 LATEST NIGERIAN MOVIE', 'Damaged'],
    ['A REASON TO LOVE/Maurice Sam/Emem inwang', 'A Reason to Love'],
    ['WHAT LOVE IS - MAURICE SAM, Latest 2026 Nigerian Full Movie', 'What Love Is'],
  ]) assert.equal(filmName(upload), name);
  const up = (id, title, more = {}) => ({ id, title, channel: 'Uche Montana TV', minutes: 120, captions: false, views: 5, date: '2026-01-02', about: '', wide: true, ...more });
  const films = toFilms([
    up('a', 'LOVE PURSUIT - UCHE MONTANA, TOOSWEET ANNAN, Latest 2025 Nigerian Movie'), up('b', 'ONCE UPON A VILLAGE EPISODE 7'),
    up('c', 'TWO MASTERS PART 2 | Latest Nollywood Movie 2026'), up('d', 'BLOCKED HERE - A B, 2026 movie', { blocked: ['KE'] }),
  ], 'KE');
  assert.deepEqual(films.map((f) => f.title), ['Love Pursuit', 'Two Masters Part 2']);
  assert.deepEqual(films[0].stars, ['Uche Montana', 'Toosweet Annan']);
  assert.deepEqual(films[0].genres, ['Romance']);
  assert.ok(films.every((f) => isNollywood(f.id) && Number.isSafeInteger(f.id)) && !isNollywood(1_500_000));
});

test('only the real Nollywood channels are read: a look-alike is refused', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url), q = u.searchParams, what = u.pathname.split('/').pop();
    const channel = (title, subscriberCount, uploads) => [{ snippet: { title }, statistics: { subscriberCount }, contentDetails: { relatedPlaylists: { uploads } } }];
    const items = what === 'channels' ? (q.get('forHandle') === 'RuthKadiri247' ? channel('RuthKadiri247', '3700000', 'UUreal') : q.get('forHandle') === 'SoniaUcheTV' ? channel('Sonia Uche TV', '900', 'UUfake') : [])
      : what === 'playlistItems' ? [{ contentDetails: { videoId: q.get('playlistId') } }]
      : q.get('id').split(',').map((id) => ({ id, snippet: { title: 'WATER AND WINE', channelTitle: 'RuthKadiri247', publishedAt: '2026-02-03T00:00:00Z', description: 'x' }, contentDetails: { duration: 'PT1H50M' }, status: { embeddable: true }, statistics: { viewCount: '7' } }));
    return new Response(JSON.stringify({ items }));
  };
  try { assert.deepEqual((await nollywoodFilms('k')).map((v) => [v.id, v.minutes, v.views, v.date]), [['UUreal', 110, 7, '2026-02-03']]); } finally { globalThis.fetch = real; }
});

test('downloads offer the streamed file, and a smaller one only when it saves a lot', () => {
  const film = { title: 'X', year: 1940, runtime: 90 };
  const f = (name, size, more = {}) => ({ name, size: String(size), length: '5400', format: 'h.264', height: '480', ...more });
  const small = f('a b_512kb.mp4', 200e6, { format: '512Kb MPEG4', height: '240' });
  assert.deepEqual(fileChoices('id', { files: [small, f('a.mp4', 600e6)] }, film), [
    { url: 'https://archive.org/download/id/a.mp4', size: 600e6, small: false },
    { url: 'https://archive.org/download/id/a%20b_512kb.mp4', size: 200e6, small: true },
  ]);
  assert.equal(fileChoices('id', { files: [f('a.mp4', 600e6), f('b.mp4', 500e6)] }, film).length, 1);
  assert.deepEqual(fileChoices('id', { files: [f('part.mp4', 9e6, { length: '600' })] }, film), []);
  assert.deepEqual(fileChoices('id', { is_dark: true, files: [f('a.mp4', 1)] }, film), []);
});

test('the live translator sends sound its function accepts', () => {
  const sound = new Float32Array(RATE * 3).fill(0.5);
  assert.equal(wavSeconds(new Uint8Array(wav(sound))), 3);
  assert.equal(wavSeconds(new Uint8Array(wav(new Float32Array(RATE * 31)))), null); // too long
  assert.equal(wavSeconds(new TextEncoder().encode('x'.repeat(100))), null);
  assert.equal(new DataView(wav(sound)).getInt16(44, true), 16383);
});

test('sound is cut between words, and silence is not sent', () => {
  const sound = new Float32Array(RATE * 10).fill(0.3);
  sound.fill(0, RATE * 7, RATE * 7.5);
  assert.ok(Math.abs(quietest(sound) / RATE - 7.25) < 0.2);
  assert.equal(silent(sound), false);
  assert.equal(silent(new Float32Array(RATE)), true);
});

test('the translator knows how far it has listened', () => {
  const spans = [{ from: 20, to: 30 }, { from: 0, to: 10 }, { from: 10.1, to: 15 }];
  assert.equal(heardTo(spans, 3), 15);
  assert.equal(heardTo(spans, 16), 16);
  assert.equal(heardTo(spans, 25), 30);
});

test('made-up words over music are dropped', () => {
  const seg = (text, more) => ({ start: 0, end: 2, text, avg_logprob: -0.3, no_speech_prob: 0.1, compression_ratio: 1.2, ...more });
  assert.deepEqual(heardLines([seg(' 你好 '), seg('谢谢观看', { no_speech_prob: 0.9, avg_logprob: -0.8 }), seg('[music]'), seg('la la la', { compression_ratio: 4 }), seg('late', { start: 9, end: 12 })], 10).map((l) => [l.text, l.end]), [['你好', 2], ['late', 10]]);
});

test('shared-films.json holds only openly licensed films, each with its maker', () => {
  const shared = JSON.parse(readFileSync(new URL('../apps/aurora-cinema/public/shared-films.json', import.meta.url), 'utf8'));
  assert.ok(shared.length >= 5);
  for (const f of shared) {
    assert.ok(f.title && f.year && f.runtime && f.poster && f.overview && f.genres.length && f.archive.length && f.by, f.title);
    // No NonCommercial or NoDerivatives licences.
    assert.match(f.licence.url, /^https:\/\/creativecommons\.org\/(?:licenses\/by(?:-sa)?\/[\d.]+\/|publicdomain\/zero\/1\.0\/)$/, f.title);
    assert.ok(!classics.some((c) => c.id === f.id), f.title);
  }
});

test('Free Dramas has plenty to choose from', () => {
  assert.ok(classics.filter((c) => c.genres.includes('Drama')).length >= 90);
});

test('the smaller download is never a postage stamp when a clear one exists', () => {
  const file = (name, height, size) => ({ name, height, size, length: '4891', format: 'h.264' });
  const film = { title: 'X', year: 2008, runtime: 82 };
  const sizes = (files) => fileChoices('x', { files }, film).map((f) => f.size);
  assert.deepEqual(sizes([file('a.mp4', '720', '2594'), file('b.mp4', '360', '508'), file('c.mp4', '176', '224')]), [2594, 508]);
  assert.deepEqual(sizes([file('a.mp4', '720', '2594'), file('c.mp4', '176', '224')]), [2594]);
});
