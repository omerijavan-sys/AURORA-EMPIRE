// Server logic for Aurora Motion. Every request must carry the owner's access code,
// because each video that is started is billed to the owner's Vercel AI Gateway credit.
import { createHash, timingSafeEqual } from 'node:crypto';

export const MODEL = 'google/veo-3.1-lite-generate-001';
const DURATIONS = [4, 6, 8];
const SIZES = { '16:9': '1280x720', '9:16': '720x1280' };
const MIN_CODE_LENGTH = 12;
const MAX_PROMPT = 1000;

const reply = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const digest = value => createHash('sha256').update(String(value)).digest();

// Turns provider errors into something useful without passing through internal details.
const explain = error => {
  const text = String(error?.message ?? error ?? '');
  if (error?.statusCode === 402 || /insufficient|credit|payment|billing|budget/i.test(text)) {
    return 'AI Gateway refused for billing reasons. Check the credit balance and budget in your Vercel dashboard.';
  }
  if (error?.statusCode === 401 || error?.statusCode === 403 || /unauthor|authentication/i.test(text)) {
    return 'The server is not allowed to use AI Gateway. Check the AI Gateway key and the site settings.';
  }
  if (error?.statusCode === 429) return 'AI Gateway is busy or a rate limit was reached. Wait a minute and try again.';
  return text ? `The video service reported: ${text.slice(0, 300)}` : 'The video service did not answer. Try again.';
};

export function createHandler({ startVideo, getVideoStatus, fetchVideo = fetch, accessCode, failureDelayMs = 1500 }) {
  return async function handle(request) {
    const expected = accessCode() ?? '';
    if (expected.length < MIN_CODE_LENGTH) {
      return reply(503, { error: `Aurora Motion is not set up yet. The owner needs to add an access code of at least ${MIN_CODE_LENGTH} characters in the site settings and redeploy.` });
    }
    if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
      return reply(415, { error: 'Send the request as JSON.' });
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return reply(400, { error: 'The request could not be read.' });
    }
    const given = typeof body?.code === 'string' ? body.code : '';
    if (!timingSafeEqual(digest(given), digest(expected))) {
      await new Promise(done => setTimeout(done, failureDelayMs)); // slows down guessing
      return reply(401, { error: 'That access code is not correct.' });
    }

    if (body.action === 'start') {
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt || prompt.length > MAX_PROMPT) return reply(400, { error: `Describe your video in 1 to ${MAX_PROMPT} characters.` });
      if (!DURATIONS.includes(body.duration)) return reply(400, { error: 'Choose a length of 4, 6 or 8 seconds.' });
      if (!Object.hasOwn(SIZES, body.aspect)) return reply(400, { error: 'Choose landscape or portrait.' });
      try {
        // Model, resolution and clip count are fixed here so a request cannot raise the price.
        const { operation } = await startVideo({
          model: MODEL,
          prompt,
          n: 1,
          duration: body.duration,
          aspectRatio: body.aspect,
          resolution: SIZES[body.aspect],
          generateAudio: body.audio === true,
          maxRetries: 0,
        });
        return reply(202, { operation });
      } catch (error) {
        console.error('start failed', error);
        return reply(502, { error: explain(error) });
      }
    }

    if (body.action === 'status') {
      if (body.operation === undefined || body.operation === null) return reply(400, { error: 'No video job was given.' });
      let result;
      try {
        result = await getVideoStatus(MODEL, { operation: body.operation });
      } catch (error) {
        console.error('status failed', error);
        return reply(502, { error: explain(error) });
      }
      if (result.status === 'pending') return reply(200, { status: 'pending' });
      if (result.status !== 'completed') return reply(200, { status: 'failed', error: explain(result.error) });

      const video = result.videos?.[0];
      const headers = { 'Content-Type': video?.mediaType || 'video/mp4', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (video?.type === 'base64') {
        // Sent as a stream, which is not held to the size limit of an ordinary function reply.
        return new Response(new Blob([Buffer.from(video.data, 'base64')]).stream(), { headers });
      }
      if (video?.type === 'binary') return new Response(new Blob([video.data]).stream(), { headers });
      if (video?.type === 'url' && String(video.url).startsWith('https://')) {
        const upstream = await fetchVideo(video.url);
        if (!upstream.ok || !upstream.body) return reply(502, { error: 'The video is ready but could not be collected yet.' });
        return new Response(upstream.body, { headers });
      }
      return reply(200, { status: 'failed', error: 'The video service finished without returning a video.' });
    }

    return reply(400, { error: 'Unknown request.' });
  };
}
