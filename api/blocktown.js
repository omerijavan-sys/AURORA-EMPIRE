// BlockTown Stories: script, director and voice. The code is built from apps/blocktown-stories/server.
// Set GROQ_API_KEY in the site settings; without it, pasted scripts still work.
import { handler } from '../lib/blocktown.js';

export default {
  fetch: request => handler(request),
};
