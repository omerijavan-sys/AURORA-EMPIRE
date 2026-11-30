import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { AppError, blockNote, deleteNote, reportNote, reveal } from "@/lib/server/service";

const ACTIONS = { reveal, report: reportNote, block: blockNote, delete: deleteNote } as const;

type Params = { params: Promise<{ action: string }> };

export const POST = async (request: NextRequest, { params }: Params) => {
  const { action } = await params;
  return handle(request, ({ ctx, key, body }) => {
    if (!Object.hasOwn(ACTIONS, action)) throw new AppError(404, "unknown", "Unknown action.");
    return ACTIONS[action as keyof typeof ACTIONS](ctx, key, body);
  });
};
