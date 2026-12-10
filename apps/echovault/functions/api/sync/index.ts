// GET  /api/sync?vault=&since=   pull encrypted note summaries changed since a time
// POST /api/sync                 push encrypted note summaries ({ vault, items })
import { handleSyncPull, handleSyncPush, storeFor } from "../../_lib/api.ts";
import { clientInfo } from "../../_lib/client.ts";
import type { PagesFunction } from "../../_lib/types.ts";

export const onRequestGet: PagesFunction = ({ request, env }) => handleSyncPull(new URL(request.url), storeFor(env.DB), clientInfo(request, env, "sync"));
export const onRequestPost: PagesFunction = ({ request, env }) => handleSyncPush(request, storeFor(env.DB), clientInfo(request, env, "sync"));
