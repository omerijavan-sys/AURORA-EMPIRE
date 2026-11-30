import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { AppError, profile } from "@/lib/server/service";

type Params = { params: Promise<{ handle: string }> };

export const GET = async (request: NextRequest, { params }: Params) => {
  const { handle: name } = await params;
  return handle(request, async ({ ctx }) => {
    const found = await profile(ctx, name);
    if (!found) throw new AppError(404, "no_link", "That link doesn't exist.");
    return found;
  });
};
