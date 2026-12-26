/**
 * The Workspace's program check: how Aurora runs, builds and tests a project in the terminal sandbox before she calls it
 * done (the tool test_program in aurora-ws-agent.ts, and the automatic check when she finishes).
 *
 * detectChecks() reads the project's files and returns its steps, in order:
 *   install  packages (npm install, pip install -r requirements.txt)
 *   build    the build or a compile check (npm run build, tsc --noEmit, python -m compileall, go build, cargo build, node --check)
 *   test     the tests, when the project has some (npm test, pytest, go test, cargo test)
 *   start    runs the program for 20 seconds: a program that ends with exit 0, or a server that keeps running, passes
 * A static site (index.html, CSS, JS with no package.json) has no steps here: the Workspace opens it in a hidden preview and
 * sends its errors back to Aurora instead.
 *
 * verdict() turns a step's exit code and output into passed / failed / unavailable (the tool isn't installed in the sandbox)
 * / unfinished (still running when the wait ended). Only "failed" sends Aurora back to fix the code.
 *
 * Pure TypeScript, no Deno APIs, so it can be tested with Node.
 */

export type StepName = "install" | "build" | "test" | "start";
export const STEP_NAMES: StepName[] = ["install", "build", "test", "start"];
export type CheckStep = { step: StepName; label: string; command: string; wait: number };
export type Verdict = { status: "passed" | "failed" | "unavailable" | "unfinished"; why: string };

/** Seconds a program runs in the start step before it counts as "keeps running" (a server, a game loop). */
export const START_SECONDS = 20;
const timed = (cmd: string) => `timeout -k 5 ${START_SECONDS} ${cmd}`;

const JS_ENTRY = ["server.js", "index.js", "main.js", "app.js", "src/index.js", "src/server.js", "src/main.js"];
const PY_ENTRY = ["main.py", "app.py", "run.py", "server.py", "bot.py", "src/main.py"];
const isPyTest = (p: string) => /(^|\/)(test_[^/]*|[^/]*_test)\.py$/.test(p) || /^tests?\//.test(p) && p.endsWith(".py");
const usesBrowser = (code: string) => /\b(document|window|localStorage|navigator)\s*\./.test(code);

