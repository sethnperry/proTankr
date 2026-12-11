// app/api/petition/admin/route.ts
//
// Petition signatures for the owner (super admin only): the full list, and the working-list edits (change a name, email
// or shift; withdraw a signer; restore one). Read and written with the service role: signers' details are not visible
// to any company, including the company they work for. Withdrawing keeps the row, so nothing is lost by mistake.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";

export const runtime = "nodejs";

async function owner(req: NextRequest, admin: ReturnType<typeof getServiceSupabase>) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const { data: u } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!u.user) return null;
  const { data: sa } = await admin.from("super_admins").select("user_id").eq("user_id", u.user.id).maybeSingle();
  return sa ? u.user.id : null;
}

const COLS = "signature_id,name,email,shift,signature_path,statement_text,signed_at,withdrawn_at,withdrawn_note";

export async function GET(req: NextRequest) {
  try {
    const admin = getServiceSupabase();
    if (!(await owner(req, admin))) return NextResponse.json({ error: "Owner only." }, { status: 403 });
    const { data, error } = await admin.from("petition_signatures").select(COLS).order("signed_at", { ascending: true }).limit(5000);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ signatures: data ?? [] });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = getServiceSupabase();
    if (!(await owner(req, admin))) return NextResponse.json({ error: "Owner only." }, { status: 403 });
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const id = String(b.id ?? "");
    if (!id) return NextResponse.json({ error: "Missing id." }, { status: 400 });
    const action = String(b.action ?? "");

    if (action === "withdraw") {
      const note = String(b.note ?? "").trim().slice(0, 300) || null;
      const { error } = await admin.from("petition_signatures").update({ withdrawn_at: new Date().toISOString(), withdrawn_note: note }).eq("signature_id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }
    if (action === "restore") {
      const { error } = await admin.from("petition_signatures").update({ withdrawn_at: null, withdrawn_note: null }).eq("signature_id", id);
      if (error) return NextResponse.json({ error: error.code === "23505" ? "That email has signed again. Withdraw or edit the other one first." : error.message }, { status: error.code === "23505" ? 409 : 500 });
      return NextResponse.json({ ok: true });
    }
    if (action === "update") {
      const name = String(b.name ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
      const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
      const shift = String(b.shift ?? "").toLowerCase();
      if (name.length < 2) return NextResponse.json({ error: "Enter a name." }, { status: 400 });
      if (email && !/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "That email doesn't look right." }, { status: 400 });
      if (shift && shift !== "day" && shift !== "night") return NextResponse.json({ error: "Shift must be day or night." }, { status: 400 });
      const { error } = await admin.from("petition_signatures").update({ name, email: email || null, shift: shift || null }).eq("signature_id", id);
      if (error) return NextResponse.json({ error: error.code === "23505" ? "Another active signature already uses that email." : error.message }, { status: error.code === "23505" ? 409 : 500 });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
