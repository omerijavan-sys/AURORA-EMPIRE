import { experimental_getVideoStatus, experimental_startVideo, gateway } from 'ai';
import { createHandler } from '../lib/motion.js';

// On Vercel, AI Gateway signs in with the project's own token, so no API key is stored here.
const handle = createHandler({
  startVideo: options => experimental_startVideo({ ...options, model: gateway.video(options.model) }),
  getVideoStatus: (model, options) => experimental_getVideoStatus(gateway.video(model), options),
  accessCode: () => process.env.MOTION_ACCESS_CODE,
});

export function POST(request) {
  return handle(request);
}
