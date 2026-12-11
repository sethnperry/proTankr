// app/api/pilot/code/route.ts
//
// "Email me my sign-in code" (public). Only someone who signed the petition can use it: it looks the email up in the
// petition, then creates or reuses the account, enrolls it in the Gemini Pilot company with the consent shown on the
// page, and emails the code and install link. The answer is the same whatever happened, so it never reveals whether an
// email has an account or signed. A failure is kept from the driver and sent to the owner.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { OnboardError, onboardPilotDriver, sendEmail } from "@/lib/pilot/onboard";
import { PILOT_APP_CONSENT_TEXT, PILOT_APP_CONSENT_VERSION } from "@/lib/pilot/consent";

export const runtime = "nodejs";
const NOTIFY_TO = "sethnperry@gmail.com";

const hits = new Map<string, number[]>();
const limited = (ip: string) => {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  list.push(now); hits.set(ip, list);
  return list.length > 20;
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

async function tellOwner(subject: string, lines: string[]) {
  try {
    await sendEmail({ to: NOTIFY_TO, subject, text: lines.join("\n"), html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">${lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>` });
  } catch { /* nothing more to do */ }
}

const CALM = { ok: true, message: "Check your email for your sign-in code. If it doesn't come in a few minutes, look in spam, or ask again." };

export async function POST(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return NextResponse.json({ error: "Too many tries. Wait a while and try again." }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
  if (b.consent !== true) return NextResponse.json({ error: "Please accept the consent to continue." }, { status: 400 });
  if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });

  let name = "";
  try {
    const admin = getServiceSupabase();
    const { data: sig } = await admin.from("petition_signatures").select("name, shift").ilike("email", email).is("withdrawn_at", null).limit(1).maybeSingle();
    if (!sig) return NextResponse.json(CALM); // not a signer: do nothing, say nothing
    name = (sig as { name: string }).name;
    const r = await onboardPilotDriver(admin, { email, name, consentText: PILOT_APP_CONSENT_TEXT, consentVersion: PILOT_APP_CONSENT_VERSION });
    if (!r.throttled) await tellOwner("Signed up and invited automatically", [`Name: ${name}`, `Email: ${email}`, `Shift: ${(sig as { shift?: string | null }).shift ?? ""}`, r.isNew ? "New account created." : "Existing account; sign-in code sent.", "Enrolled in the Gemini Pilot roster with consent recorded."]);
  } catch (e) {
    const why = e instanceof OnboardError ? `${e.code}: ${e.message}` : (e as Error).message;
    console.error("[pilot/code]", why);
    await tellOwner("Pilot sign-up needs attention", [`Name: ${name}`, `Email: ${email}`, `Could not finish automatically: ${why}`, "Nothing was shown to the driver beyond 'We'll email you shortly.'"]);
    return NextResponse.json({ ok: true, message: "Got it. We'll email you shortly." });
  }
  return NextResponse.json(CALM);
}
