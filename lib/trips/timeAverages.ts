// lib/trips/timeAverages.ts
//
// The average time on site (Arrive to Finish) for the company as a whole and for each exception, from the
// stops drivers have already finished. A reference for the admin setting the limit. Pure: it is handed rows.
// Needs MIN_VISITS stops to say anything, and a stop over six hours counts as a forgotten tap (see siteStats).

import { averageMinutes, type Visit } from "../sites/siteStats.ts";
import type { TimeException } from "./timeLimits.ts";

export type AvgPickup = { pickup_id: string; terminal_id: string | null; arrived_at: string | null; left_at: string | null; outcome?: string | null };
export type AvgDelivery = { delivery_id: string; location_id: string | null; delivery_type: string | null; arrived_at: string | null; left_at: string | null };
export type AvgComp = { pickup_id: string | null; delivery_id: string | null; product_id: string | null; tank_number: string | null };
export type AvgTank = { location_id: string; tank_number: string; ground_type: string | null };

export type TimeAverages = {
  /** Whole minutes, or null until enough stops. `exception` null = the company as a whole. */
  loading: (e: TimeException | null) => number | null;
  delivery: (e: TimeException | null) => number | null;
};

const visit = (a: string | null, l: string | null): Visit => ({ arrivedAt: a, leftAt: l });

export function buildTimeAverages(input: { pickups: AvgPickup[]; deliveries: AvgDelivery[]; comps: AvgComp[]; tanks: AvgTank[] }): TimeAverages {
  const compsOfPickup = new Map<string, AvgComp[]>(), compsOfDelivery = new Map<string, AvgComp[]>();
  for (const c of input.comps) {
    if (c.pickup_id) compsOfPickup.set(c.pickup_id, [...(compsOfPickup.get(c.pickup_id) ?? []), c]);
    if (c.delivery_id) compsOfDelivery.set(c.delivery_id, [...(compsOfDelivery.get(c.delivery_id) ?? []), c]);
  }
  const groundOf = new Map(input.tanks.map((t) => [`${t.location_id}|${t.tank_number.trim()}`, t.ground_type ?? "bgt"]));
  // A rack where nothing loaded isn't a loading time.
  const pickups = input.pickups.filter((p) => p.outcome !== "no_load");

  return {
    loading(e) {
      const rows = !e ? pickups
        : e.kind === "product" ? pickups.filter((p) => (compsOfPickup.get(p.pickup_id) ?? []).some((c) => c.product_id === e.product_id))
        : e.kind === "site" ? pickups.filter((p) => p.terminal_id === e.terminal_id)
        : [];
      return averageMinutes(rows.map((p) => visit(p.arrived_at, p.left_at)));
    },
    delivery(e) {
      const rows = !e ? input.deliveries
        : e.kind === "product" ? input.deliveries.filter((d) => (compsOfDelivery.get(d.delivery_id) ?? []).some((c) => c.product_id === e.product_id))
        : e.kind === "pump_drop" ? input.deliveries.filter((d) => d.delivery_type === e.delivery_type)
        : e.kind === "site" ? input.deliveries.filter((d) => d.location_id === e.location_id)
        : e.kind === "ground" ? input.deliveries.filter((d) => (compsOfDelivery.get(d.delivery_id) ?? []).some((c) => c.tank_number && d.location_id && (groundOf.get(`${d.location_id}|${c.tank_number.trim()}`) ?? "bgt") === e.ground_type))
        : [];
      return averageMinutes(rows.map((d) => visit(d.arrived_at, d.left_at)));
    },
  };
}
