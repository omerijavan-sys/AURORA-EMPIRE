// Size budget: fails if the app's compressed code grows past what a cheap phone on 3G should download.
// Run after a build: node test/size.cjs   (Primegram X downloads about 615 KB on first open; Elite stays far below.)
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const dir = path.join(__dirname, '../build/assets/assets');
const BUDGET = { js: 55 * 1024, css: 5 * 1024 };
let fail = false;
for (const ext of ['js', 'css']) {
  const total = fs.readdirSync(dir).filter(f => f.endsWith('.' + ext)).reduce((n, f) => n + zlib.gzipSync(fs.readFileSync(path.join(dir, f)), { level: 9 }).length, 0);
  const ok = total <= BUDGET[ext]; if (!ok) fail = true;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${ext}: ${(total / 1024).toFixed(1)} KB compressed (budget ${BUDGET[ext] / 1024} KB)`);
}
process.exit(fail ? 1 : 0);
