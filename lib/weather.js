// Weather for Aurora Launcher. MET Norway asks mobile apps to go through a server of their own,
// which identifies itself and caches the answers. https://docs.api.met.no/doc/TermsOfService
const UPSTREAM = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const USER_AGENT = 'AuroraLauncher/2.0 https://github.com/omerijavan-sys/AURORA-EMPIRE';
const HOURS_KEPT = 48; // the widget only needs today and tomorrow, which saves mobile data
const NUMBER = /^-?\d{1,3}(\.\d{1,4})?$/;

const failure = (status, error) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export function createWeatherHandler({ fetchForecast = fetch } = {}) {
  return async function handle(request) {
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });

    const params = new URL(request.url, 'http://localhost').searchParams;
    // Anything besides the two coordinates would slip past the cache.
    if ([...params.keys()].sort().join() !== 'lat,lon') return failure(400, 'Send lat and lon only.');
    const [lat, lon] = [params.get('lat'), params.get('lon')];
    if (!NUMBER.test(lat) || !NUMBER.test(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return failure(400, 'Those coordinates are not valid.');
    }

    try {
      // Two decimals is about one kilometre.
      const url = `${UPSTREAM}?lat=${Number(lat).toFixed(2)}&lon=${Number(lon).toFixed(2)}`;
      const response = await fetchForecast(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return failure(502, 'The weather service did not answer.');
      const forecast = await response.json();
      const timeseries = forecast.properties.timeseries.slice(0, HOURS_KEPT);
      return Response.json(
        { source: 'MET Norway, CC BY 4.0', properties: { timeseries } },
        { headers: { 'Cache-Control': 'public, max-age=1800, s-maxage=3600' } },
      );
    } catch {
      return failure(502, 'The weather service did not answer.');
    }
  };
}
