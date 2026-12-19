// app/api/petition/admin/route.ts
//
// Petition signatures for the owner (super admin only): the full list, and the working-list edits (change a name, email
// or shift; withdraw a signer; restore one). Read and written with the service role: signers' details are not visible
// to any company, including the company they work for. Withdrawing keeps the row, so nothing is lost by mistake.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { approvedEmail, approvePilotMember, sendEmail } from "@/lib/pilot/onboard";
import { removedEquipmentEmail } from "@/lib/pilot/removedEquipment";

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
    // Where each signer stands with the app: no account, waiting for approval, or approved into Gemini.
    const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const idByEmail = new Map((users?.users ?? []).filter((u) => u.email).map((u) => [u.email!.toLowerCase(), u.id]));
    const { data: pm } = await admin.from("pilot_members").select("user_id, approved_at");
    const pmById = new Map(((pm ?? []) as { user_id: string; approved_at: string | null }[]).map((m) => [m.user_id, m]));
    const signatures = ((data ?? []) as { email: string | null }[]).map((r) => {
      const uid = r.email ? idByEmail.get(r.email.toLowerCase()) : undefined;
      const m = uid ? pmById.get(uid) : undefined;
      return { ...r, pilot: !m ? "none" : m.approved_at ? "approved" : "pending" };
    });
    return NextResponse.json({ signatures });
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

    if (action === "approve") {
      const { data: sig } = await admin.from("petition_signatures").select("email, name").eq("signature_id", id).maybeSingle();
      const email = ((sig as { email: string | null } | null)?.email ?? "").toLowerCase();
      if (!email) return NextResponse.json({ error: "That signer has no email." }, { status: 400 });
      const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
      const u = users?.users?.find((x) => x.email?.toLowerCase() === email);
      const { data: pm } = u ? await admin.from("pilot_members").select("user_id").eq("user_id", u.id).maybeSingle() : { data: null };
      if (!u || !pm) return NextResponse.json({ error: "They haven't asked for the app yet." }, { status: 409 });
      const approved = await approvePilotMember(admin, u.id);
      // What was removed with their own company, so any unit not yet in the fleet can be added without asking the driver.
      try {
        const note = removedEquipmentEmail((u.user_metadata?.full_name as string | undefined) || (sig as { name?: string } | null)?.name || email, approved.removed);
        if (note) {
          const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          await sendEmail({ to: "sethnperry@gmail.com", subject: note.subject, text: note.lines.join("\n"), html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">${note.lines.map((l) => `<div style="min-height:1em;white-space:pre-wrap">${esc(l)}</div>`).join("")}</div>` });
        }
      } catch (e) { console.warn("[petition] removed-equipment email failed (non-fatal):", e); }
      try { const m = approvedEmail(process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "https://protankr.com"); await sendEmail({ to: email, ...m }); } catch (e) { console.warn("[petition] approval email failed:", (e as Error).message); }
      return NextResponse.json({ ok: true });
    }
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
