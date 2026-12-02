// app/api/pilot/join/route.ts
//
// Pilot signup. Validates the invite code, creates the account (or attaches the signed-in one), puts the driver in the
// Gemini Pilot company as a driver, stores their consent, and hands back a one-time sign-in token so the page can sign
// them in on the spot. No password: later sign-ins use the emailed code like everyone else.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { codeUsable, normalizeCode } from "@/lib/pilot/code";
import { PILOT_CONSENT_TEXT, PILOT_CONSENT_VERSION } from "@/lib/pilot/consent";

export const runtime = "nodejs";

const SEAT_LIMIT = 51; // 1 admin + 50 comped seats
const hits = new Map<string, number[]>();
const limited = (ip: string) => {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  list.push(now); hits.set(ip, list);
  return list.length > 12;
};

export async function POST(req: NextRequest) {
  try {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    if (limited(ip)) return NextResponse.json({ error: "Too many tries. Wait a while and try again." }, { status: 429 });
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const s = (k: string) => String(b[k] ?? "").trim();
    const code = normalizeCode(s("code"));
    const name = s("name"), email = s("email").toLowerCase(), phone = s("phone"), truck = s("truck"), region = s("region"), localArea = s("localArea");
    if (!code) return NextResponse.json({ error: "This link needs an invite code." }, { status: 400 });
    if (b.consent !== true) return NextResponse.json({ error: "Please accept the consent to join." }, { status: 400 });
    if (name.length < 2) return NextResponse.json({ error: "Enter your full name." }, { status: 400 });
    if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    if (phone.replace(/\D/g, "").length < 10) return NextResponse.json({ error: "Enter your mobile number." }, { status: 400 });

    const admin = getServiceSupabase();
    const { data: pc } = await admin.from("pilot_codes").select("code_id, company_id, active, revoked_at").eq("code", code).maybeSingle();
    const row = pc as { code_id: string; company_id: string; active: boolean; revoked_at: string | null } | null;
    if (!row || !codeUsable(row)) return NextResponse.json({ error: "This invite code isn't valid any more. Ask the organizer for a new link." }, { status: 403 });
    const companyId = row.company_id;

    const { count: seats } = await admin.from("user_companies").select("user_id", { count: "exact", head: true }).eq("company_id", companyId);
    // Someone signed in with an account of their own: attach that account.
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    let userId: string | null = null;
    let signedIn = false;
    if (token) {
      const { data: u } = await admin.auth.getUser(token);
      if (u?.user && (u.user.email ?? "").toLowerCase() === email) { userId = u.user.id; signedIn = true; }
    }
    const { data: already } = userId ? await admin.from("user_companies").select("user_id").eq("company_id", companyId).eq("user_id", userId).maybeSingle() : { data: null };
    if (!already && (seats ?? 0) >= SEAT_LIMIT) return NextResponse.json({ error: "The pilot is full." }, { status: 409 });

    if (!userId) {
      const created = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: name } });
      if (created.error || !created.data.user) {
        const msg = created.error?.message ?? "";
        if (/already|registered|exists/i.test(msg)) return NextResponse.json({ error: "You already have a ProTankr account with this email. Sign in first, then open this link again." }, { status: 409 });
        return NextResponse.json({ error: "Couldn't create your account." }, { status: 500 });
      }
      userId = created.data.user.id;
    }

    const now = new Date().toISOString();
    const prof = await admin.from("profiles").upsert({ user_id: userId, display_name: name, region: region || null, local_area: localArea || null, phone, updated_at: now }, { onConflict: "user_id" });
    if (prof.error) return NextResponse.json({ error: "Couldn't save your profile." }, { status: 500 });
    const uc = await admin.from("user_companies").upsert({ user_id: userId, company_id: companyId, role: "driver" }, { onConflict: "user_id,company_id", ignoreDuplicates: true });
    if (uc.error) return NextResponse.json({ error: "Couldn't add you to the pilot." }, { status: 500 });
    await admin.from("user_settings").upsert({ user_id: userId, active_company_id: companyId, updated_at: now }, { onConflict: "user_id" });
    const pm = await admin.from("pilot_members").upsert({
      user_id: userId, company_id: companyId, code_id: row.code_id, truck_number: truck || null,
      consent_accepted: true, consent_version: PILOT_CONSENT_VERSION, consent_text: PILOT_CONSENT_TEXT, consent_at: now,
    }, { onConflict: "user_id" });
    if (pm.error) return NextResponse.json({ error: "Couldn't record your consent." }, { status: 500 });

    if (signedIn) return NextResponse.json({ ok: true, signedIn: true });
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const hashed = (link.data as { properties?: { hashed_token?: string } } | null)?.properties?.hashed_token;
    if (link.error || !hashed) return NextResponse.json({ ok: true, signedIn: false, note: "Account created. Sign in with the code we email you." });
    return NextResponse.json({ ok: true, signedIn: false, tokenHash: hashed });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
