// apiBasis.ts
// Resolves WHICH API a planned product's density stands on, and how much to
// trust it -- the single source of truth shared by the density calc
// (page.tsx lbsPerGalForProductId) and Plan Review's Tune-panel display, so
// the number the driver sees and the number the gallons are computed from can
// never disagree.
//
// See resolveApiBasis below for the rules. Density and display share this one
// resolver so the planned gallons, the Tune line and the Log the Load prefill
// all stand on the same number.

// Back-correct an observed API at temp to API_60 (same formula as
// planMath.backCorrectApiTo60 -- inlined here to keep this module dependency-
// free so it runs under the node test runner without ESM extension gymnastics).
function backCorrectApiTo60(observedApi: number, observedTempF: number, alphaPerF: number): number {
  return observedApi + alphaPerF * (observedTempF - 60);
}

// Tier drives COLOR only (how fresh the reading is). Which API is used is a
// separate rule, below. (2026-09-29, per driver spec.)
export type ApiTier = "tuned" | "high" | "recent" | "medium" | "low";

export type ApiBasisInput = {
  alphaPerF: number;
  api60Ref: number;               // products.api_60 (last-resort reference)
  apiMin: number | null;          // products.api_min (published heaviest)
  minApiObserved: number | null;  // rack_product_status.min_api_observed
  lastApi: number | null;         // last observed API at this terminal
  lastTempF: number | null;       // temp that reading was observed at
  lastApiUpdatedAt: string | null;
  tuned: { api: number; tempF: number } | null;
  nowMs: number;
};

export type ApiBasis = {
  api60: number;      // API_60 the density calc should use
  displayApi: number; // the API value to SHOW (and prefill at Log the Load)
  tier: ApiTier;
  // False only for a genuinely new terminal/product pair: nothing has ever
  // been recorded here. Log the Load leaves the API box blank in that case so
  // the first reading saved is a real BOL number, never product min.
  hasHistory: boolean;
};

/** A reading that can't be real for this product: diesel at 51 API, gasoline at 20. Test entries and typos land here.
 *  With the product's reference API known it must be within 15 of it; otherwise just a sane crude-product range. */
export function isPlausibleApi(api: number | null | undefined, ref?: number | null): boolean {
  if (api == null || !Number.isFinite(api)) return false;
  const r = ref == null ? NaN : Number(ref);
  // DEF reads about -1.7 API; only a product whose own reference is that low may go below 5.
  const lowest = Number.isFinite(r) && r < 5 ? -20 : 5; // DEF and stronger urea solutions are heavier than water
  if (api < lowest || api > 90) return false;
  return Number.isFinite(r) ? Math.abs(api - r) <= 15 : true;
}

/** Typed API outside the product's published range (products.api_min / api_max), or null when it is inside.
 *  No range on file = nothing to check against. Entry points show the message and refuse the value. */
/** How far outside the published range a real reading may fall (BOLs run a little off the spec sheet). */
export const API_RANGE_MARGIN = 2;

