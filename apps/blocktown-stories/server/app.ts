import express, { type Request, type Response, type NextFunction } from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { guarded, visitorFrom } from './access';
import type { RouteName } from './routes';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // A small guard so one browser cannot burn through the free Groq quota.
  const hits = new Map<string, number[]>();
  app.use('/api', (req, res, next) => {
    const now = Date.now();
    const recent = (hits.get(req.ip ?? '') ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 40) return void res.status(429).json({ error: 'Too many requests. Wait a minute.' });
    hits.set(req.ip ?? '', [...recent, now]);
    next();
  });

  const send = (name: RouteName) => async (req: Request, res: Response) => {
    const reply = await guarded(name, req.body, visitorFrom((h) => req.get(h), req.ip ?? null));
    res.status(reply.status).json(reply.body);
  };
  app.get('/api/health', send('health'));
  app.post('/api/script', send('script'));
  app.post('/api/episode', send('episode'));
  app.post('/api/direct', send('direct'));
  app.post('/api/tts', send('tts'));
  app.use('/api', (_req, res) => void res.status(404).json({ error: 'Not found' }));

  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get(['/pricing', '/account', '/payment', '/admin'], (_req, res) => res.sendFile('index.html', { root: dist }));
  }

  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status ?? 500;
    res.status(status).json({ error: status === 500 ? 'Server error.' : err.message });
  });
  return app;
}
