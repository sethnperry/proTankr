// lib/trips/deliveryLines.ts
//
// The per-receptacle record of a delivery: for each compartment that went into a tank (or several), one line with its order,
// product, gallons and where it went. Built from what the delivery screen already collects (the tank picked per compartment,
// any split across tanks, any partial drop), so the screen does not change for this. Pure: runs under node's test runner.

import type { TripCompartmentLoadRow, TripDeliveryLineRow, ReceptacleKind } from "./types.ts";

export type LineSource = {
  compartment: Pick<TripCompartmentLoadRow, "compartment_load_id" | "comp_number" | "order_id" | "product_id" | "gross_gallons" | "net_gallons" | "tank_number">;
  /** Gallons going into each tank when a compartment is split; absent when it all goes into its one tank. */
  splits?: { tank: string; gallons: number }[];
  /** A partial drop: only this many gallons came off this compartment here. */
  partialGallons?: number | null;
  /** What kind of receptacle a tank number is, from the site's list (default tank). */
  kindOf?: (tankNumber: string) => { kind: ReceptacleKind | null; label: string | null; tankId: string | null; unlisted: boolean } | null;
};

export type BuiltLine = Omit<TripDeliveryLineRow, "line_id" | "delivery_id" | "trip_id" | "client_updated_at">;

export function buildDeliveryLines(sources: LineSource[]): BuiltLine[] {
  const out: BuiltLine[] = [];
  for (const s of sources) {
    const c = s.compartment;
    const gross = Number(c.gross_gallons ?? c.net_gallons ?? 0);
    const targets = s.splits && s.splits.length > 1
      ? s.splits.map((t) => ({ tank: t.tank, gallons: Number(t.gallons) }))
      : [{ tank: c.tank_number ?? "", gallons: s.partialGallons != null ? Number(s.partialGallons) : gross }];
    for (const t of targets) {
      if (!t.tank.trim() && !(t.gallons > 0)) continue;
      const k = s.kindOf?.(t.tank) ?? null;
      out.push({
        order_id: c.order_id ?? null, compartment_load_id: c.compartment_load_id, product_id: c.product_id ?? null,
        gallons: Number.isFinite(t.gallons) ? Math.round(t.gallons * 100) / 100 : null,
        tank_id: k?.tankId ?? null, tank_number: t.tank.trim() || null, kind: k?.kind ?? "tank", label: k?.label ?? null,
        unlisted: k?.unlisted ?? false, status: "fueled", note: null,
      });
    }
  }
  return out;
}

/** Replaces a delivery's lines with these, reusing the id of a line that has the same compartment and tank (so a re-save never doubles it). */
export function matchLineIds(existing: Pick<TripDeliveryLineRow, "line_id" | "compartment_load_id" | "tank_number">[], built: BuiltLine[], newId: () => string): { id: string; line: BuiltLine }[] {
  const key = (c: string | null, t: string | null) => `${c ?? ""}|${t ?? ""}`;
  const old = new Map(existing.map((e) => [key(e.compartment_load_id, e.tank_number), e.line_id]));
  return built.map((line) => ({ id: old.get(key(line.compartment_load_id, line.tank_number)) ?? newId(), line }));
}
