// POST /api/sandboxes   publish a project snapshot (<= 16 KB); returns { id, deleteToken }
import { handlePublish, storeFor } from "../../_lib/api.ts";
import { clientInfo } from "../../_lib/client.ts";
import type { PagesFunction } from "../../_lib/types.ts";

export const onRequestPost: PagesFunction = ({ request, env }) => handlePublish(request, storeFor(env.DB), clientInfo(request, env));
