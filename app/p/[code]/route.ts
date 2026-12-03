// app/p/[code]/route.ts
// Older short links (protankr.com/p/XXXX) now go to the pilot intake page. Codes are no longer needed.
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  return NextResponse.redirect(new URL("/pilot", req.url), 307);
}
