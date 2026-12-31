// lib/equipment/fetchTrailerResidue.ts
//
// For a set of trailers: each compartment's size, and what each trailer last held in each compartment
// (its residue). Residue is dropped once the trailer was washed after that load. Used by the equipment
// board and the dispatch live board, so both draw the same bird's-eye tab.

import { supabase } from "@/lib/supabase/client";
import { residueStandsFor, type InteriorWash } from "./trailerStrip";

export type TrailerCompSizes = Record<string, { comp: number; size: number | null }[]>;
export type TrailerResidue = Record<string, Record<number, string>>;

export async function fetchTrailerResidue(ids: string[]): Promise<{ sizes: TrailerCompSizes; residue: TrailerResidue }> {
  const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
  const sizes: TrailerCompSizes = {};
  const comboTrailer = new Map<string, string>();
  for (const part of chunk(ids, 80)) {
    const [tc, cb] = await Promise.all([
      supabase.from("trailer_compartments").select("trailer_id, comp_number, max_gallons").in("trailer_id", part),
      supabase.from("equipment_combos").select("combo_id, trailer_id").in("trailer_id", part),
    ]);
    for (const r of (tc.data ?? []) as { trailer_id: string; comp_number: number; max_gallons: number | null }[])
      (sizes[r.trailer_id] ??= []).push({ comp: Number(r.comp_number), size: r.max_gallons != null ? Number(r.max_gallons) : null });
    for (const r of (cb.data ?? []) as { combo_id: string; trailer_id: string }[]) comboTrailer.set(r.combo_id, r.trailer_id);
  }

  // The newest few finished loads per trailer. A compartment's residue is what it last held, which can be an
  // older load when the newest one left that compartment empty.
  // One query per trailer: a single shared query is capped at 1000 rows, which silently cut off the loads of any
  // trailer that had sat idle for a while, so its residue vanished.
  const loadsBy = new Map<string, { loadId: string; at: string }[]>();
  const combosOf = new Map<string, string[]>();
  for (const [cid, tid] of comboTrailer) (combosOf.get(tid) ?? combosOf.set(tid, []).get(tid)!).push(cid);
  const tids = [...combosOf.keys()];
  for (const part of chunk(tids, 10)) {
    await Promise.all(part.map(async (tid) => {
      const { data } = await supabase.from("load_log").select("load_id, completed_at").in("combo_id", combosOf.get(tid)!).eq("status", "loaded")
        .not("completed_at", "is", null).order("completed_at", { ascending: false }).limit(40);
      loadsBy.set(tid, ((data ?? []) as { load_id: string; completed_at: string }[]).map((r) => ({ loadId: r.load_id, at: r.completed_at })));
    }));
  }
  // Only an interior wash cleans a tank: an exterior wash of the trailer says nothing about what is inside.
  const washes = new Map<string, InteriorWash[]>();
  for (const part of chunk(ids, 80)) {
    const { data } = await supabase.from("wash_records").select("trailer_id, washed_at, interior_comp_numbers").eq("wash_type", "interior").in("trailer_id", part).order("washed_at", { ascending: false }).limit(1000);
    for (const r of (data ?? []) as { trailer_id: string | null; washed_at: string; interior_comp_numbers: number[] | null }[])
      if (r.trailer_id) (washes.get(r.trailer_id) ?? washes.set(r.trailer_id, []).get(r.trailer_id)!).push({ at: r.washed_at, comps: r.interior_comp_numbers ? r.interior_comp_numbers.map(Number) : null });
  }
  const recent = new Map<string, { loadId: string; at: string }[]>(); // trailer -> its newest loads, newest first
  for (const [tid, arr] of loadsBy) if (arr.length) recent.set(tid, arr.sort((x, y) => y.at.localeCompare(x.at)).slice(0, 40));
  const byLoad = new Map<string, Record<number, string>>();
  const loadIds = [...new Set([...recent.values()].flat().map((l) => l.loadId))];
  for (const part of chunk(loadIds, 80)) {
    const { data } = await supabase.from("load_lines").select("load_id, comp_number, product_id").in("load_id", part);
    for (const r of (data ?? []) as { load_id: string; comp_number: number; product_id: string | null }[])
      if (r.product_id) (byLoad.get(r.load_id) ?? byLoad.set(r.load_id, {}).get(r.load_id)!)[Number(r.comp_number)] = String(r.product_id);
  }
  const residue: TrailerResidue = {};
  for (const [tid, loads] of recent) {
    const per: Record<number, string> = {};
    // Per compartment: what the newest load put there, unless an interior wash since then covered that compartment.
    for (const l of loads) for (const [c, pid] of Object.entries(byLoad.get(l.loadId) ?? {})) {
      if (per[Number(c)] != null) continue;
      if (residueStandsFor(Number(c), l.at, washes.get(tid) ?? [])) per[Number(c)] = pid;
    }
    if (Object.keys(per).length) residue[tid] = per;
  }
  // What a driver told us a trailer last held (a handoff answer) wins over older logged loads, per compartment.
  for (const part of chunk(ids, 80)) {
    const { data } = await supabase.from("trailer_residue_notes").select("trailer_id, comp_number, product_id, set_at").in("trailer_id", part);
    for (const r of (data ?? []) as { trailer_id: string; comp_number: number; product_id: string | null; set_at: string }[]) {
      const newestLoad = loadsBy.get(r.trailer_id)?.[0]?.at ?? null;
      if (newestLoad && Date.parse(r.set_at) < Date.parse(newestLoad)) continue; // a load since: the load is newer news
      const per = (residue[r.trailer_id] ??= {});
      if (r.product_id) per[Number(r.comp_number)] = String(r.product_id); else delete per[Number(r.comp_number)];
    }
  }
  return { sizes, residue };
}
