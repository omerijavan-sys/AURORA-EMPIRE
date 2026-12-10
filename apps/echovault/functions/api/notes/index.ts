// POST /api/notes   publish text-only study notes (never audio); returns { id, deleteToken }
import { handleShare, storeFor } from "../../_lib/api.ts";
import { clientInfo } from "../../_lib/client.ts";
import type { PagesFunction } from "../../_lib/types.ts";

export const onRequestPost: PagesFunction = ({ request, env }) => handleShare(request, storeFor(env.DB), clientInfo(request, env, "share"));
