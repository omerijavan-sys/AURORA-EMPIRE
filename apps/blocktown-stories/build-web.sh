#!/bin/sh
# Rebuilds the website version: /blocktown/ (the page) and lib/blocktown.js (the server function).
set -e
cd "$(dirname "$0")"
npm ci --no-audit --no-fund
npx tsc -p .
VITE_WEB=1 npx vite build --base=./ --outDir=../../blocktown --emptyOutDir
npx esbuild server/web.ts --bundle --platform=node --format=esm --target=node22 --legal-comments=eof \
  --banner:js="// Built by apps/blocktown-stories/build-web.sh. Do not edit.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" \
  --outfile=../../lib/blocktown.js
