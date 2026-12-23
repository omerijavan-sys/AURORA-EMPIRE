// Lets plain Node (22.6+, --experimental-transform-types) run the studio's .ts files in tests: "./types" finds types.ts,
// "@/" is src/, and "react" is a tiny stand-in (the store only uses useSyncExternalStore in components).
import { existsSync } from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url'; import path from 'node:path';
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
export async function resolve(spec, ctx, next) {
  if (spec === 'react') return { url: 'data:text/javascript,export const useSyncExternalStore=()=>{};export default {}', shortCircuit: true };
  let s = spec.startsWith('@/') ? path.join(SRC, spec.slice(2)) : spec;
  if ((s.startsWith('.') || s.startsWith('/')) && ctx.parentURL && !path.extname(s)) {
    const base = s.startsWith('/') ? s : path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), s);
    for (const ext of ['.ts', '.tsx', '/index.ts']) if (existsSync(base + ext)) return { url: pathToFileURL(base + ext).href, shortCircuit: true };
  }
  return next(s, ctx);
}
