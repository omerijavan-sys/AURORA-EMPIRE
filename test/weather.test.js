import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWeatherHandler } from '../lib/weather.js';

const forecast = { properties: { timeseries: Array.from({ length: 80 }, (_, hour) => ({ hour })) } };
const asked = [];
const handle = createWeatherHandler({
  fetchForecast: async (url, options) => {
    asked.push({ url, options });
    return Response.json(forecast);
  },
});
const get = query => handle(new Request(`https://example.test/api/weather${query}`));

test('forwards rounded coordinates with an identifying user agent', async () => {
  const response = await get('?lat=-1.2921&lon=36.8219');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /s-maxage=3600/);
  assert.match(asked.at(-1).url, /lat=-1\.29&lon=36\.82$/);
  assert.match(asked.at(-1).options.headers['User-Agent'], /AuroraLauncher.*github\.com/);
  assert.equal((await response.json()).properties.timeseries.length, 48);
});

test('refuses bad requests without calling the weather service', async () => {
  const before = asked.length;
  for (const query of ['', '?lat=1', '?lat=91&lon=0', '?lat=0&lon=181', '?lat=abc&lon=1', '?lat=1&lon=1&x=2', '?lat=1e1&lon=1']) {
    assert.equal((await get(query)).status, 400, query);
  }
  assert.equal(asked.length, before);
  assert.equal((await handle(new Request('https://example.test/api/weather?lat=1&lon=1', { method: 'POST' }))).status, 405);
});

test('reports an upstream failure without caching it', async () => {
  for (const fetchForecast of [async () => new Response('no', { status: 429 }), async () => { throw new Error('down'); }]) {
    const response = await createWeatherHandler({ fetchForecast })(new Request('https://example.test/?lat=1&lon=1'));
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});
