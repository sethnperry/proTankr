// lib/pilot/removedEquipment.ts
//
// The note sent to the owner when a pilot driver is approved and their own solo company is removed: every truck and trailer in it, with
// the details a unit file needs (unit number, VIN, plate, compartment sizes), so a unit that isn't in the fleet yet can be added without
// going back to the driver. Pure.

export type RemovedUnit = { name: string; vin: string | null; plate: string | null; year: number | null; make: string | null; model: string | null };
export type RemovedTrailer = RemovedUnit & { compartments: { comp: number; max: number | null; cap: number | null }[] };
export type RemovedSolo = { companyName: string; trucks: RemovedUnit[]; trailers: RemovedTrailer[] };

const num = (n: number | null) => (n == null ? "?" : n.toLocaleString("en-US"));
const unitLine = (u: RemovedUnit) => [u.name, [u.year, u.make, u.model].filter(Boolean).join(" "), u.vin ? `VIN ${u.vin}` : null, u.plate ? `Plate ${u.plate}` : null].filter(Boolean).join(" · ");

export function removedEquipmentEmail(driver: string, snaps: RemovedSolo[]): { subject: string; lines: string[] } | null {
  const trucks = snaps.flatMap((s) => s.trucks);
  const trailers = snaps.flatMap((s) => s.trailers);
  if (!trucks.length && !trailers.length) return null;
  const count = [trucks.length ? `${trucks.length} truck${trucks.length === 1 ? "" : "s"}` : null, trailers.length ? `${trailers.length} trailer${trailers.length === 1 ? "" : "s"}` : null].filter(Boolean).join(", ");
  const lines = [`${driver} is approved. Their own company${snaps.length === 1 && snaps[0].companyName ? ` (${snaps[0].companyName})` : ""} was removed, with ${count}.`, "Add any of these to the fleet that isn't there yet:", ""];
  if (trucks.length) { lines.push("TRUCKS"); for (const t of trucks) lines.push(unitLine(t)); lines.push(""); }
  if (trailers.length) {
    lines.push("TRAILERS");
    for (const t of trailers) {
      lines.push(unitLine(t));
      lines.push(t.compartments.length
        ? "  Compartments: " + t.compartments.map((c) => `C${c.comp} ${num(c.max)}${c.cap != null && c.cap !== c.max ? ` (cap ${num(c.cap)})` : ""}`).join(" · ")
        : "  Compartments: none entered");
    }
  }
  return { subject: `Approved ${driver}: their own equipment was removed (${count})`, lines };
}
