// lib/pilot/removeSolo.ts
//
// Cleanup after a pilot driver is approved into the fleet. Kept apart from onboard.ts so it has no imports to resolve and can be tested.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { RemovedSolo } from "./removedEquipment";

/**
 * The solo company created when a driver first signed in (before the approval put them in the fleet) is not needed once they
 * are in. Removes any solo company this person owns and is the only member of. Never touches a company with another member, a
 * fleet company, or the company they were just approved into. Best effort: a company that can't be removed (history that
 * blocks it) is left alone and reported.
 */
export async function removeOwnSoloCompanies(admin: SupabaseClient, userId: string, keepCompanyId: string): Promise<{ removed: string[]; kept: string[]; snapshots: RemovedSolo[] }> {
  const removed: string[] = [];
  const kept: string[] = [];
  const snapshots: RemovedSolo[] = [];
  const { data: owned } = await admin.from("companies").select("company_id, company_name").eq("owner_user_id", userId).eq("is_solo", true).neq("company_id", keepCompanyId);
  for (const c of (owned ?? []) as { company_id: string; company_name?: string | null }[]) {
    const { data: members } = await admin.from("user_companies").select("user_id").eq("company_id", c.company_id);
    const others = ((members ?? []) as { user_id: string }[]).filter((m) => m.user_id !== userId);
    if (others.length) { kept.push(c.company_id); continue; }
    // Their active company must already be the fleet, never the one being removed.
    const { data: st } = await admin.from("user_settings").select("active_company_id").eq("user_id", userId).maybeSingle();
    if ((st as { active_company_id: string | null } | null)?.active_company_id === c.company_id) {
      await admin.from("user_settings").update({ active_company_id: keepCompanyId, updated_at: new Date().toISOString() }).eq("user_id", userId);
    }
    // Any trip means real history on this equipment: leave the company (and its equipment) alone.
    const { data: trucks } = await admin.from("trucks").select("truck_id").eq("company_id", c.company_id);
    const { data: trailers } = await admin.from("trailers").select("trailer_id").eq("company_id", c.company_id);
    const truckIds = ((trucks ?? []) as { truck_id: string }[]).map((t) => t.truck_id);
    const trailerIds = ((trailers ?? []) as { trailer_id: string }[]).map((t) => t.trailer_id);
    const { data: trips } = await admin.from("trips").select("trip_id").eq("company_id", c.company_id).limit(1);
    if ((trips ?? []).length) { kept.push(c.company_id); continue; }
    // What is about to go, written down first, so the owner can add any unit that isn't in the fleet yet.
    const snap: RemovedSolo = { companyName: c.company_name ?? "", trucks: [], trailers: [] };
    const [tr, rr, cc] = await Promise.all([
      admin.from("trucks").select("truck_name, vin_number, plate_number, year, make, model").eq("company_id", c.company_id),
      admin.from("trailers").select("trailer_id, trailer_name, vin_number, plate_number, year, make, model").eq("company_id", c.company_id),
      trailerIds.length ? admin.from("trailer_compartments").select("trailer_id, comp_number, max_gallons, cap_gallons").in("trailer_id", trailerIds) : Promise.resolve({ data: [] as unknown[] }),
    ]);
    const comps = (cc.data ?? []) as { trailer_id: string; comp_number: number; max_gallons: number | null; cap_gallons: number | null }[];
    snap.trucks = ((tr.data ?? []) as any[]).map((t) => ({ name: String(t.truck_name ?? ""), vin: t.vin_number ?? null, plate: t.plate_number ?? null, year: t.year ?? null, make: t.make ?? null, model: t.model ?? null }));
    snap.trailers = ((rr.data ?? []) as any[]).map((t) => ({
      name: String(t.trailer_name ?? ""), vin: t.vin_number ?? null, plate: t.plate_number ?? null, year: t.year ?? null, make: t.make ?? null, model: t.model ?? null,
      compartments: comps.filter((x) => x.trailer_id === t.trailer_id).sort((a, b) => a.comp_number - b.comp_number).map((x) => ({ comp: Number(x.comp_number), max: x.max_gallons == null ? null : Number(x.max_gallons), cap: x.cap_gallons == null ? null : Number(x.cap_gallons) })),
    }));
    // Their equipment has no foreign key to the company, so it goes first, or it would be left behind with nobody to own it.
    let failed = false;
    const run = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) failed = true; };
    if (truckIds.length) await run(admin.from("position_captures").delete().in("truck_id", truckIds));
    if (trailerIds.length) {
      await run(admin.from("position_captures").delete().in("trailer_id", trailerIds));
      await run(admin.from("trailer_compartments").delete().in("trailer_id", trailerIds));
    }
    for (const t of ["equipment_combos", "trucks", "trailers", "shift_events", "equipment_parks", "position_captures", "equipment_positions"]) {
      if (!failed) await run(admin.from(t).delete().eq("company_id", c.company_id));
    }
    if (failed) { kept.push(c.company_id); continue; }
    const { error } = await admin.from("companies").delete().eq("company_id", c.company_id);
    if (error) kept.push(c.company_id); else { removed.push(c.company_id); snapshots.push(snap); }
  }
  return { removed, kept, snapshots };
}
