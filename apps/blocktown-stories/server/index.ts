import 'dotenv/config';
import { createApp } from './app';

const port = Number(process.env.PORT) || 8787;
// Local only by default: anyone who can reach this server can spend your Groq quota.
const host = process.env.HOST || '127.0.0.1';
createApp().listen(port, host, () => {
  console.log(`BlockTown server on http://${host}:${port}`);
  if (!process.env.GROQ_API_KEY) console.log('GROQ_API_KEY is not set: script writing and AI directing are off.');
});
