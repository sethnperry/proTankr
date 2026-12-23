// lib/trips/ptdSignatures.ts
// Drawn signatures on a PTD. A signature is kept on the trip when it is signed; for a trip signed before that, the driver's
// current saved signature stands in. Pure, so the same fill runs on the phone and on the server.

import type { buildPtd } from "./ptd.ts";

type P = ReturnType<typeof buildPtd>;

/** The drivers on this PTD whose drawn signature is still missing (signed, but nothing kept on the trip). */
export function driversNeedingSignature(ptd: P): string[] {
  const ids = new Set<string>();
  for (const s of ptd.loadingSigs) if (!s.signature && s.driverId) ids.add(s.driverId);
  for (const d of ptd.deliveries) if (!d.driverSignature && d.driverSignedAt && d.driverId) ids.add(d.driverId);
  return [...ids];
}

/** Fills any missing signature from `byDriver` (driver id -> signature path). Signatures kept on the trip win. */
export function withSignatures(ptd: P, byDriver: Record<string, string>): P {
  return {
    ...ptd,
    loadingSigs: ptd.loadingSigs.map((s) => ({ ...s, signature: s.signature ?? (s.driverId ? byDriver[s.driverId] ?? null : null) })),
    deliveries: ptd.deliveries.map((d) => ({ ...d, driverSignature: d.driverSignature ?? (d.driverSignedAt && d.driverId ? byDriver[d.driverId] ?? null : null) })),
  };
}
