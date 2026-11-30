import type { NextRequest } from "next/server";
import { handle, requireAdmin } from "@/lib/server/context";
import { review, reviewQueue } from "@/lib/server/service";

export const GET = (request: NextRequest) =>
  handle(request, ({ ctx }) => {
    requireAdmin(request);
    return reviewQueue(ctx);
  });
export const POST = (request: NextRequest) =>
  handle(request, ({ ctx, body }) => {
    requireAdmin(request);
    return review(ctx, body);
  });
