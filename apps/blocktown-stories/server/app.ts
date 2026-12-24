import express, { type Request, type Response, type NextFunction } from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { direct, GroqError, writeScript } from './groq';
import { synthesize, VOICE } from './tts';
import { splitWords } from '../shared/text';

const MAX_SCRIPT_WORDS = 400;

class BadRequest extends Error {}

function text(body: unknown, field: string, maxChars: number): string {
  const v = (body as Record<string, unknown> | undefined)?.[field];
  if (typeof v !== 'string' || !v.trim()) throw new BadRequest(`Missing "${field}".`);
  if (v.length > maxChars) throw new BadRequest(`"${field}" is too long (limit ${maxChars} characters).`);
  return v.trim();
}
function scriptFrom(body: unknown): string {
  const script = text(body, 'script', 4000);
  const n = splitWords(script).length;
  if (n < 3) throw new BadRequest('The script is too short.');
  if (n > MAX_SCRIPT_WORDS) throw new BadRequest(`The script is too long (${n} words, limit ${MAX_SCRIPT_WORDS}).`);
  return script;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // A small guard so one browser cannot burn through the free Groq quota.
  const hits = new Map<string, number[]>();
  app.use('/api', (req, res, next) => {
    const now = Date.now();
    const recent = (hits.get(req.ip ?? '') ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 40) return void res.status(429).json({ error: 'Too many requests. Wait a minute.' });
    hits.set(req.ip ?? '', [...recent, now]);
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ groq: Boolean(process.env.GROQ_API_KEY), voice: VOICE });
  });
  app.post('/api/script', async (req, res) => {
    res.json(await writeScript(text(req.body, 'idea', 500)));
  });
  app.post('/api/direct', async (req, res) => {
    res.json(await direct(scriptFrom(req.body)));
  });
  app.post('/api/tts', async (req, res) => {
    const script = scriptFrom(req.body);
    const speed = Math.min(1.4, Math.max(0.7, Number(req.body?.speed) || 1));
    try {
      const speech = await synthesize(script, speed);
      res.json({ audio: speech.audio.toString('base64'), words: speech.words, duration: speech.duration, estimated: speech.estimated });
    } catch (e) {
      console.error('TTS failed:', (e as Error).message);
      res.status(502).json({ error: 'The Edge voice service could not be reached.' });
    }
  });
  app.use('/api', (_req, res) => void res.status(404).json({ error: 'Not found' }));

  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  if (existsSync(dist)) app.use(express.static(dist));

  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof BadRequest ? 400 : err instanceof GroqError ? err.status : (err.status ?? 500);
    if (status >= 500) console.error(err.message);
    res.status(status).json({ error: status === 500 ? 'Server error.' : err.message });
  });
  return app;
}
