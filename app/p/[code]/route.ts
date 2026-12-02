// app/p/[code]/route.ts
// Short link for the text message: protankr.com/p/XXXXXXXX goes to the pilot page with the code filled in.
import { NextRequest, NextResponse } from "next/server";
import { normalizeCode } from "@/lib/pilot/code";

export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const url = new URL("/pilot", req.url);
  url.searchParams.set("code", normalizeCode(code));
  return NextResponse.redirect(url, 307);
}
