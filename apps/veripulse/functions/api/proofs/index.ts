// POST /api/proofs        register a proof (receipt only, never media)
// GET  /api/proofs?sha256= find a proof by file hash
import { handleFindByHash, handlePublish, json, storeFor } from "../../_lib/ledger.ts";
import type { PagesFunction } from "../../_lib/types.ts";

export const onRequestPost: PagesFunction = ({ request, env }) =>
  handlePublish(request, storeFor(env.DB), {
    ip: request.headers.get("cf-connecting-ip") ?? "unknown",
    salt: env.RATE_SALT,
    limitPerHour: Number(env.PUBLISH_LIMIT_PER_HOUR) || 20,
  });

export const onRequestGet: PagesFunction = ({ request, env }) => {
  const sha = new URL(request.url).searchParams.get("sha256");
  return sha ? handleFindByHash(sha, storeFor(env.DB)) : json({ error: "Pass ?sha256=<hex> or use /api/proofs/<id>" }, 400);
};
