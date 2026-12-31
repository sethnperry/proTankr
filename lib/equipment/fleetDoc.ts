// lib/equipment/fleetDoc.ts
//
// A document that covers the whole fleet (the UCR is paid once for every truck) can be attached to every active truck
// in one go. The pages are copied inside storage, not uploaded again from the phone. Pure planning; the copying is in
// app/planner/components/equipment/attachToFleet.ts.

/** Documents that belong to the fleet, not one truck. */
export function isFleetWideDoc(name: string | null | undefined): boolean {
  return /unified carrier registration|\bucr\b/i.test(String(name ?? ""));
}

export type FleetTruck = { id: string; name: string };
export type ExistingPermit = { permitId: string; truckId: string };

/**
 * What to do for each other truck: change the date on a record it already has, or add the record. Without a date an
 * existing record is left as it is. The truck the document was first saved on is skipped.
 */
export function planFleetPermits(trucks: FleetTruck[], skipTruckId: string, existing: ExistingPermit[], date: string | null) {
  const have = new Map(existing.map((e) => [e.truckId, e.permitId]));
  const others = trucks.filter((t) => t.id !== skipTruckId);
  return {
    others,
    toUpdate: date ? others.filter((t) => have.has(t.id)).map((t) => ({ permitId: have.get(t.id)!, truckId: t.id })) : [],
    toInsert: others.filter((t) => !have.has(t.id)).map((t) => t.id),
  };
}

/** The next page number for each truck: after the pages it already has for this document. */
export function nextPageOrders(truckIds: string[], pages: { truckId: string; order: number }[]): Map<string, number> {
  const out = new Map(truckIds.map((id) => [id, 0] as [string, number]));
  for (const p of pages) if (out.has(p.truckId)) out.set(p.truckId, Math.max(out.get(p.truckId) ?? 0, Number(p.order) + 1));
  return out;
}
