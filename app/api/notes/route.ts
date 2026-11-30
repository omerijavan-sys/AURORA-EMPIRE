import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { sendNote } from "@/lib/server/service";

export const POST = (request: NextRequest) => handle(request, ({ ctx, body, caller }) => sendNote(ctx, body, caller));
