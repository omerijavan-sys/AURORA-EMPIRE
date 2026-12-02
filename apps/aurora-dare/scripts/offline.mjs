// Runs after the build: writes the service worker with the list of files to keep on the phone.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../out/", import.meta.url));
// When the game lives in a folder of a bigger site (NEXT_PUBLIC_BASE_PATH=/dare), every address starts with it.
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

async function walk(folder) {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(path)));
    else found.push(path);
  }
  return found;
}

const files = (await walk(out)).map((path) => ({ path, url: "/" + relative(out, path).split(sep).join("/") }));
// The page, its code, styles, font and icons: everything a game needs with no network.
const keep = files.filter(({ url }) =>
  url === "/index.html" || url === "/manifest.webmanifest" || url === "/icons/icon-192.png" ||
  (url.startsWith("/_next/static/") && !url.endsWith(".map") && !url.endsWith(".woff")));
const hash = createHash("sha256");
for (const { path, url } of keep.sort((a, b) => a.url.localeCompare(b.url))) hash.update(url).update(await readFile(path));
const version = hash.digest("hex").slice(0, 12);
const list = keep.map(({ url }) => base + (url === "/index.html" ? "/" : url));

const template = await readFile(new URL("./sw.template.js", import.meta.url), "utf8");
await writeFile(join(out, "sw.js"), template.replaceAll("__BASE__", base).replace("__VERSION__", version).replace("__FILES__", JSON.stringify(list)));
console.log(`offline: ${list.length} files, version ${version}`);
