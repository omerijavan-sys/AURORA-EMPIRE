import { experimental_getVideoStatus, experimental_startVideo, gateway } from 'ai';
import { createHandler } from '../lib/motion.js';
import { createGuard } from '../lib/guard.js';

// No key is stored here. Vercel signs in with the project's own token; other hosts set AI_GATEWAY_API_KEY.
const handle = createHandler({
  startVideo: options => experimental_startVideo({ ...options, model: gateway.video(options.model) }),
  getVideoStatus: (model, options) => experimental_getVideoStatus(gateway.video(model), options),
  accessCode: () => process.env.MOTION_ACCESS_CODE,
});

// Every video is billed to the owner, so this endpoint is guarded: 20 requests a minute per IP, a growing cooldown after
// 5 wrong access codes from one IP, bodies capped at 16 KB, and it refuses requests if the shared limit store is down.
const guarded = createGuard()(handle, {
  name: 'motion', limit: { limit: 20, windowMs: 60_000 }, failMode: 'closed', maxBody: 16 * 1024,
  lockout: { failureStatuses: [401], pair: 5, identifier: 50 },
});

export default {
  fetch(request) {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    return guarded(request);
  },
};
