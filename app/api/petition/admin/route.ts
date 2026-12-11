// app/api/petition/admin/route.ts
//
// Petition signatures for the owner (super admin only). Read with the service role: signers' details are not visible to
// any company, including the company they work for.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const admin = getServiceSupabase();
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const { data: u } = token ? await admin.auth.getUser(token) : { data: { user: null } };
    if (!u.user) return NextResponse.json({ error: "Owner only." }, { status: 403 });
    const { data: sa } = await admin.from("super_admins").select("user_id").eq("user_id", u.user.id).maybeSingle();
    if (!sa) return NextResponse.json({ error: "Owner only." }, { status: 403 });
    const { data, error } = await admin.from("petition_signatures").select("signature_id,name,email,shift,signature_path,statement_text,signed_at").order("signed_at", { ascending: true }).limit(5000);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ signatures: data ?? [] });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
