// Netlify entry point for Aurora Motion. It runs the same handler as api/motion.js.
// Netlify's own AI Gateway has no video models, so set AI_GATEWAY_API_KEY (a Vercel AI Gateway key).
import motion from '../../api/motion.js';

export default request => motion.fetch(request);

export const config = { path: '/api/motion' };
