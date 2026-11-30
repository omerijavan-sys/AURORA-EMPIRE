import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { recordView } from "@/lib/server/service";

type Params = { params: Promise<{ handle: string }> };

export const POST = async (request: NextRequest, { params }: Params) => {
  const { handle: name } = await params;
  return handle(request, ({ ctx, body, caller }) => recordView(ctx, name, body, caller));
};
