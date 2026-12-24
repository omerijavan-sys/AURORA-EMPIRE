import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** The files somebody needs right after signing in, for the sign-in page (/ai/signin/) to fetch while Google's answer is checked. */
const preload = (): Plugin => ({
  name: 'preload-list',
  generateBundle(_, bundle) {
    const files = new Set<string>(['poster.webp']);
    const add = (name: string) => {
      const c = bundle[name];
      if (files.has(name) || c?.type !== 'chunk') return;
      files.add(name);
      c.viteMetadata?.importedCss.forEach((f) => files.add(f));
      c.imports.forEach(add);
    };
    const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
    for (const c of [chunks.find((x) => x.isEntry), ...['/src/ui/App.tsx', '/src/engine.ts'].map((end) => chunks.find((x) => x.facadeModuleId?.endsWith(end)))]) if (c) add(c.fileName); else this.error('preload.json: a part of the app is missing');
    this.emitFile({ type: 'asset', fileName: 'preload.json', source: JSON.stringify([...files]) });
  },
});

export default defineConfig({
  plugins: [react(), preload()],
  worker: { format: 'es' },
  server: { port: 5173, proxy: { '/api': `http://127.0.0.1:${process.env.PORT || 8787}` } },
});
