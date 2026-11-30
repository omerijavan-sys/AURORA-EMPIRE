import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/context";
import { pulse } from "@/lib/server/service";

export const dynamic = "force-dynamic";
export const GET = (request: NextRequest) => handle(request, ({ ctx }) => pulse(ctx));
