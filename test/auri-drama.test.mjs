// Auri's Drama section: the catalog file is well formed, and only the right official uploads are ever played.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isEnglishDub, isEpisode, isOfficialName, pickEpisode, searchDub, searchOfficial, searchSeries } from '../apps/aurora-cinema/supabase/functions/_shared/youtube.ts';

const dramas = JSON.parse(readFileSync(new URL('../apps/aurora-cinema/public/dramas.json', import.meta.url), 'utf8'));

test('every drama in dramas.json is complete', () => {
  assert.ok(dramas.length >= 30);
  assert.equal(new Set(dramas.map(d => d.id)).size, dramas.length, 'ids are unique');
  for (const d of dramas) {
    assert.match(d.id, /^[a-z0-9-]+$/, d.id);
    for (const k of ['title', 'originalTitle', 'synopsis', 'youtubeSearchQuery']) assert.ok(d[k]?.trim(), `${d.id}: ${k}`);
    for (const k of ['poster', 'backdrop']) assert.ok(d[k] === null || /^(\/|https:\/\/)/.test(d[k]), `${d.id}: ${k}`);
    assert.ok(['KR', 'CN', 'JP', 'TH'].includes(d.country), `${d.id}: country`);
    assert.ok(d.genres.length && d.cast.length, `${d.id}: genres and cast`);
    assert.ok(Number.isInteger(d.year) && Number.isInteger(d.totalEpisodes) && d.totalEpisodes > 0 && d.rating > 0 && d.rating <= 10, `${d.id}: numbers`);
    if (d.dub) assert.ok(d.full, `${d.id}: a dubbed drama has every episode`);
    assert.ok(d.youtubeSearchQuery.length <= 140, `${d.id}: search is short enough`);
  }
});

test('a drama’s own episode titles match, for every drama', () => {
  for (const d of dramas) {
    assert.ok(isEpisode(`[ENG SUB] ${d.title} EP07 | Some Star`, [d.title], 7), d.title);
    assert.ok(!isEpisode(`[ENG SUB] ${d.title} EP07`, [d.title], 8), d.title);
  }
});

test('episode titles as channels write them', () => {
  const love = ['Eternal Love', '三生三世十里桃花'];
  for (const t of ['Eternal Love EP01', 'ENG SUB [Eternal Love] Ep. 1 | Yang Mi', '【ENG SUB】三生三世十里桃花 01 | Eternal Love', '三生三世十里桃花 第1集', 'Eternal Love - Episode 1 (Full)', 'EP01 Eternal Love', 'Eternal Love S1E1', 'Eternal Love EP1 - 1080p', 'Eternal Love EP1 - 4K']) assert.ok(isEpisode(t, love, 1), t);
  for (const t of ['Eternal Love of Dream EP01', 'My Eternal Love EP01', 'Eternal Love EP11', 'Eternal Love EP01-10', 'Eternal Love EP1 Trailer', 'Eternal Love Highlights EP01', 'Eternal Love Season 2 EP01', 'Eternal Love S2 EP1', 'Eternal Love EP.1 [1/4]', 'Eternal Love OST', 'Another Show EP01']) assert.ok(!isEpisode(t, love, 1), t);
  assert.ok(isEpisode('ENG DUB【Put Your Head On My Shoulder致我们暖暖的小时光】EP02 |The Accidental Co-living', ['Put Your Head on My Shoulder'], 2));
  assert.ok(isEpisode('=ENG SUB=親愛的，熱愛的 Go Go Squid! 01', ['Go Go Squid!'], 1));
  assert.ok(!isEpisode('Taxi Driver 2 EP1', ['Taxi Driver'], 1));
  assert.ok(!isEpisode('Taxi Driver2 EP1', ['Taxi Driver'], 1));
  assert.ok(isEpisode('Boys Over Flowers | 꽃보다 남자 Ep.3', ['Boys Over Flowers', '꽃보다 남자'], 3));
});

