// lib/trips/plannedVsActual.ts
//
// What was planned for a pickup (the compartments and products chosen ahead) against what was actually loaded there.
// Only pickups that had a plan are compared. A line says what differed: not loaded, a different product, or
// loaded though it wasn't planned. Nothing here changes any data.

import type { TripCompartmentLoadRow, TripPickupRow } from "./types.ts";

export type PlanDiffLine = { comp: number; kind: "same" | "missing" | "changed" | "extra"; planned: string | null; actual: string | null };
export type PlanDiff = { pickupId: string; seq: number; lines: PlanDiffLine[]; differs: boolean };

export function plannedVsActual(
  pickups: Pick<TripPickupRow, "pickup_id" | "seq" | "planned_comps" | "outcome">[],
  compLoads: Pick<TripCompartmentLoadRow, "pickup_id" | "comp_number" | "product_id" | "disposition">[],
  productName: (id: string | null) => string,
): PlanDiff[] {
  const out: PlanDiff[] = [];
  for (const pk of [...pickups].sort((a, b) => a.seq - b.seq)) {
    const plan = pk.planned_comps;
    if (!plan?.length) continue;
    const actual = compLoads.filter((c) => c.pickup_id === pk.pickup_id && c.disposition !== "cancelled");
    const lines: PlanDiffLine[] = [];
    for (const p of [...plan].sort((a, b) => a.comp_number - b.comp_number)) {
      const a = actual.find((c) => c.comp_number === p.comp_number);
      const planned = productName(p.product_id);
      if (!a) lines.push({ comp: p.comp_number, kind: "missing", planned, actual: null });
      else if (a.product_id !== p.product_id) lines.push({ comp: p.comp_number, kind: "changed", planned, actual: productName(a.product_id) });
      else lines.push({ comp: p.comp_number, kind: "same", planned, actual: planned });
    }
    const planned = new Set(plan.map((p) => p.comp_number));
    for (const a of actual.filter((c) => !planned.has(c.comp_number)).sort((x, y) => x.comp_number - y.comp_number)) {
      lines.push({ comp: a.comp_number, kind: "extra", planned: null, actual: productName(a.product_id) });
    }
    out.push({ pickupId: pk.pickup_id, seq: pk.seq, lines, differs: lines.some((l) => l.kind !== "same") });
  }
  return out;
}
