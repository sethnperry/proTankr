// app/api/petition/route.ts
//
// The petition form (public). Saves a name, shift, email and drawn signature with the statement that was signed.
// Nothing here creates an account.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { PETITION_STATEMENT, PETITION_VERSION } from "@/lib/petition/statement";
import { pushPetitionSigned } from "@/lib/petition/notify";

export const runtime = "nodejs";

const hits = new Map<string, number[]>();
const limited = (ip: string) => {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  list.push(now); hits.set(ip, list);
  return list.length > 30; // a table of drivers can share one network
};

export async function POST(req: NextRequest) {
  try {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    if (limited(ip)) return NextResponse.json({ error: "Too many tries. Wait a while and try again." }, { status: 429 });
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const s = (k: string, max = 120) => String(b[k] ?? "").trim().slice(0, max);
    const name = s("name"), email = s("email").toLowerCase(), shift = s("shift", 10).toLowerCase();
    const sig = String(b.signature ?? "").trim();
    if (name.length < 2) return NextResponse.json({ error: "Enter your full name." }, { status: 400 });
    if (shift !== "day" && shift !== "night") return NextResponse.json({ error: "Choose day or night shift." }, { status: 400 });
    if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    // Path data only (M, L, digits, spaces, dots, minus). Anything else is not a drawn signature.
    if (sig.length < 20 || sig.length > 20000 || !/^[MLmlHhVvCcZz0-9\s.,-]+$/.test(sig)) return NextResponse.json({ error: "Draw your signature." }, { status: 400 });

    const admin = getServiceSupabase();
    const ins = await admin.from("petition_signatures").insert({
      name, email, shift, signature_path: sig,
      statement_version: PETITION_VERSION, statement_text: PETITION_STATEMENT,
    }).select("signature_id").single();
    if (ins.error?.code === "23505") return NextResponse.json({ error: "That email has already signed. Thank you.", duplicate: true }, { status: 409 });
    if (ins.error) return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 500 });
    // Tell the owner. Waited on (a serverless function stops once it answers) but never allowed to fail the signing.
    try { await pushPetitionSigned(admin, (ins.data as { signature_id: string }).signature_id, name, shift); } catch (e) { console.warn("[petition] push failed:", (e as Error).message); }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
