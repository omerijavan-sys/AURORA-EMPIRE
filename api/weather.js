import { createWeatherHandler } from '../lib/weather.js';
import { createGuard } from '../lib/guard.js';

const handle = createGuard()(createWeatherHandler(), { name: 'weather', limit: { limit: 60, windowMs: 60_000 }, maxBody: 0 });

export default {
  fetch: request => handle(request),
};
