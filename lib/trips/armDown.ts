// lib/trips/armDown.ts
//
// Arm Down: one lane at a rack is out for a product. The driver types the lane number (and, on a split load, which
// product or products). It is specific to the rack and the product, so another driver only hears it when they load
// that product at that rack. Pure.

export const ARM_DOWN = "arm_down";

/** The lane number as typed, digits only ("04" -> "4"), or null when there isn't one. */
export function normLane(text: string | null | undefined): string | null {
  const d = String(text ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return d && d.length <= 3 ? d : null;
}

export function laneProblem(text: string): string | null {
  return normLane(text) ? null : "Enter the lane number (digits only).";
}

// The finish-loading delay picker carries the lane and products in the note field, so no extra state has to be passed
// through the finish sequence: "arm:4:<productId>,<productId>". An old saved note ("Lane 4") still reads.
export function armNote(lane: string, productIds: string[]): string {
  return `arm:${normLane(lane) ?? ""}:${[...new Set(productIds)].join(",")}`;
}

export function parseArmNote(note: string | null | undefined): { lane: string; productIds: string[] } | null {
  const t = String(note ?? "").trim();
  const m = /^arm:(\d{1,3}):([^:]*)$/.exec(t);
  if (m) return { lane: m[1], productIds: m[2] ? m[2].split(",").filter(Boolean) : [] };
  const old = /^lane\s+(\d{1,3})$/i.exec(t);
  return old ? { lane: normLane(old[1])!, productIds: [] } : null;
}

/** What the pickup's delay note says for an arm-down delay. */
export const laneNoteText = (lane: string): string => `Lane ${lane}`;

/** "Arm down · Lane 4 · ULSD" (with the rack's name when the terminal has more than one). */
export function armDownText(o: { lane: string | null | undefined; productName: string | null; rackName?: string | null }): string {
  return ["Arm down", o.lane ? `Lane ${o.lane}` : null, o.productName, o.rackName].filter(Boolean).join(" · ");
}

/**
 * Whether an arm-down report matters to this driver. A report for another rack of the terminal doesn't (when the
 * driver's rack is known), and one for a product they aren't loading doesn't (when their plan is known). With no plan
 * or no rack yet, show it: better one extra line than a missed warning.
 */
export function armDownMatters(r: { rack_id?: string | null; product_id: string | null }, v: { rackId?: string | null; products?: Set<string> | "all" | null }): boolean {
  if (v.rackId && r.rack_id && r.rack_id !== v.rackId) return false;
  if (v.products instanceof Set && v.products.size > 0 && r.product_id && !v.products.has(r.product_id)) return false;
  return true;
}

/** One report per rack, lane and product: a newer one for the same arm replaces the older. */
export const armDownKey = (r: { rack_id?: string | null; product_id: string | null; lane?: string | null }): string =>
  `${r.rack_id ?? ""}:${r.lane ?? ""}:${r.product_id ?? ""}`;
