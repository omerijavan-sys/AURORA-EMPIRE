// Aurora Video Studio's server helpers (_shared/aurora-studio.ts): file sniffing, MP4 size and length, the S3 signature
// (against AWS's own published example), captions timing, WAV header, units. Pure: nothing on the network.
// Run: node --experimental-strip-types backend/test/video_studio_shared.test.mjs [folder with a.mp4 b.mp4 c.mp4]
// The MP4s are made with ffmpeg: 640x360 2 s with sound, 1080x1920 1.5 s, 3840x2160 1 s (all -movflags +faststart).
import fs from 'node:fs'; import path from 'node:path';
const S = await import(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'functions', '_shared', 'aurora-studio.ts'));
let passed = 0, failed = 0;
const check = (label, ok, extra = '') => { if (ok) passed++; else { failed++; console.log('FAIL', label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };
const bytes = (...a) => new Uint8Array([...a, ...new Array(Math.max(0, 16 - a.length)).fill(0)]);
const str = (s, pad = 16) => { const u = new Uint8Array(Math.max(pad, s.length)); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

// ---- sniffing
check('jpeg', S.sniff(bytes(0xff, 0xd8, 0xff, 0xe0)) === 'image');
check('png', S.sniff(bytes(0x89, 0x50, 0x4e, 0x47)) === 'image');
check('gif', S.sniff(str('GIF89a')) === 'image');
check('webp', S.sniff(str('RIFF\0\0\0\0WEBPVP8 ')) === 'image');
check('wav', S.sniff(str('RIFF\0\0\0\0WAVEfmt ')) === 'audio');
check('mp4', S.sniff(str('\0\0\0 ftypisom')) === 'video');
check('mov', S.sniff(str('\0\0\0\x14ftypqt  ')) === 'video');
check('m4a', S.sniff(str('\0\0\0 ftypM4A ')) === 'audio');
check('webm', S.sniff(bytes(0x1a, 0x45, 0xdf, 0xa3)) === 'video');
check('mp3 id3', S.sniff(str('ID3\x04')) === 'audio');
check('mp3 frame', S.sniff(bytes(0xff, 0xfb, 0x90)) === 'audio');
check('ogg', S.sniff(str('OggS')) === 'audio');
check('pdf refused', S.sniff(str('%PDF-1.7')) === null);
check('exe refused', S.sniff(str('MZ\x90')) === null);
check('html refused', S.sniff(str('<!DOCTYPE html>')) === null);
check('too short', S.sniff(new Uint8Array(4)) === null);
check('audio may be in a video container', S.kindFits('audio', 'video') && !S.kindFits('video', 'audio') && !S.kindFits('image', 'video'));
check('types', S.kindOf('video/quicktime') === 'video' && S.kindOf('audio/x-m4a') === 'audio' && S.kindOf('image/gif') === 'image' && S.kindOf('application/pdf') === null && S.kindOf('VIDEO/MP4; codecs=x') === 'video');

// ---- MP4 size and length from the first bytes
const dir = process.argv[2] || '/tmp/stv';
if (fs.existsSync(path.join(dir, 'a.mp4'))) {
  const head = (f, n = 1 << 20) => new Uint8Array(fs.readFileSync(path.join(dir, f))).subarray(0, n);
  check('640x360', JSON.stringify(S.mp4Size(head('a.mp4'))) === '{"width":640,"height":360}', S.mp4Size(head('a.mp4')));
  check('1080x1920', JSON.stringify(S.mp4Size(head('b.mp4'))) === '{"width":1080,"height":1920}', S.mp4Size(head('b.mp4')));
  check('3840x2160', JSON.stringify(S.mp4Size(head('c.mp4'))) === '{"width":3840,"height":2160}');
  const d = S.mp4Duration(head('a.mp4'));
  check('length 2 s', Math.abs(d - 2) < 0.1, d);
  check('length 1.5 s', Math.abs(S.mp4Duration(head('b.mp4')) - 1.5) < 0.1, S.mp4Duration(head('b.mp4')));
  check('1080x1920 is 1080p (short side)', S.withinHeight({ width: 1080, height: 1920 }, 1080) && !S.withinHeight({ width: 1080, height: 1920 }, 720));
  check('4K is over 1080p', !S.withinHeight({ width: 3840, height: 2160 }, 1080) && S.withinHeight({ width: 3840, height: 2160 }, 2160));
  check('not an mp4', S.mp4Size(str('hello world, nothing here')) === null);
} else console.log('skip mp4 checks: no test files in', dir);

// ---- S3 signature V4: AWS's published example (GET examplebucket/test.txt, 24 h)
const u = await S.presignV4({ host: 'examplebucket.s3.amazonaws.com', path: '/test.txt', region: 'us-east-1', key: 'AKIAIOSFODNN7EXAMPLE',
  secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', method: 'GET', seconds: 86400, now: new Date('2013-05-24T00:00:00Z') });
check('AWS example signature', u.endsWith('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'), u);
const r2 = await S.r2Presign({ account: 'acc', key: 'k', secret: 's', bucket: 'aurora-studio' }, 'PUT', 'u1/p1/m1', { partNumber: '2', uploadId: 'a/b+c' }, 600, new Date('2026-12-23T00:00:00Z'));
check('R2 link shape', r2.startsWith('https://acc.r2.cloudflarestorage.com/aurora-studio/u1/p1/m1?') && r2.includes('partNumber=2') && r2.includes('uploadId=a%2Fb%2Bc') && r2.includes('X-Amz-Expires=600'), r2);
check('complete XML escapes', S.completeXml([{ n: 2, etag: '"b"' }, { n: 1, etag: 'a&' }]) === '<CompleteMultipartUpload><Part><PartNumber>1</PartNumber><ETag>a&amp;</ETag></Part><Part><PartNumber>2</PartNumber><ETag>&quot;b&quot;</ETag></Part></CompleteMultipartUpload>');
check('xml tag', S.xmlTag('<x><UploadId>abc</UploadId></x>', 'UploadId') === 'abc');
check('parts', S.partsFor(1, 'supabase') === 1 && S.partsFor(100 * 1048576, 'supabase') === 3 && S.partsFor(5 * 1073741824, 'r2') === 103);
check('part paths', S.partPath('a/b', 0, 1) === 'a/b' && S.partPath('a/b', 2, 3) === 'a/b.p2');

// ---- AI settings
check('9:16 project on Veo', S.aspectFor('9:16', ['16:9', '9:16']) === '9:16');
check('4:5 project takes 3:4 where there is', S.aspectFor('4:5', ['16:9', '3:4', '9:16']) === '3:4');
check('4:5 on Veo falls back to 9:16', S.aspectFor('4:5', ['16:9', '9:16']) === '9:16');
check('1:1 on Veo falls back to 16:9', S.aspectFor('1:1', ['16:9', '9:16']) === '16:9');
check('Muse starts from no picture', !S.takesFrame('meta/muse-video-2') && S.takesFrame('google/veo-3.1'));
check('replace prompt carries the words', S.editPrompt('replace_bg', 'a beach').includes('a beach') && S.editPrompt('green_screen', '').includes('#00FF00'));

// ---- captions
const w = S.whisperWords({ words: [{ word: ' Habari', start: 0.1, end: 0.5 }, { word: 'yako', start: 0.5, end: 0.9 }, { word: '', start: 1, end: 2 }] }, 10);
check('whisper words moved by the offset', JSON.stringify(w) === JSON.stringify([{ w: 'Habari', s: 10.1, e: 10.5 }, { w: 'yako', s: 10.5, e: 10.9 }]), w);
const sp = S.whisperWords({ segments: [{ start: 0, end: 2, text: 'one two' }] });
check('segments spread when no word times', sp.length === 2 && sp[0].s === 0 && Math.abs(sp[1].e - 2) < 0.01, sp);
const g = S.geminiWords('```json\n{"segments":[{"start":1,"end":2,"text":"hi there"}]}\n```', 5);
check('gemini segments to words', g.length === 2 && g[0].s === 6 && g[1].e === 7, g);
check('gemini garbage gives nothing', S.geminiWords('sorry').length === 0);
const wav = S.pcmToWav(new Uint8Array(48000), 24000, 1);
const dv = new DataView(wav.buffer);
check('wav header', String.fromCharCode(...wav.subarray(0, 4)) === 'RIFF' && dv.getUint32(24, true) === 24000 && dv.getUint32(40, true) === 48000 && wav.length === 48044);
check('units', S.unitsFor('minute', { seconds: 61 }) === 2 && S.unitsFor('second', { seconds: 4.2 }) === 5 && S.unitsFor('chars500', { chars: 501 }) === 2 && S.unitsFor('model', {}) === 1 && S.unitsFor('minute', { seconds: 0 }) === 1);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
