// app/api/trips/signatures/route.ts
//
// The drawn signatures of the drivers who signed on one trip, for the PTD. Signatures are private per driver in the table,
// so this reads them with the service client, and only for a member of the trip's company and only for the drivers who
// actually signed on that trip.

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { savedSignatures, tripSignerIds } from "@/lib/trips/signaturesServer";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    const caller = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const me = (await caller.auth.getUser(token)).data.user;
    if (!me) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    const tripId = String(((await req.json().catch(() => ({}))) as { tripId?: string }).tripId ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(tripId)) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    const admin = getServiceSupabase();
    const { data: trip } = await admin.from("trips").select("company_id").eq("trip_id", tripId).maybeSingle();
    if (!trip) return NextResponse.json({ error: "Trip not found." }, { status: 404 });
    const { data: mem } = await admin.from("user_companies").select("role").eq("company_id", (trip as { company_id: string }).company_id).eq("user_id", me.id).maybeSingle();
    if (!mem) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
    return NextResponse.json({ signatures: await savedSignatures(admin, await tripSignerIds(admin, tripId)) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