export function apiRangeProblem(api: number, min: number | null | undefined, max: number | null | undefined, margin = API_RANGE_MARGIN): string | null {
  const lo = min == null ? null : Number(min), hi = max == null ? null : Number(max);
  if (lo == null || hi == null || !Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  if (api >= lo - margin && api <= hi + margin) return null;
  const f = (n: number) => String(Math.round(n * 100) / 100);
  return `${f(api)} API is outside this product's range (${f(lo)} to ${f(hi)}, plus or minus ${f(margin)} allowed).`;
}

/** An API read at a hot (or cold) temperature, brought back to 60 F by the product's expansion, the way the published
 *  range is stated. A BOL gravity of 66.2 at 76.8 F is about 63.9 at 60 F. */
export function apiAtSixty(api: number, tempF: number | null | undefined, alphaPerF: number | null | undefined): number {
  const t = tempF == null ? NaN : Number(tempF), a = alphaPerF == null ? NaN : Number(alphaPerF);
  if (!Number.isFinite(t) || !Number.isFinite(a) || !Number.isFinite(api) || api <= -131.5) return api;
  const sg = 141.5 / (api + 131.5);
  return 141.5 / (sg * (1 + a * (t - 60))) - 131.5;
}

/** The range check for a typed API with its temperature: compared at 60 F, because that is what the range is. */
export function apiRangeProblemAt(api: number, tempF: number | null | undefined, alphaPerF: number | null | undefined, min: number | null | undefined, max: number | null | undefined, margin = API_RANGE_MARGIN): string | null {
  const at60 = apiAtSixty(api, tempF, alphaPerF);
  const msg = apiRangeProblem(at60, min, max, margin);
  if (!msg) return null;
  const f = (n: number) => String(Math.round(n * 10) / 10);
  return Math.abs(at60 - api) > 0.05 ? `${f(api)} API at ${f(Number(tempF))}°F is ${f(at60)} at 60°F. ${msg}` : msg;
}

/** How far past the published range a BOL reading can sit before we ask the driver to double-check it. Real loads run
 *  well outside the spec sheet (a summer regular at 66+ API), so this is wide on purpose. */
export const API_WARN_MARGIN = 6;

export type ApiCheck = { level: "ok" | "warn" | "block"; message: string | null };

/** Catches typos without blocking real BOL readings. "block" is only for numbers that cannot be an API gravity;
 *  "warn" is a reading well outside the product's range or far from what it usually is: the screen says so once and
 *  the driver's next tap uses it anyway. Compared at 60 F, because that is what the range is. */
export function checkApiReading(api: number, tempF: number | null | undefined, alphaPerF: number | null | undefined,
  min: number | null | undefined, max: number | null | undefined, ref?: number | null): ApiCheck {
  if (!Number.isFinite(api)) return { level: "block", message: "Enter the API as a number." };
  const r = ref == null ? NaN : Number(ref);
  const lowest = Number.isFinite(r) && r < 5 ? -10 : 5;
  if (api > 90 || api < lowest) return { level: "block", message: `${api} can't be an API gravity. Check the reading.` };
  const at60 = apiAtSixty(api, tempF, alphaPerF);
  if (apiRangeProblem(at60, min, max, API_WARN_MARGIN)) {
    const f = (n: number) => String(Math.round(n * 10) / 10);
    return { level: "warn", message: `${f(at60)} API at 60°F is well outside the usual ${f(Number(min))} to ${f(Number(max))} for this product. Double-check it against the BOL.` };
  }
  if (Number.isFinite(r) && Math.abs(api - r) > 15) return { level: "warn", message: `${api} API is far from this product's usual (about ${Math.round(r)}). Double-check it against the BOL.` };
  return { level: "ok", message: null };
}

const HOUR_MS = 3600 * 1000;
const LAST_READING_MAX_AGE_MS = 7 * 24 * HOUR_MS;

// Rules (driver spec, 2026-09-29):
//   tuned            -> the driver's own entry.
//   no history       -> product min (first load at this terminal).
//   reading <= 7 days -> that last reading, as-is.
//   reading >  7 days -> the terminal's min (lowest ever recorded here).
//                        Never back to product min unless a real reading was it.
// Color is age only: <=6h green, <=12h white, <=24h orange, older red.
export function resolveApiBasis(inp: ApiBasisInput): ApiBasis {
  const alpha = Number(inp.alphaPerF);

  const productMin = inp.apiMin != null && Number.isFinite(inp.apiMin) ? Number(inp.apiMin) : Number(inp.api60Ref);
  // A stored reading that can't be real (a test value, a typo) is ignored, as if it were never recorded.
  const okApi = (v: number | null) => (isPlausibleApi(v, inp.api60Ref) ? Number(v) : null);
  const minApiObserved = okApi(inp.minApiObserved);
  const lastApi = okApi(inp.lastApi);
  const observed = [minApiObserved, lastApi].filter((v): v is number => v != null);
  const hasHistory = observed.length > 0;
  const terminalFloor = hasHistory ? Math.min(...observed) : productMin;

  if (inp.tuned && Number.isFinite(inp.tuned.api) && Number.isFinite(inp.tuned.tempF)) {
    return {
      api60: backCorrectApiTo60(Number(inp.tuned.api), Number(inp.tuned.tempF), alpha),
      displayApi: Number(inp.tuned.api),
      tier: "tuned",
      hasHistory,
    };
  }

  // No usable last reading (never loaded here, or a reading with no time):
  // the terminal floor, which is product min when there's no history at all.
  if (lastApi == null || !inp.lastApiUpdatedAt) {
    return { api60: terminalFloor, displayApi: terminalFloor, tier: "low", hasHistory };
  }

  const t = new Date(inp.lastApiUpdatedAt).getTime();
  const ageMs = Number.isNaN(t) ? Infinity : inp.nowMs - t;
  const tier: ApiTier =
    ageMs <= 6 * HOUR_MS ? "high" :
    ageMs <= 12 * HOUR_MS ? "recent" :
    ageMs <= 24 * HOUR_MS ? "medium" : "low";

  if (ageMs <= LAST_READING_MAX_AGE_MS) {
    const observedTemp = inp.lastTempF != null && Number.isFinite(inp.lastTempF) ? Number(inp.lastTempF) : 60;
    return {
      api60: backCorrectApiTo60(lastApi, observedTemp, alpha),
      displayApi: lastApi,
      tier,
      hasHistory,
    };
  }

  return { api60: terminalFloor, displayApi: terminalFloor, tier: "low", hasHistory };
}

export function apiTierColor(tier: ApiTier): string {
  switch (tier) {
    case "tuned": return "#ffffff";  // the driver's own entry
    case "high": return "#4ade80";   // green, <= 6h
    case "recent": return "#ffffff"; // white, 6-12h
    case "medium": return "#fb923c"; // orange, 12-24h
    case "low": return "#f87171";    // red, > 24h or no reading
  }
}
