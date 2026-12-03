// app/api/pilot/intake/route.ts
//
// The pilot intake form (public). Saves what the driver filled in, with their consent, and emails the organizer, who
// reviews each one and sets the driver up by hand. Nothing here creates an account.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { PILOT_CONSENT_TEXT, PILOT_CONSENT_VERSION } from "@/lib/pilot/consent";

export const runtime = "nodejs";
const NOTIFY_TO = "sethnperry@gmail.com";

const hits = new Map<string, number[]>();
const limited = (ip: string) => {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  list.push(now); hits.set(ip, list);
  return list.length > 8;
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export async function POST(req: NextRequest) {
  try {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    if (limited(ip)) return NextResponse.json({ error: "Too many tries. Wait a while and try again." }, { status: 429 });
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const s = (k: string, max = 120) => String(b[k] ?? "").trim().slice(0, max);
    const f = { name: s("name"), email: s("email").toLowerCase(), phone: s("phone", 40), employer: s("employer"), truck: s("truck", 40), region: s("region"), localArea: s("localArea"), note: s("note", 600) };
    if (b.consent !== true) return NextResponse.json({ error: "Please accept the consent to continue." }, { status: 400 });
    if (f.name.length < 2) return NextResponse.json({ error: "Enter your full name." }, { status: 400 });
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    if (f.phone.replace(/\D/g, "").length < 10) return NextResponse.json({ error: "Enter your mobile number." }, { status: 400 });
    if (!f.employer) return NextResponse.json({ error: "Enter the company you drive for." }, { status: 400 });

    const admin = getServiceSupabase();
    const { data: dup } = await admin.from("pilot_intake").select("intake_id").eq("email", f.email).eq("status", "new").limit(1).maybeSingle();
    if (!dup) {
      const ins = await admin.from("pilot_intake").insert({
        name: f.name, email: f.email, phone: f.phone, employer: f.employer, truck_number: f.truck || null, region: f.region || null, local_area: f.localArea || null, note: f.note || null,
        consent_accepted: true, consent_version: PILOT_CONSENT_VERSION, consent_text: PILOT_CONSENT_TEXT, consent_at: new Date().toISOString(),
      });
      if (ins.error) return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 500 });
      const apiKey = process.env.RESEND_API_KEY;
      if (apiKey) {
        const lines = [["Name", f.name], ["Email", f.email], ["Mobile", f.phone], ["Company", f.employer], ["Truck", f.truck], ["Region", f.region], ["Local area", f.localArea], ["Note", f.note]].filter(([, v]) => v);
        await fetch("https://api.resend.com/emails", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            from: `ProTankr <${process.env.INVITE_FROM_EMAIL ?? "noreply@protankr.com"}>`, to: [NOTIFY_TO], reply_to: f.email,
            subject: `Pilot sign-up: ${f.name}`,
            text: lines.map(([k, v]) => `${k}: ${v}`).join("\n") + "\n\nSet them up in ProTankr Dash > Driver pilot > Intake.",
            html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">${lines.map(([k, v]) => `<div><b>${k}:</b> ${esc(String(v))}</div>`).join("")}<p>Set them up in ProTankr Dash &gt; Driver pilot &gt; Intake.</p></div>`,
          }),
        }).catch(() => {});
      }
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
