import { route } from "@/lib/server/cf";
import { bearer, HttpError, json, rateLimit, requireDb } from "@/lib/server/http";
import { authCreator } from "@/lib/server/stores";
import { newId } from "@/lib/validate";

const MAX_BYTES = 95 * 1024 * 1024; // Workers request bodies cap at 100 MB on the free plan

/** Upload a product file to the optional R2 bucket (binding FILES). Body = raw file, ?name=preset-pack.zip */
export const POST = route(async (req, env) => {
  const db = requireDb(env);
  const c = await authCreator(db, bearer(req));
  if (!env.FILES) throw new HttpError(501, "File uploads need the optional R2 bucket. Paste a private file link instead.", "no_files");
  await rateLimit(db, env, req, "upload", 60);
  const len = Number(req.headers.get("content-length") ?? "0");
  if (!len || len > MAX_BYTES) throw new HttpError(413, "Files up to 95 MB.");
  const rawName = new URL(req.url).searchParams.get("name") ?? "file";
  const name = rawName.replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "file";
  const key = `files/${c.id.replace(/[^A-Za-z0-9_-]/g, "")}/${newId()}-${name}`;
  await env.FILES.put(key, req.body!, { httpMetadata: { contentType: req.headers.get("content-type") || "application/octet-stream" } });
  return json({ fileKey: key, fileName: name }, 201);
});
