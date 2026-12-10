# CodeForge Live

A zero-server-cost browser IDE and micro-app playground. Write, run and share React, HTML/CSS/JS and Python apps
entirely in the browser, then publish them to a short `/s/<id>` link with a QR code.

- **Workbench**: collapsible file tree, tabbed CodeMirror 6 editor (obsidian theme, per-file undo), resizable split
  preview with phone/tablet widths and full screen, and a console that shows logs/errors and evaluates JS or Python.
- **Web mode**: a built-in module loader inside the sandbox. Babel standalone compiles JSX/TS to CommonJS, local
  imports resolve against project files (`.css`/`.json` imports too), npm packages load from esm.sh with one pinned
  React. Plain HTML/CSS/JS runs without Babel. Live preview refreshes as you type.
- **Python mode**: Pyodide (CPython on WebAssembly) in a Web Worker started inside the sandbox; stdout/stderr,
  `plt.show()` figures as images, `codeforge.html(...)`, multi-file imports and auto-loaded packages (numpy, matplotlib…).
- **Templates**: React Liquid Glass UI, HTML5 Canvas Mini-Game (Ember Drift), Python Data & Math Lab, Vanilla JS API
  Tester, plus blank web and Python.
- **Publishing**: snapshots up to 16 KB go to Cloudflare D1 behind `/api/sandboxes` and open at `/s/<id>/` (full screen,
  console, QR, Remix). Bigger projects, offline use or plain static hosting fall back to `#c=` links that carry the
  LZ-compressed code (`lz-string`) and never touch a server. The publishing browser keeps a delete token to unpublish.
- **Library & export**: unlimited projects in `localStorage` with autosave; export as `.zip` (sources, README and a
  runnable `standalone.html`) or as one standalone HTML file.

## Security model

Everything a user writes, and everything anyone publishes, runs only in
`<iframe sandbox="allow-scripts allow-modals allow-forms allow-popups allow-pointer-lock allow-downloads">`
**without** `allow-same-origin` (`src/components/runtime/SandboxFrame.tsx`). The frame has an opaque origin, so code
inside can't read CodeForge's localStorage (projects, delete tokens), can't reach `window.parent`'s DOM, can't
navigate the top window, and its requests to `/api` are cross-origin without credentials (and get no CORS headers).
Code inside gets an in-memory `localStorage` shim so apps that use storage still work. Messages from the frame are
filtered to known shapes and shown as text only. Python runs in a worker created inside that same frame.

The server never runs or renders stored code. It validates the snapshot shape and file paths, caps the canonical JSON at
16 KB (bytes, not characters), reads at most 18 KB of any request body even when `content-length` lies, and limits
publishes per hashed client IP per hour (`PUBLISH_LIMIT_PER_HOUR`, default 20).

## Develop

```bash
npm install
npm run dev          # http://localhost:3000 (publishing falls back to #c= links: no /api in next dev)
npm run typecheck    # app + Pages Functions
npm test             # node --test: snapshot rules, API handlers, the in-sandbox loader with real Babel
npm run build:pages  # static export to out/ for Cloudflare Pages
npm run pages:dev    # build + wrangler pages dev with /api on a local D1 (run db:init:local once)
npm run export       # build for /codeforge on the AURORA EMPIRE site and copy it to ../../codeforge
```

Deploying: see [DEPLOY-CLOUDFLARE.md](DEPLOY-CLOUDFLARE.md).

## CDNs used at run time (inside the sandbox only)

| What | From | Pinned in |
| --- | --- | --- |
| Babel standalone 7.29.18 | cdn.jsdelivr.net | `src/lib/runtime/cdn.ts` |
| Pyodide 0.27.7 (full) | cdn.jsdelivr.net/pyodide | `src/lib/runtime/cdn.ts` |
| npm packages, React 19.2.0 | esm.sh | `src/lib/runtime/cdn.ts` |
| Tailwind (React template only) | cdn.tailwindcss.com | the template's `index.html` |

None of these are bundled, so the build stays far below Cloudflare Pages' 25 MiB file limit.
