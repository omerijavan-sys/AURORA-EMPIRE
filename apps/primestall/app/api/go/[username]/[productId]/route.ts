import { route } from "@/lib/server/cf";
import { HttpError, rateLimit, requireDb } from "@/lib/server/http";
import { creatorByUsername, loadProduct, track } from "@/lib/server/stores";

/** Outbound affiliate-link products: count the click, then send the visitor on. */
export const GET = route<{ username: string; productId: string }>(async (req, env, { username, productId }) => {
  const db = requireDb(env);
  const c = await creatorByUsername(db, username);
  const p = await loadProduct(db, c.id, productId);
  if (p.type !== "link" || !p.link?.url || !p.active) throw new HttpError(404, "Link not found.");
  try {
    await rateLimit(db, env, req, "track", 600);
    await track(db, c, "click", p.id, new URL(req.url).searchParams.get("ref"));
  } catch {
    /* never block the redirect on analytics */
  }
  return new Response(null, { status: 302, headers: { Location: p.link.url, "Cache-Control": "no-store" } });
});
