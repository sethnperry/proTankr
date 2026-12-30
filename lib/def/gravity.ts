// lib/def/gravity.ts
// DEF (diesel exhaust fluid) is heavier than water, so its BOL prints specific gravity (1.09), not API (-1.7). Drivers enter
// what the BOL shows; the app converts to the API every calculation already uses. Pure.

/** Is this product DEF, or a stronger urea solution sold the same way (40%, 50%)? Their BOLs print specific gravity too. */
export function isDefProduct(p: { product_name?: string | null; display_name?: string | null; button_code?: string | null } | null | undefined): boolean {
  if (!p) return false;
  return /\bdef\b|exhaust fluid|urea/i.test(`${p.product_name ?? ""} ${p.display_name ?? ""}`) || String(p.button_code ?? "").trim().toUpperCase() === "DEF";
}

export const isDefName = (name: string | null | undefined) => isDefProduct({ product_name: name });

/** API gravity from specific gravity: 141.5 / SG - 131.5, to two decimals. Null for a number that can't be a gravity. */
export function sgToApi(sg: number): number | null {
  if (!Number.isFinite(sg) || sg < 0.5 || sg > 1.6) return null;
  return Math.round((141.5 / sg - 131.5) * 100) / 100;
}

/** Specific gravity from API gravity. */
export function apiToSg(api: number): number | null {
  if (!Number.isFinite(api) || api <= -131.5) return null;
  return 141.5 / (api + 131.5);
}

/** What the driver typed as a gravity ("1.09") as the API text the rest of the app stores ("-1.67"); null while it isn't a gravity yet. */
export function sgTextToApiText(text: string): string | null {
  const t = text.trim();
  if (!t || t === ".") return null;
  const api = sgToApi(Number(t));
  return api == null ? null : String(api);
}

/** The stored API text as a gravity to show ("1.090"); "" when there is no API yet. */
export function apiTextToSgText(apiText: string): string {
  const t = apiText.trim();
  if (!t) return "";
  const sg = apiToSg(Number(t));
  return sg == null ? "" : sg.toFixed(3);
}