test('official channel names', () => {
  for (const c of ['KBS World TV', 'SBS Drama', 'MBCdrama', 'JTBC Drama', 'tvN DRAMA', 'Viki Global TV', 'iQIYI 爱奇艺', 'WeTV English', 'YOUKU-Get APP now', '腾讯视频 - Get the WeTV APP', 'GMMTV OFFICIAL']) assert.ok(isOfficialName(c), c);
  for (const c of ['Drama Uploads', 'Full KDrama HD', 'fan of KBS']) assert.ok(!isOfficialName(c), c);
});

test('better uploads come first, blocked ones last', () => {
  const v = (id, title, more = {}) => ({ id, title, channel: 'YOUKU', minutes: 45, captions: false, ...more });
  const got = pickEpisode([v('hindi', 'Hidden Love EP01 Hindi Dubbed'), v('shut', '[ENG SUB] Hidden Love EP01', { blocked: ['KE'] }), v('plain', 'Hidden Love EP01'), v('eng', '[ENG SUB] Hidden Love EP01')], ['Hidden Love'], 1, 'KE');
  assert.deepEqual(got.map(x => x.id), ['eng', 'plain', 'hindi', 'shut']);
});

test('search keeps embeddable, long, official uploads from big channels only', async t => {
  const video = (id, channelId, channelTitle, more = {}) => ({ id, snippet: { title: 'Goblin EP01', channelId, channelTitle }, contentDetails: { duration: 'PT1H2M3S', caption: 'true', ...more.contentDetails }, status: { embeddable: true, ...more.status } });
  const all = [video('good', 'c1', 'tvN DRAMA'), video('fan', 'c2', 'Drama Uploads'), video('fake', 'c3', 'tvN DRAMA'), video('short', 'c1', 'tvN DRAMA', { contentDetails: { duration: 'PT3M' } }), video('noembed', 'c1', 'tvN DRAMA', { status: { embeddable: false } })];
  const asked = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url);
    asked.push(u);
    if (u.pathname.endsWith('/search')) return Response.json({ items: all.map(v => ({ id: { videoId: v.id }, snippet: v.snippet })) });
    if (u.pathname.endsWith('/videos')) return Response.json({ items: all.filter(v => u.searchParams.get('id').split(',').includes(v.id)) });
    return Response.json({ items: [{ id: 'c1', statistics: { subscriberCount: '9000000' } }, { id: 'c3', statistics: { subscriberCount: '120' } }] });
  });
  const got = await searchOfficial('goblin episode 1', 'k');
  assert.deepEqual(got.map(v => [v.id, v.minutes, v.captions]), [['good', 62, true]]);
  assert.ok(!asked[1].searchParams.get('id').includes('fan'));
});

test('a used-up quota and a bad key are told apart', async t => {
  let reason = 'quotaExceeded';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: 'no', errors: [{ reason }] } }, { status: 403 }));
  await assert.rejects(searchOfficial('x', 'k'), { reason: 'quota' });
  reason = 'forbidden';
  await assert.rejects(searchOfficial('x', 'k'), { reason: 'key' });
});

test('English dubs are recognised and chosen when wanted', () => {
  for (const t of ['ENG DUB【Pursuit of Jade逐玉】EP01', '【AI English Dub】The Best Thing | Episode 01', '[ENG DUB] Go Ahead EP1', '【English Dubbing | FULL】EP01 | To the Wonder', '[EN DUB] You Are My Secret | EP1', 'Old Boy EP01 (Eng. Dub) CROTON', '【ENG DUB|FULL】When I Meet the Moon']) assert.ok(isEnglishDub(t), t);
  for (const t of ['[ENG SUB] Go Ahead EP1', '【ESP Doblado】LUST', '【Cantonese Dubbing】【FULL】EP01', 'Hindi Dubbed EP1 Eng Sub']) assert.ok(!isEnglishDub(t), t);
  const v = (id, title, minutes = 45) => ({ id, title, channel: 'WeTV', minutes, captions: false });
  const all = [v('sub', '[ENG SUB] Go Ahead EP02'), v('dub', '[ENG DUB] Go Ahead EP02'), v('es', '【ESP Doblado】Go Ahead EP02'), v('one', '[ENG DUB] Go Ahead EP01'), v('cut', '[ENG SUB] Go Ahead EP02', 20)];
  assert.deepEqual(pickEpisode(all, ['Go Ahead'], 2, 'KE', { dub: true, shortest: 30 }).map(x => x.id), ['dub', 'sub', 'es']);
  assert.deepEqual(pickEpisode(all, ['Go Ahead'], 2, 'KE', { shortest: 30 }).map(x => x.id), ['sub', 'dub', 'es']);
});

