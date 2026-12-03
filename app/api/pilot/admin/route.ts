// app/api/pilot/admin/route.ts
//
// Pilot organizer tools (super admin only): roster, invite codes (create / rotate / revoke), weekly compliance and the
// before/after report. Reads with the service role because drivers' loads and shifts are private to each driver.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { loadPilotCompanyId, loadPilotFacts, type PilotMember } from "@/lib/pilot/server";
import { anonymize, buildPilotReport, weeklyCompliance } from "@/lib/pilot/stats";

export const runtime = "nodejs";
export const maxDuration = 60;

async function owner(req: NextRequest, admin: ReturnType<typeof getServiceSupabase>) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  if (!data.user) return null;
  const { data: sa } = await admin.from("super_admins").select("user_id").eq("user_id", data.user.id).maybeSingle();
  return sa ? data.user.id : null;
}

const day = (s: unknown, fallback: string) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback);
const iso = (d: string) => `${d}T00:00:00.000Z`;

export async function POST(req: NextRequest) {
  try {
    const admin = getServiceSupabase();
    const me = await owner(req, admin);
    if (!me) return NextResponse.json({ error: "Owner only." }, { status: 403 });
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(b.action ?? "");
    const companyId = await loadPilotCompanyId(admin);
    if (!companyId) return NextResponse.json({ error: "No pilot company." }, { status: 404 });

    if (action === "intake") {
      const { data } = await admin.from("pilot_intake").select("*").order("created_at", { ascending: false }).limit(200);
      return NextResponse.json({ intake: data ?? [] });
    }
    if (action === "dismiss") {
      await admin.from("pilot_intake").update({ status: "dismissed", handled_at: new Date().toISOString() }).eq("intake_id", String(b.intakeId ?? ""));
      return NextResponse.json({ ok: true });
    }
    // After the organizer has invited the driver to the pilot company (the usual invite, which sends the sign-in code),
    // this records the pilot side: profile details, the cohort record with the consent they gave, and the intake status.
    if (action === "enroll") {
      const { data: row } = await admin.from("pilot_intake").select("*").eq("intake_id", String(b.intakeId ?? "")).maybeSingle();
      const it = row as null | { intake_id: string; name: string; email: string; phone: string; truck_number: string | null; region: string | null; local_area: string | null; consent_version: string | null; consent_text: string | null; consent_at: string | null };
      if (!it) return NextResponse.json({ error: "Not found." }, { status: 404 });
      const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
      const u = list?.users?.find((x) => x.email?.toLowerCase() === it.email.toLowerCase());
      if (!u) return NextResponse.json({ error: "No account for that email yet. Send the invite first." }, { status: 409 });
      const now = new Date().toISOString();
      await admin.from("profiles").upsert({ user_id: u.id, display_name: it.name, region: it.region, local_area: it.local_area, phone: it.phone, updated_at: now }, { onConflict: "user_id" });
      await admin.from("user_companies").upsert({ user_id: u.id, company_id: companyId, role: "driver" }, { onConflict: "user_id,company_id", ignoreDuplicates: true });
      await admin.from("user_settings").upsert({ user_id: u.id, active_company_id: companyId, updated_at: now }, { onConflict: "user_id" });
      await admin.from("pilot_members").upsert({ user_id: u.id, company_id: companyId, truck_number: it.truck_number, consent_accepted: true, consent_version: it.consent_version, consent_text: it.consent_text, consent_at: it.consent_at }, { onConflict: "user_id" });
      await admin.from("pilot_intake").update({ status: "set_up", user_id: u.id, handled_at: now }).eq("intake_id", it.intake_id);
      return NextResponse.json({ ok: true, userId: u.id, companyId });
    }
    if (action === "company") return NextResponse.json({ companyId });

    const { data: pm } = await admin.from("pilot_members").select("user_id, company_id, joined_at, truck_number, consent_accepted, consent_version, consent_at").eq("company_id", companyId).order("joined_at");
    const members = (pm ?? []) as PilotMember[];
    const ids = members.map((m) => m.user_id);
    const { data: profs } = ids.length ? await admin.from("profiles").select("user_id, display_name, region, local_area").in("user_id", ids) : { data: [] };
    const nameOf = new Map(((profs ?? []) as { user_id: string; display_name: string | null }[]).map((p) => [p.user_id, p.display_name || "Driver"]));
    const drivers = members.map((m) => ({ userId: m.user_id, name: nameOf.get(m.user_id) ?? "Driver" }));

    if (action === "roster") {
      const since = new Date(Date.now() - 120 * 86400_000).toISOString();
      const f = await loadPilotFacts(admin, ids, since, new Date(Date.now() + 86400_000).toISOString());
      return NextResponse.json({ roster: members.map((m) => ({ ...m, name: nameOf.get(m.user_id) ?? "Driver", lastActivity: f.lastActivity[m.user_id] ?? null })) });
    }
    if (action === "compliance") {
      const weeks = 4;
      const now = new Date(); const dow = (now.getUTCDay() + 6) % 7;
      const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dow);
      const weekStarts = Array.from({ length: weeks }, (_, i) => new Date(monday - (weeks - 1 - i) * 7 * 86400_000).toISOString());
      const f = await loadPilotFacts(admin, ids, weekStarts[0], new Date(Date.now() + 86400_000).toISOString());
      const rows = weeklyCompliance({ drivers, weekStarts, shifts: f.shifts, trips: f.trips });
      return NextResponse.json({ weekStarts, drivers, rows });
    }
    if (action === "report") {
      const year = new Date().getUTCFullYear() + (new Date().getUTCMonth() >= 2 ? 1 : 0);
      const bs = day(b.baseStart, `${year}-01-01`), be = day(b.baseEnd, `${year}-02-01`), as = day(b.afterStart, `${year}-02-01`), ae = day(b.afterEnd, `${year}-03-01`);
      const since = iso(bs < as ? bs : as), until = iso(be > ae ? be : ae);
      const f = await loadPilotFacts(admin, ids, since, until);
      const r = buildPilotReport({ drivers, base: { start: iso(bs), end: iso(be) }, after: { start: iso(as), end: iso(ae) }, shifts: f.shifts, trips: f.trips, utils: f.utils });
      return NextResponse.json({ report: b.anonymous === true ? anonymize(r) : r, periods: { bs, be, as, ae } });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
