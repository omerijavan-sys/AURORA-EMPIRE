// GET    /api/notes/:id   read shared notes (counts a view)
// DELETE /api/notes/:id   unshare, with "Authorization: Bearer <deleteToken>"
import { handleDeleteNote, handleGetNote, storeFor } from "../../_lib/api.ts";
import type { PagesFunction } from "../../_lib/types.ts";

export const onRequestGet: PagesFunction<"id"> = ({ params, env }) => handleGetNote(String(params.id), storeFor(env.DB));
export const onRequestDelete: PagesFunction<"id"> = ({ params, request, env }) => handleDeleteNote(String(params.id), request, storeFor(env.DB));
