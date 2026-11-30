import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { deleteAccount, inbox, updateSettings } from "@/lib/server/service";

export const GET = (request: NextRequest) => handle(request, ({ ctx, key }) => inbox(ctx, key));
export const PATCH = (request: NextRequest) => handle(request, ({ ctx, key, body }) => updateSettings(ctx, key, body));
export const DELETE = (request: NextRequest) => handle(request, ({ ctx, key }) => deleteAccount(ctx, key));
