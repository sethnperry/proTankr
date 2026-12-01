// lib/trips/locationSetup.ts
//
// What a delivery location is still missing, so the delivery screen can offer a link to its edit page.
// Pure: the tanks and the products aboard come in as plain values.

export type SetupLocation = { address?: string | null; city?: string | null; state?: string | null };
export type SetupTank = { product_id: string | null; is_active?: boolean | null };

export type SetupGaps = {
  noAddress: boolean;
  noTanks: boolean;
  /** Product ids aboard for this drop that no saved tank can take. */
  productsWithoutTank: string[];
  any: boolean;
};

export function locationSetupGaps(
  location: SetupLocation | null,
  tanks: SetupTank[],
  productsHere: string[],
  accepts: (compProductId: string, tankProductId: string | null) => boolean,
): SetupGaps {
  const live = tanks.filter((t) => t.is_active !== false);
  const noAddress = !location || !(String(location.address ?? "").trim() && String(location.city ?? "").trim());
  const noTanks = live.length === 0;
  const productsWithoutTank = noTanks ? [] : productsHere.filter((p) => !live.some((t) => t.product_id === p || accepts(p, t.product_id)));
  return { noAddress, noTanks, productsWithoutTank, any: noAddress || noTanks || productsWithoutTank.length > 0 };
}

/** One line for the banner, e.g. "no tanks saved, no street address". */
export function setupGapText(g: SetupGaps, productName: (id: string) => string): string {
  const parts: string[] = [];
  if (g.noTanks) parts.push("no tanks saved");
  else if (g.productsWithoutTank.length) parts.push(`no tank for ${g.productsWithoutTank.map(productName).join(", ")}`);
  if (g.noAddress) parts.push("no street address");
  return parts.join(", ");
}
