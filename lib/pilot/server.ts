// lib/pilot/server.ts
// Server-side loading for the pilot admin and report (service role: drivers' own loads are private to them).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ShiftEv, TripFact, UtilFact } from "./stats";

export type PilotMember = { user_id: string; company_id: string; joined_at: string; truck_number: string | null; consent_accepted: boolean; consent_version: string | null; consent_at: string | null };

// There is one Gemini: pilot drivers are members of the real company (once approved), not of a company of their own.
export async function loadPilotCompanyId(admin: SupabaseClient): Promise<string | null> {
  const { data } = await admin.from("companies").select("company_id").eq("company_name", "Gemini Motor Transport").eq("is_solo", false).limit(1).maybeSingle();
  return (data as { company_id: string } | null)?.company_id ?? null;
}

export async function loadPilotFacts(admin: SupabaseClient, userIds: string[], since: string, until: string) {
  if (!userIds.length) return { shifts: [] as ShiftEv[], trips: [] as TripFact[], utils: [] as UtilFact[], lastActivity: {} as Record<string, string> };
  const [sh, tr, ut] = await Promise.all([
    admin.from("shift_events").select("user_id, event_type, occurred_at").in("user_id", userIds).in("event_type", ["shift_start", "shift_end"]).gte("occurred_at", since).lt("occurred_at", until).order("occurred_at").limit(20000),
    admin.from("trips").select("trip_id, driver_id, started_at, created_at, status").in("driver_id", userIds).neq("status", "cancelled").gte("created_at", since).lt("created_at", until).limit(10000),
    admin.from("load_utilization").select("driver_id, loaded_at, available_gallons, actual_gallons, eligibility").in("driver_id", userIds).eq("eligibility", "eligible").gte("loaded_at", since).lt("loaded_at", until).limit(10000),
  ]);
  const trips = (tr.data ?? []) as { trip_id: string; driver_id: string; started_at: string | null; created_at: string }[];
  const ids = trips.map((t) => t.trip_id);
  const comps: { trip_id: string; bol_number: string | null; gross_gallons: number | null; disposition: string }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from("trip_compartment_loads").select("trip_id, bol_number, gross_gallons, disposition").in("trip_id", ids.slice(i, i + 200)).neq("disposition", "cancelled");
    comps.push(...((data ?? []) as typeof comps));
  }
  const by = new Map<string, { gallons: number; comps: number; bols: number }>();
  for (const c of comps) {
    const e = by.get(c.trip_id) ?? { gallons: 0, comps: 0, bols: 0 };
    e.gallons += Number(c.gross_gallons ?? 0); e.comps++; if ((c.bol_number ?? "").trim()) e.bols++;
    by.set(c.trip_id, e);
  }
  const tripFacts: TripFact[] = trips.map((t) => { const e = by.get(t.trip_id) ?? { gallons: 0, comps: 0, bols: 0 }; return { user_id: t.driver_id, trip_id: t.trip_id, at: t.started_at ?? t.created_at, ...e }; });
  const utils: UtilFact[] = ((ut.data ?? []) as { driver_id: string; loaded_at: string; available_gallons: number; actual_gallons: number }[]).map((u) => ({ user_id: u.driver_id, at: u.loaded_at, actual: Number(u.actual_gallons), available: Number(u.available_gallons) }));
  const shifts = (sh.data ?? []) as ShiftEv[];
  const lastActivity: Record<string, string> = {};
  for (const e of shifts) if (!lastActivity[e.user_id] || e.occurred_at > lastActivity[e.user_id]) lastActivity[e.user_id] = e.occurred_at;
  for (const t of tripFacts) if (!lastActivity[t.user_id] || t.at > lastActivity[t.user_id]) lastActivity[t.user_id] = t.at;
  return { shifts, trips: tripFacts, utils, lastActivity };
}
