import { route } from "@/lib/server/cf";
import { json, requireDb } from "@/lib/server/http";
import { creatorByUsername, loadProduct, takenSlots } from "@/lib/server/stores";

export const GET = route<{ username: string }>(async (req, env, { username }) => {
  const db = requireDb(env);
  const c = await creatorByUsername(db, username);
  const product = await loadProduct(db, c.id, new URL(req.url).searchParams.get("product"));
  return json({ taken: await takenSlots(db, product.id, Date.now()) });
});