test('one lookup gives every episode of a drama, from official playlists only', async t => {
  const asked = [];
  const eps = Array.from({ length: 60 }, (_, i) => `e${i + 1}`);
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url), q = u.searchParams;
    asked.push(u.pathname.split('/').pop());
    const list = (id, title, channelTitle) => ({ id: { playlistId: id }, snippet: { title, channelTitle } });
    if (u.pathname.endsWith('/search')) return Response.json({ items: [list('fan', 'Go Ahead full', 'Drama Uploads'), list('ost', 'Go Ahead OST', 'WeTV'), list('other', 'Ever Night', 'WeTV'), list('ok', '[ENG DUB] Go Ahead', 'WeTV English')] });
    if (u.pathname.endsWith('/playlistItems')) {
      assert.equal(q.get('playlistId'), 'ok');
      return Response.json(q.get('pageToken') ? { items: eps.slice(50).map(videoId => ({ contentDetails: { videoId } })) } : { items: eps.slice(0, 50).map(videoId => ({ contentDetails: { videoId } })), nextPageToken: 'n' });
    }
    if (u.pathname.endsWith('/videos')) return Response.json({ items: q.get('id').split(',').map(id => ({ id, snippet: { title: `[ENG DUB] Go Ahead EP${id.slice(1)}`, channelId: 'c', channelTitle: 'WeTV English' }, contentDetails: { duration: 'PT45M' }, status: { embeddable: true } })) });
    return Response.json({ items: [{ id: 'c', statistics: { subscriberCount: '9000000' } }] });
  });
  const got = await searchSeries(['Go Ahead', '以家人之名'], 'k');
  assert.equal(got.length, 60);
  assert.equal(asked.filter(a => a === 'search').length, 1);
  for (const n of [1, 2, 3, 60]) assert.equal(pickEpisode(got, ['Go Ahead'], n)[0].id, `e${n}`);
});

test('dubbed episodes come from the playlists of the channel that dubs them', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url), q = u.searchParams;
    if (u.pathname.endsWith('/search')) return Response.json({ items: [{ id: { videoId: 'd9' }, snippet: { title: 'ENG DUB【Miss the Dragon 遇龙】EP09', channelId: 'w', channelTitle: 'WeTV English' } }, { id: { videoId: 'x1' }, snippet: { title: 'ENG DUB【Miss the Dragon】EP01', channelId: 'f', channelTitle: 'Fan Dubs' } }] });
    if (u.pathname.endsWith('/playlists')) { assert.equal(q.get('channelId'), 'w'); return Response.json({ items: [{ id: 'no', snippet: { title: 'Love Scenery' } }, { id: 'yes', snippet: { title: 'Miss The Dragon【ENG DUB】' } }] }); }
    if (u.pathname.endsWith('/playlistItems')) { assert.equal(q.get('playlistId'), 'yes'); return Response.json({ items: ['d1', 'd2', 's3'].map(videoId => ({ contentDetails: { videoId } })) }); }
    if (u.pathname.endsWith('/videos')) return Response.json({ items: q.get('id').split(',').map(id => ({ id, snippet: { title: `${id[0] === 'd' ? 'ENG DUB' : 'ENG SUB'}【Miss the Dragon】EP0${id[1]}`, channelId: 'w', channelTitle: 'WeTV English' }, contentDetails: { duration: 'PT40M' }, status: { embeddable: true } })) });
    return Response.json({ items: [{ id: 'w', statistics: { subscriberCount: '9000000' } }] });
  });
  assert.deepEqual((await searchDub(['Miss the Dragon'], 'k')).map(v => v.id), ['d1', 'd2', 'd9']);
});
