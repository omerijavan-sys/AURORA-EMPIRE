import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const SITE_ROOT = resolve(__dirname, '..');
const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

/**
 * Dev only: the experience references the live site's pictures by root-relative `/assets/...`
 * URLs (the same origin in production). While developing, serve those straight from the parent
 * site folder so nothing has to be copied or replaced.
 */
function siteAssets(): Plugin {
  return {
    name: 'aurora-site-assets',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (!url.startsWith('/assets/')) return next();
        const file = normalize(join(SITE_ROOT, decodeURIComponent(url)));
        if (!file.startsWith(SITE_ROOT) || !existsSync(file) || !statSync(file).isFile()) return next();
        const type = MIME[extname(file).toLowerCase()];
        if (!type) return next();
        res.setHeader('Content-Type', type);
        createReadStream(file).pipe(res);
      });
    },
  };
}

// Relative base so the built site can be hosted from any sub-folder.
export default defineConfig({
  base: './',
  plugins: [react(), siteAssets()],
  server: { host: true, port: 5173 },
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
