// app/api/pilot/admin/route.ts
//
// Pilot organizer tools (super admin only): roster, invite codes (create / rotate / revoke), weekly compliance and the
// before/after report. Reads with the service role because drivers' loads and shifts are private to each driver.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { loadPilotCompanyId, loadPilotFacts, type PilotMember } from "@/lib/pilot/server";
import { anonymize, buildPilotReport, weeklyCompliance } from "@/lib/pilot/stats";
import { newPilotCode } from "@/lib/pilot/code";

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

    if (action === "codes") {
      const { data } = await admin.from("pilot_codes").select("code_id, code, label, active, created_at, revoked_at").eq("company_id", companyId).order("created_at", { ascending: false });
      return NextResponse.json({ codes: data ?? [] });
    }
    if (action === "rotate" || action === "create") {
      if (action === "rotate") await admin.from("pilot_codes").update({ active: false, revoked_at: new Date().toISOString() }).eq("company_id", companyId).eq("active", true);
      const { data, error } = await admin.from("pilot_codes").insert({ code: newPilotCode(), label: String(b.label ?? "").slice(0, 60) || null, company_id: companyId, created_by: me }).select("code_id, code").single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, code: data });
    }
    if (action === "revoke") {
      await admin.from("pilot_codes").update({ active: false, revoked_at: new Date().toISOString() }).eq("code_id", String(b.codeId ?? "")).eq("company_id", companyId);
      return NextResponse.json({ ok: true });
    }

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
