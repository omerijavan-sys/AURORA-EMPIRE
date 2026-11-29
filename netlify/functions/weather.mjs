// Netlify entry point for the launcher's weather. It runs the same handler as api/weather.js.
import weather from '../../api/weather.js';

export default request => weather.fetch(request);

export const config = { path: '/api/weather' };
