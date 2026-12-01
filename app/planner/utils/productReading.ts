// app/planner/utils/productReading.ts
//
// A driver-entered API and temperature for a product at a rack (the STUD "reading"), whether or not they loaded it.
// One place for the checks and writes so the Terminal status sheet and the older STUD modal agree:
// check the numbers, save them on the rack, copy to the same product's dyed/canonical twin on that rack, and
// teach the terminal's temperature bias.

import { supabase } from "@/lib/supabase/client";
import { checkApiReading, type ApiCheck } from "./apiBasis";

type CatalogProduct = { product_id: string; api_60?: number | null; alpha_per_f?: number | null; api_min?: number | null; api_max?: number | null; canonical_product_id?: string | null };

/** How a reading fits the product: "block" only for a number that can't be an API, "warn" for one well outside the
 *  usual (the caller says so once and lets the next save through), else ok. Real BOLs run off the spec sheet. */
export function readingCheck(catalog: CatalogProduct[], productId: string, api: number | null, tempF: number | null): ApiCheck {
  if (api == null) return { level: "ok", message: null };
  const cp = catalog.find((p) => p.product_id === productId);
  return checkApiReading(api, tempF, cp?.alpha_per_f as any, cp?.api_min as any, cp?.api_max as any, cp?.api_60 as any);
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
  /** The driver already saw the warning for this reading and chose to keep it. */
  confirmedWarning?: boolean;
}): Promise<{ error: string | null; warning?: boolean }> {
  if (i.api == null && i.tempF == null) return { error: "Enter an API, a temperature, or both." };
  const chk = readingCheck(i.catalog, i.productId, i.api, i.tempF);
  if (chk.level === "block") return { error: chk.message };
  if (chk.level === "warn" && !i.confirmedWarning) return { error: `${chk.message} Tap Save again to use it anyway.`, warning: true };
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
