import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { AppError, wallReact, wallReport } from "@/lib/server/service";

const ACTIONS = { react: wallReact, report: wallReport } as const;

type Params = { params: Promise<{ action: string }> };

export const POST = async (request: NextRequest, { params }: Params) => {
  const { action } = await params;
  return handle(request, ({ ctx, body, caller }) => {
    if (!Object.hasOwn(ACTIONS, action)) throw new AppError(404, "unknown", "Unknown action.");
    return ACTIONS[action as keyof typeof ACTIONS](ctx, body, caller);
  });
};
