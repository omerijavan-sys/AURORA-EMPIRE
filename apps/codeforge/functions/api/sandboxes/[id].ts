// GET    /api/sandboxes/:id   read a published snapshot (counts a view)
// DELETE /api/sandboxes/:id   unpublish, with "Authorization: Bearer <deleteToken>"
import { handleDelete, handleGet, storeFor } from "../../_lib/api.ts";
import type { PagesFunction } from "../../_lib/types.ts";

export const onRequestGet: PagesFunction<"id"> = ({ params, env }) => handleGet(String(params.id), storeFor(env.DB));
export const onRequestDelete: PagesFunction<"id"> = ({ params, request, env }) => handleDelete(String(params.id), request, storeFor(env.DB));
