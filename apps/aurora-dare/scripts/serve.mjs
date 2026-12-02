// "npm start": serves the built game from the out folder.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

// fileURLToPath keeps folders with spaces, and Windows drive letters, working.
const out = fileURLToPath(new URL("../out/", import.meta.url));
const port = Number(process.env.PORT) || 3000;
// A game built for a folder of a bigger site (NEXT_PUBLIC_BASE_PATH=/dare) is answered under that folder.
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".ico": "image/x-icon",
};
const SQUEEZE = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".txt"]);

createServer(async (request, response) => {
  try {
    let path = decodeURIComponent(new URL(request.url, "http://local").pathname);
    if (base && (path === base || path.startsWith(`${base}/`))) path = path.slice(base.length) || "/";
    let file = normalize(join(out, path));
    if (file !== normalize(out) && !file.startsWith(normalize(out).replace(/[/\\]?$/, sep))) throw new Error("outside");
    const found = await stat(file).catch(() => null);
    if (!found) file = join(out, "404.html");
    else if (found.isDirectory()) file = join(file, "index.html");
    const type = extname(file);
    const headers = {
      "Content-Type": TYPES[type] ?? "application/octet-stream",
      "Cache-Control": path.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache",
    };
    const gzip = SQUEEZE.has(type) && /\bgzip\b/.test(request.headers["accept-encoding"] ?? "");
    if (gzip) headers["Content-Encoding"] = "gzip";
    response.writeHead(found ? 200 : 404, headers);
    const stream = createReadStream(file).on("error", () => response.end());
    if (gzip) stream.pipe(createGzip()).pipe(response);
    else stream.pipe(response);
  } catch {
    response.writeHead(400).end("Bad request");
  }
}).listen(port, () => console.log(`Aurora Dare is running at http://localhost:${port}`));
