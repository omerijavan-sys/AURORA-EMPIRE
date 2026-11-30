import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { wallList, wallPost } from "@/lib/server/service";

export const GET = (request: NextRequest) =>
  handle(request, ({ ctx }) => {
    const q = request.nextUrl.searchParams;
    return wallList(ctx, { sort: q.get("sort"), mood: q.get("mood"), offset: q.get("offset") });
  });
export const POST = (request: NextRequest) => handle(request, ({ ctx, body, caller }) => wallPost(ctx, body, caller));
