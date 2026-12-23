// Runs the studio's unit tests: bundles each test/*.test.ts with esbuild (installed with Vite) and runs it with node --test.
import { build } from "esbuild";
import { readdirSync, mkdtempSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const out = mkdtempSync(join(tmpdir(), "aurora-ai-test-"));
const files = readdirSync(here).filter((f) => f.endsWith(".test.ts"));
await build({ entryPoints: files.map((f) => join(here, f)), outdir: out, bundle: true, platform: "node", format: "esm", outExtension: { ".js": ".mjs" },
  alias: { "@": join(here, "../src") }, logLevel: "warning", external: ["node:*"] });
const r = spawnSync(process.execPath, ["--test", ...files.map((f) => join(out, f.replace(/\.ts$/, ".mjs")))], { stdio: "inherit" });
process.exit(r.status ?? 1);
