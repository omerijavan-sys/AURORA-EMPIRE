// GET  /api/docs?vault=&cursor=   pull encrypted text-only document records stored after a cursor
// POST /api/docs                  push encrypted text-only document records ({ vault, items })
import { handlePull, handlePush, storeFor } from "../../_lib/api.ts";
import { clientInfo } from "../../_lib/client.ts";
import { preflight, withCors } from "../../_lib/cors.ts";
import type { PagesFunction } from "../../_lib/types.ts";

export const onRequestGet: PagesFunction = ({ request, env }) => withCors(request, env, handlePull(new URL(request.url), storeFor(env.DB), clientInfo(request, env)));
export const onRequestPost: PagesFunction = ({ request, env }) => withCors(request, env, handlePush(request, storeFor(env.DB), clientInfo(request, env)));
export const onRequestOptions: PagesFunction = ({ request, env }) => preflight(request, env);
