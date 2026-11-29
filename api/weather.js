import { createWeatherHandler } from '../lib/weather.js';

const handle = createWeatherHandler();

export default {
  fetch: request => handle(request),
};
