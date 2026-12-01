// app/planner/utils/productReading.ts
//
// A driver-entered API and temperature for a product at a rack (the STUD "reading"), whether or not they loaded it.
// One place for the checks and writes so the Terminal status sheet and the older STUD modal agree:
// check the numbers, save them on the rack, copy to the same product's dyed/canonical twin on that rack, and
// teach the terminal's temperature bias.

import { supabase } from "@/lib/supabase/client";
import { apiRangeProblemAt, isPlausibleApi } from "./apiBasis";

type CatalogProduct = { product_id: string; api_60?: number | null; alpha_per_f?: number | null; api_min?: number | null; api_max?: number | null; canonical_product_id?: string | null };

/** Returns a sentence to show when the reading doesn't fit the product, else null. */
export function readingProblem(catalog: CatalogProduct[], productId: string, api: number | null, tempF: number | null): string | null {
  if (api == null) return null;
  const cp = catalog.find((p) => p.product_id === productId);
  const range = apiRangeProblemAt(api, tempF, cp?.alpha_per_f as any, cp?.api_min as any, cp?.api_max as any);
  if (range) return range;
  const ref = cp?.api_60;
  if (!isPlausibleApi(api, ref as any)) return `${api} API doesn't look right for this product${ref != null ? ` (about ${Math.round(Number(ref))})` : ""}. Check the reading.`;
  return null;
}

/** Copies a reading to this rack's rows for the same product family (D2 and its dyed variant). Update-only. */
export async function copyToSiblings(rackId: string, productId: string, rackProductIds: string[], catalog: CatalogProduct[], api: number, tempF: number, userId: string | null) {
  const root = (id: string) => catalog.find((p) => p.product_id === id)?.canonical_product_id || id;
  const mine = root(productId);
  const nowIso = new Date().toISOString();
  for (const id of rackProductIds.filter((x) => x !== productId && root(x) === mine)) {
    const { error } = await supabase.from("rack_product_status")
      .update({ last_api: api, last_temp_f: tempF, updated_at: nowIso, updated_by: userId || null })
      .eq("rack_id", rackId).eq("product_id", id);
    if (error) console.warn("rack_product_status sibling propagation failed (non-fatal):", error);
  }
}

/** Feeds the terminal's temperature bias: how far the observed temp was from the model's. Never throws. */
export async function feedTempBias(terminalId: string, city: string, state: string, tempF: number) {
  if (!city || !state) return;
  try {
    const res = await fetch("/api/fuel-temp", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ city, state, terminalId }),
    });
    const json: any = await res.json().catch(() => ({}));
    const predicted = Number(json?.predictedFuelTempF);
    if (!res.ok || !Number.isFinite(predicted)) return;
    const observedError = tempF - predicted;
    if (Math.abs(observedError) >= 25) return;
    const now = new Date();
    await supabase.rpc("update_terminal_temp_bias", {
      p_terminal_id: terminalId, p_hour_of_day: Math.floor(now.getUTCHours() / 3) * 3,
      p_month_of_year: now.getUTCMonth() + 1, p_error: observedError,
    });
  } catch { /* non-fatal */ }
}

/** Saves a reading on a rack without touching the product's Out/Available status. */
export async function saveProductReading(i: {
  rackId: string; terminalId: string; productId: string; api: number | null; tempF: number | null; userId: string | null;
  city: string; state: string; catalog: CatalogProduct[]; rackProductIds: string[];
}): Promise<{ error: string | null }> {
  if (i.api == null && i.tempF == null) return { error: "Enter an API, a temperature, or both." };
  const problem = readingProblem(i.catalog, i.productId, i.api, i.tempF);
  if (problem) return { error: problem };
  // Only the columns given are written, so an existing Out flag stays as it is.
  const row: Record<string, unknown> = { rack_id: i.rackId, product_id: i.productId, updated_at: new Date().toISOString(), updated_by: i.userId || null, active: true };
  if (i.api != null) row.last_api = i.api;
  if (i.tempF != null) row.last_temp_f = i.tempF;
  const { error } = await supabase.from("rack_product_status").upsert(row, { onConflict: "rack_id,product_id" });
  if (error) return { error: error.message };
  if (i.api != null && i.tempF != null) {
    await copyToSiblings(i.rackId, i.productId, i.rackProductIds, i.catalog, i.api, i.tempF, i.userId);
    await feedTempBias(i.terminalId, i.city, i.state, i.tempF);
  }
  return { error: null };
}
