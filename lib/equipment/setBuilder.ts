// lib/equipment/setBuilder.ts
//
// Building a set (a double or triple, a straight truck with a pup) out of parked preloads. Pure math: a unit's tare from a
// scale reading, the set's gross against its limit, and which trailer leads. The heavier loaded trailer goes in the lead;
// switching is allowed but warned about, because a heavy tail makes the combination unstable.

export const DEFAULT_SET_LIMIT_LBS = 80000;

/** A trailer's (or dolly's) tare from the scale reading of the power unit plus that unit, minus the power unit alone. */
export function derivedTare(grossWithUnit: number, powerTare: number): number | null {
  const t = grossWithUnit - powerTare;
  return Number.isFinite(t) && t > 0 ? Math.round(t) : null;
}

export type SetTrailer = { trailerId: string; name: string; tareLbs: number; productLbs: number };

/** Order trailers heaviest-loaded first. Ties keep the order given. */
export function orderLeadFirst<T extends SetTrailer>(trailers: T[]): T[] {
  return trailers.map((t, i) => ({ t, i })).sort((a, b) => (b.t.tareLbs + b.t.productLbs) - (a.t.tareLbs + a.t.productLbs) || a.i - b.i).map((x) => x.t);
}

/** Warn when the lead trailer is lighter than a trailer behind it. */
export function swapWarning(inOrder: SetTrailer[]): string | null {
  const w = (t: SetTrailer) => t.tareLbs + t.productLbs;
  for (let i = 0; i + 1 < inOrder.length; i++) {
    if (w(inOrder[i]) < w(inOrder[i + 1])) return `${inOrder[i + 1].name} is heavier than ${inOrder[i].name} but is behind it. A heavy tail can make the set unstable. Put the heavier trailer in the lead.`;
  }
  return null;
}

export type SetCheck = { gross: number; limit: number; over: number; level: "ok" | "near" | "over"; message: string };

/** Total set weight: the power unit, each dolly, and every trailer with its product. */
export function checkSet(args: { powerTare: number; dollyTares: number[]; trailers: SetTrailer[]; limit?: number }): SetCheck {
  const limit = args.limit ?? DEFAULT_SET_LIMIT_LBS;
  const gross = args.powerTare + args.dollyTares.reduce((a, b) => a + b, 0) + args.trailers.reduce((a, t) => a + t.tareLbs + t.productLbs, 0);
  const over = gross - limit;
  const fmt = (n: number) => Math.round(Math.abs(n)).toLocaleString("en-US");
  if (over > 0) return { gross, limit, over, level: "over", message: `${fmt(gross)} lbs: ${fmt(over)} lbs over the ${fmt(limit)} lb limit. Do not move this set.` };
  if (over > -500) return { gross, limit, over, level: "near", message: `${fmt(gross)} lbs: only ${fmt(over)} lbs under the ${fmt(limit)} lb limit.` };
  return { gross, limit, over, level: "ok", message: `${fmt(gross)} lbs: ${fmt(over)} lbs under the ${fmt(limit)} lb limit.` };
}

/** Display label for a compartment in a set: "Lead 2", "Tail 1"; a single unit stays "C2". */
export function unitLabel(unitPosition: number, unitCount: number, comp: number): string {
  if (unitCount <= 1) return `C${comp}`;
  const name = unitPosition === 0 ? "Lead" : unitPosition === unitCount - 1 ? "Tail" : `Unit ${unitPosition + 1}`;
  return `${name} ${comp}`;
}

/** The member rows for a set: position 0 the power unit, then lead trailer, dolly, tail trailer, dolly, ... */
export function memberRows(truckId: string, trailerIds: string[], dollyIds: string[]): { position: number; unit_type: "truck" | "trailer"; unit_id: string }[] {
  const out: { position: number; unit_type: "truck" | "trailer"; unit_id: string }[] = [{ position: 0, unit_type: "truck", unit_id: truckId }];
  trailerIds.forEach((t, i) => {
    out.push({ position: out.length, unit_type: "trailer", unit_id: t });
    if (i < trailerIds.length - 1 && dollyIds[i]) out.push({ position: out.length, unit_type: "trailer", unit_id: dollyIds[i] });
  });
  return out;
}
