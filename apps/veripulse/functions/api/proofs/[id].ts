// GET /api/proofs/:id   look up a proof for the public certificate and bump its "times verified" counter
import { handleGet, storeFor } from "../../_lib/ledger.ts";
import type { PagesFunction } from "../../_lib/types.ts";

export const onRequestGet: PagesFunction<"id"> = ({ params, env }) => handleGet(String(params.id), storeFor(env.DB));