/** The project's check steps, from its files (paths at the project root). */
export function detectChecks(files: Map<string, string>): { kind: string; steps: CheckStep[]; note?: string } {
  const has = (p: string) => files.has(p);
  const paths = [...files.keys()];

  if (has("package.json")) {
    // deno-lint-ignore no-explicit-any
    let pkg: any = null;
    try { pkg = JSON.parse(files.get("package.json") ?? ""); } catch { /* npm install reports it */ }
    const scripts: Record<string, string> = pkg && typeof pkg.scripts === "object" && pkg.scripts ? pkg.scripts : {};
    const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
    const steps: CheckStep[] = [{ step: "install", label: "Installing packages", command: "npm install --no-audit --no-fund --loglevel=error", wait: 110 }];
    if (scripts.build) steps.push({ step: "build", label: "Building", command: "npm run build", wait: 110 });
    else if (has("tsconfig.json") && "typescript" in deps) steps.push({ step: "build", label: "Checking types", command: "npx tsc --noEmit", wait: 90 });
    if (scripts.test && !/no test specified/i.test(scripts.test)) steps.push({ step: "test", label: "Running the tests", command: "CI=true npm test", wait: 110 });
    if (scripts.start) steps.push({ step: "start", label: "Starting the program", command: `PORT=4719 ${timed("npm start")}`, wait: START_SECONDS + 15 });
    else if (scripts.dev && !scripts.build) steps.push({ step: "start", label: "Starting the program", command: `PORT=4719 ${timed("npm run dev")}`, wait: START_SECONDS + 15 });
    else if (!scripts.build) {
      const main = typeof pkg?.main === "string" && has(pkg.main) ? pkg.main : JS_ENTRY.find((p) => has(p) && !usesBrowser(files.get(p) ?? ""));
      if (main && !has("index.html")) steps.push({ step: "start", label: "Starting the program", command: `PORT=4719 ${timed(`node ${q(main)}`)}`, wait: START_SECONDS + 15 });
    }
    return { kind: "Node.js", steps };
  }

  if (has("go.mod")) {
    const steps: CheckStep[] = [{ step: "build", label: "Building", command: "go build ./...", wait: 110 }];
    if (paths.some((p) => p.endsWith("_test.go"))) steps.push({ step: "test", label: "Running the tests", command: "go test ./...", wait: 110 });
    return { kind: "Go", steps };
  }

  if (has("Cargo.toml")) {
    return { kind: "Rust", steps: [
      { step: "build", label: "Building", command: "cargo build -q", wait: 110 },
      { step: "test", label: "Running the tests", command: "cargo test -q", wait: 110 },
    ] };
  }

  const py = paths.filter((p) => p.endsWith(".py"));
  if (py.length) {
    const pip = (args: string) => `(python3 -m pip install -q ${args} || python3 -m pip install -q --user --break-system-packages ${args})`;
    const steps: CheckStep[] = [];
    if (has("requirements.txt")) steps.push({ step: "install", label: "Installing packages", command: pip("-r requirements.txt"), wait: 110 });
    steps.push({ step: "build", label: "Checking the code compiles", command: "python3 -m compileall -q -x '(^|/)(\\.venv|venv|node_modules)/' .", wait: 60 });
    if (py.some(isPyTest)) steps.push({ step: "test", label: "Running the tests", command: `(python3 -m pytest --version >/dev/null 2>&1 || ${pip("pytest")}) && python3 -m pytest -q --tb=short -p no:cacheprovider`, wait: 110 });
    const entry = PY_ENTRY.find(has) ?? (py.filter((p) => !isPyTest(p) && !p.includes("/")).length === 1 ? py.find((p) => !isPyTest(p) && !p.includes("/")) : undefined);
    if (entry) steps.push({ step: "start", label: "Starting the program", command: `PORT=4719 ${timed(`python3 ${q(entry)}`)} < /dev/null`, wait: START_SECONDS + 15 });
    return { kind: "Python", steps };
  }

  if (!has("index.html")) {
    const main = JS_ENTRY.find((p) => has(p) && !usesBrowser(files.get(p) ?? ""));
    if (main) return { kind: "Node.js script", steps: [
      { step: "build", label: "Checking the code", command: `node --check ${q(main)}`, wait: 30 },
      { step: "start", label: "Starting the program", command: `PORT=4719 ${timed(`node ${q(main)}`)} < /dev/null`, wait: START_SECONDS + 15 },
    ] };
  }
  return { kind: has("index.html") ? "static site" : "unknown", steps: [], note: has("index.html") ? "A static site runs in the Preview tab; the Workspace opens it there and sends its errors back." : "Nothing to run: no package.json, Python, Go, Rust or Node.js program found at the project's root." };
}
const q = (p: string) => `'${p.replace(/'/g, `'\\''`)}'`;

/**
 * The check of the program in `folder` (a project made in its own folder, like vibetok/): the same steps as at the root,
 * read from that folder's files, each run after cd into it.
 */
export function checksIn(files: Map<string, string>, folder: string): ReturnType<typeof detectChecks> & { folder: string } {
  if (!folder) return { ...detectChecks(files), folder: "" };
  const pre = `${folder}/`;
  const r = detectChecks(new Map([...files].filter(([p]) => p.startsWith(pre)).map(([p, c]) => [p.slice(pre.length), c])));
  return { ...r, folder, steps: r.steps.map((st) => ({ ...st, command: `cd ${q(folder)} && ${st.command}` })), ...(r.note ? { note: r.note.replace("the project's root", folder) } : {}) };
}

/** Whether a step passed, from its exit code (undefined while it still runs) and output. */
export function verdict(step: CheckStep, exit: number | undefined, running: boolean, output: string): Verdict {
  const tool = /(?:^|\n)(?:sh: \d+: |bash: |\/bin\/sh: \d*:? ?)?(npm|npx|node|python3|go|cargo)(?:: command)? not found/.exec(output)?.[1];
  if (exit === 127 || tool) return { status: "unavailable", why: `${tool ?? "a tool it needs"} isn't installed in the sandbox, so this step couldn't run` };
  if (running || exit === undefined) return { status: "unfinished", why: `it was still running after ${step.wait} s` };
  if (step.step === "start") {
    if (/EADDRINUSE/.test(output)) return { status: "failed", why: "its port is already in use" };
    if (exit === 124 || exit === 137) return { status: "passed", why: `it started and kept running for ${START_SECONDS} s` };
    if (exit === 0) return { status: "passed", why: "it ran and finished without an error" };
    if (/EOFError/.test(output) && /input\(/.test(output)) return { status: "passed", why: "it ran until it waited for typed input" };
    return { status: "failed", why: `it stopped with exit code ${exit}` };
  }
  return exit === 0 ? { status: "passed", why: "passed" } : { status: "failed", why: `exit code ${exit}` };
}

/** The end of a long output (errors are usually last), with its start when that fits. */
export function tail(s: string, max = 8000): string {
  if (s.length <= max) return s;
  return `${s.slice(0, 1200)}\n…(${s.length - max} characters cut)…\n${s.slice(-(max - 1200))}`;
}

/** "install, build and test" */
export const listed = (xs: string[]) => xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
