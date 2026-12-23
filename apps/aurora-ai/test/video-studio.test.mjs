// Aurora Video Studio's editing logic without a browser: where clips are in their files (speed, reverse, loop, freeze),
// transitions, keyframes and easing, split / trim / ripple / freeze / speed / paste, captions, the sound mixer's sample
// work, SRT and frame sizes.
// Run: node --experimental-transform-types --import ./apps/aurora-ai/test/register.mjs apps/aurora-ai/test/video-studio.test.mjs
const T = await import('../src/video-studio/types.ts');
const A = await import('../src/video-studio/anim.ts');
const { Editor } = await import('../src/video-studio/store.ts');
const X = await import('../src/video-studio/audio/mix.ts');
let passed = 0, failed = 0;
const check = (label, ok, extra = '') => { if (ok) passed++; else { failed++; console.log('FAIL', label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// ---- frame sizes (short side = 720 / 1080 / 4K)
check('9:16 1080p', JSON.stringify(T.frameSize('9:16', 1080)) === '{"w":1080,"h":1920}');
check('16:9 4K', JSON.stringify(T.frameSize('16:9', 2160)) === '{"w":3840,"h":2160}');
check('4:5 720p', JSON.stringify(T.frameSize('4:5', 720)) === '{"w":720,"h":900}');
check('1:1', JSON.stringify(T.frameSize('1:1', 1080)) === '{"w":1080,"h":1080}');

// ---- where a clip is in its file
const c = T.newClip('m', 10, 4, { in: 2 });
check('plays from its in point', near(A.srcTime(c, 10, 30), 2) && near(A.srcTime(c, 11.5, 30), 3.5));
check('2x speed', near(A.srcTime({ ...c, speed: 2 }, 11, 30), 4));
check('reverse starts at the end', near(A.srcTime({ ...c, reverse: true }, 10, 30), 6) && near(A.srcTime({ ...c, reverse: true }, 13, 30), 3));
check('loop wraps at the file end', near(A.srcTime({ ...c, loop: true, in: 1 }, 14, 4), 2), A.srcTime({ ...c, loop: true, in: 1 }, 14, 4));
check('freeze holds', near(A.srcTime({ ...c, freeze: true, in: 2.5 }, 13, 30), 2.5));
check('never past the file', A.srcTime(c, 100, 5) < 5);
check('source span', A.srcSpan({ ...c, speed: 0.5 }) === 2 && A.srcSpan({ ...c, freeze: true }) === 0);

// ---- keyframes and easing
check('ease ends', A.ease('inOut', 0) === 0 && A.ease('inOut', 1) === 1 && near(A.ease('inOut', 0.5), 0.5) && A.ease('in', 0.5) < 0.5 && A.ease('out', 0.5) > 0.5);
const keys = [{ t: 0, v: 0, e: 'linear' }, { t: 2, v: 10, e: 'hold' }, { t: 4, v: 20, e: 'linear' }];
check('linear key', near(A.keyed(keys, 1, 99), 5));
check('hold key', near(A.keyed(keys, 3, 99), 10));
check('before and after', A.keyed(keys, -1, 99) === 0 && A.keyed(keys, 9, 99) === 20 && A.keyed([], 1, 7) === 7);
const k = T.newClip('m', 0, 4); k.keys.scale = [{ t: 0, v: 1, e: 'linear' }, { t: 4, v: 2, e: 'linear' }];
check('transform at a time', near(A.tfAt(k, 2).scale, 1.5) && A.tfAt(k, 2).x === 0.5);

// ---- transitions on a track
const tr = { id: 't', kind: 'video', name: 'V', locked: false, hidden: false, muted: false, solo: false, items: [T.newClip('a', 0, 3), T.newClip('b', 3, 3, { trans: { id: 'fade', dur: 1 } })] };
const on = A.activeOn(tr, 2.75);
check('transition window around the cut', on.trans && on.trans.id === 'fade' && near(on.trans.p, 0.25), on);
check('outside the window one clip', A.activeOn(tr, 4).items.length === 1 && !A.activeOn(tr, 4).trans);
check('hidden track shows nothing', A.activeOn({ ...tr, hidden: true }, 1).items.length === 0);
check('transition length capped by clips', A.transitionOf(tr, { ...tr.items[1], trans: { id: 'fade', dur: 9 } }).to - A.transitionOf(tr, { ...tr.items[1], trans: { id: 'fade', dur: 9 } }).from === 3);

// ---- animations and motion
const an = A.animAt({ in: 'typewriter', out: 'fade', loop: 'none', inDur: 1, outDur: 1 }, 0, 4, 0.5, 10);
check('typewriter shows half', an.chars === 5);
check('fade out', near(A.animAt({ in: 'none', out: 'fade', loop: 'none', inDur: 1, outDur: 1 }, 0, 4, 3.5).opacity, 0.5));
check('shake is the same every time', JSON.stringify(A.motionAt([{ id: 'shake', amount: 1 }], 1.234, 3)) === JSON.stringify(A.motionAt([{ id: 'shake', amount: 1 }], 1.234, 3)));
check('Ken Burns zooms in', A.motionAt([{ id: 'kenBurns', amount: 1 }], 4, 4).scale > 1.19);
check('filter adds its adjustments', A.mergedAdjust(T.defaultAdjust(), 'vivid', 1).saturation > 0.3 && A.mergedAdjust(T.defaultAdjust(), 'vivid', 0).saturation === 0);

// ---- editing
const m = { id: 'm1', kind: 'video', source: 'upload', name: 'Clip', mime: 'video/mp4', bytes: 1, parts: 1, duration: 10, width: 1920, height: 1080, proxy: false, thumb: false, status: 'ready' };
const e = new Editor(T.newProject('9:16'));
e.media = (id) => (id === 'm1' ? m : undefined);
const id = e.addMedia(m);
check('added to the end of the video track', e.find(id).track.kind === 'video' && e.find(id).item.dur === 10 && e.find(id).item.start === 0);
e.select([id]); e.split(4);
const parts = e.s.project.tracks.find((t) => t.kind === 'video').items.sort((a, b) => a.start - b.start);
check('split in two', parts.length === 2 && parts[0].dur === 4 && parts[1].start === 4 && parts[1].in === 4 && parts[1].dur === 6, parts.map((p) => [p.start, p.dur, p.in]));
e.undo();
check('undo joins them', e.s.project.tracks.find((t) => t.kind === 'video').items.length === 1);
e.redo();
check('redo splits again', e.s.project.tracks.find((t) => t.kind === 'video').items.length === 2);
const [left, right] = e.s.project.tracks.find((t) => t.kind === 'video').items.sort((a, b) => a.start - b.start);
e.remove([left.id], true);
const after = e.s.project.tracks.find((t) => t.kind === 'video').items;
check('ripple delete closes the gap', after.length === 1 && after[0].start === 0 && after[0].id === right.id);
e.setSpeed(right.id, 2);
check('speed 2x halves the length, same part of the file', e.find(right.id).item.dur === 3 && e.find(right.id).item.in === 4);
e.setSpeed(right.id, 50);
check('speed capped at 10x', e.find(right.id).item.speed === 10);
e.setSpeed(right.id, 1);
e.seek(2); e.freezeFrame(right.id);
const fr = e.s.project.tracks.find((t) => t.kind === 'video').items.sort((a, b) => a.start - b.start);
check('freeze frame inserted, rest moved', fr.length === 3 && fr[1].freeze && fr[1].start === 2 && fr[1].dur === 2 && fr[2].start === 4 && fr[1].in === 6, fr.map((x) => [x.start, x.dur, x.in, x.freeze]));
// reversed split keeps the file in the right halves
const e2 = new Editor(T.newProject()); e2.media = () => m;
const rid = e2.addMedia(m); e2.update(rid, (i) => { i.reverse = true; i.in = 0; i.dur = 10; });
e2.select([rid]); e2.split(3);
const rp = e2.s.project.tracks.find((t) => t.kind === 'video').items.sort((a, b) => a.start - b.start);
check('reversed split: left plays 10→7, right 7→0', near(A.srcTime(rp[0], 0, 10, 1000), 10 - 0.0005, 0.01) && near(A.srcTime(rp[0], 2.999, 10), 7, 0.01) && near(A.srcTime(rp[1], 3, 10), 7, 0.01) && near(A.srcTime(rp[1], 9.99, 10), 0, 0.02), rp.map((x) => [x.start, x.dur, x.in]));
// copy, paste, duplicate
e2.select([rp[0].id]); e2.copy(); e2.seek(0); e2.paste();
check('paste lands on a free track', e2.s.project.tracks.filter((t) => t.items.length).length >= 2);
e2.select([rp[1].id]); e2.duplicate();
check('duplicate after itself', e2.s.project.tracks.find((t) => t.kind === 'video').items.some((i) => near(i.start, 10)));
// keyframes
e2.seek(1); e2.setKey(rp[1].id, 'x', 0.3);
check('keyframe at the playhead, relative to the item', e2.find(rp[1].id).item.keys.x?.length === 1);
// captions
const words = [{ w: 'Habari', s: 0, e: 0.4 }, { w: 'yako', s: 0.4, e: 0.8 }, { w: 'leo.', s: 0.8, e: 1.2 }, { w: 'Karibu', s: 2.5, e: 3 }, { w: 'sana', s: 3, e: 3.4 }];
const n = e2.addCaptions(words);
const capTrack = e2.s.project.tracks.find((t) => t.name === 'Captions');
check('captions grouped into lines at sentence ends and pauses', n === 2 && capTrack.items[0].text === 'Habari yako leo.' && capTrack.items[1].start === 2.5 && capTrack.items[0].karaoke, capTrack?.items.map((i) => i.text));
e2.mergeCaptions(capTrack.items[0].id, capTrack.items[1].id);
check('merge captions', e2.s.project.tracks.find((t) => t.name === 'Captions').items.length === 1 && e2.s.project.tracks.find((t) => t.name === 'Captions').items[0].words.length === 5);

// ---- sound
const y = X.resample(new Float32Array([0, 1, 0, -1]), 8);
check('resample length', y.length === 8 && near(y[0], 0));
const sine = new Float32Array(48000).map((_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000));
const st = X.stretch([sine, sine], 0.5);
check('stretch keeps channels and halves length', st.length === 2 && st[0].length === 24000);
// pitch kept: count zero crossings per second in the middle
const zc = (a) => { let n = 0; for (let i = 5000; i < a.length - 5000; i++) if ((a[i - 1] < 0) !== (a[i] < 0)) n++; return n / ((a.length - 10000) / 48000); };
check('stretch keeps the pitch (440 Hz)', Math.abs(zc(st[0]) / 2 - 440) < 25, zc(st[0]) / 2);
const g = X.gainCurve({ ...T.newClip('m', 0, 2), audio: { ...T.defaultAudio(), fadeIn: 1, duck: true } }, [{ start: 1.5, end: 3 }]);
check('fade in starts silent', g[0] === 0 && near(g[50], 0.5, 0.02));
check('ducks under voice', g[180] < 0.3, g[180]);
const den = X.denoise([new Float32Array(48000).fill(0.0001)], 48000);
check('noise gate quiets hiss', Math.abs(den[0][47000]) < 0.00005);
check('sound items skip muted tracks and pictures', X.soundItems({ ...T.newProject(), tracks: [{ ...tr, muted: true }] }, () => m).length === 0 && X.soundItems({ ...T.newProject(), tracks: [tr] }, () => ({ ...m, kind: 'image' })).length === 0 && X.soundItems({ ...T.newProject(), tracks: [tr] }, () => m).length === 2);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
