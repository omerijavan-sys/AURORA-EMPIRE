import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { createUser } from "@/lib/server/service";

export const POST = (request: NextRequest) => handle(request, ({ ctx, body, caller }) => createUser(ctx, body, caller));
