// lib/geo/placeSearch.ts
//
// One search box for "where is it": a street address, a business name, a landmark. Asks the best source it has:
// Google Places when a key is set (GOOGLE_MAPS_API_KEY), else Photon (OpenStreetMap, built for search-as-you-type and
// names), else Nominatim. Every source is biased toward where the person already is, so "Love's" finds the nearest
// Love's. Each source's reply is turned into the same small shape by a pure parser (tested), so a source that fails or
// answers nothing just hands over to the next one. Server only.

import { stateCode } from "./usStates.ts";
import { milesBetween } from "../fuel/nearbyMath.ts";

export type PlaceHit = { lat: number; lon: number; label: string; name: string | null; sub: string | null; mi?: number };
export type Near = { lat: number; lon: number } | null;

const UA = "ProTankr/1.0 (support@protankr.com)";
const ok = (la: unknown, lo: unknown) => Number.isFinite(Number(la)) && Number.isFinite(Number(lo)) && Math.abs(Number(la)) <= 90 && Math.abs(Number(lo)) <= 180;

const join = (...p: (string | null | undefined)[]) => p.map((x) => (x ?? "").trim()).filter(Boolean).join(", ");

export function parsePhoton(json: unknown): PlaceHit[] {
  const feats = (json as { features?: { geometry?: { coordinates?: number[] }; properties?: Record<string, string> }[] } | null)?.features ?? [];
  const out: PlaceHit[] = [];
  for (const f of feats) {
    const [lon, lat] = f.geometry?.coordinates ?? [];
    const p = f.properties ?? {};
    if (!ok(lat, lon)) continue;
    if (p.countrycode && p.countrycode.toUpperCase() !== "US") continue;
    const street = [p.housenumber, p.street].filter(Boolean).join(" ") || null;
    const name = p.name && p.name !== street ? p.name : null;
    const place = p.city || p.town || p.village || p.district || p.county || null;
    const sub = join(street, place, stateCode(p.state) ?? p.state) || null;
    const label = join(name, sub);
    if (!label) continue;
    out.push({ lat: Number(lat), lon: Number(lon), label, name, sub });
  }
  return out;
}

export function parseGoogle(json: unknown): PlaceHit[] {
  const places = (json as { places?: { displayName?: { text?: string }; formattedAddress?: string; location?: { latitude?: number; longitude?: number } }[] } | null)?.places ?? [];
  const out: PlaceHit[] = [];
  for (const p of places) {
    if (!ok(p.location?.latitude, p.location?.longitude)) continue;
    const name = p.displayName?.text ?? null;
    const sub = (p.formattedAddress ?? "").replace(/, USA$/, "") || null;
    const label = join(name, sub);
    if (!label) continue;
    out.push({ lat: Number(p.location!.latitude), lon: Number(p.location!.longitude), label, name, sub });
  }
  return out;
}

export function parseNominatim(arr: unknown): PlaceHit[] {
  const out: PlaceHit[] = [];
  for (const x of Array.isArray(arr) ? (arr as { lat?: string; lon?: string; display_name?: string; name?: string }[]) : []) {
    if (!ok(x.lat, x.lon) || !x.display_name) continue;
    const parts = x.display_name.split(", ");
    // The first part is the place's own name when it has one ("Love's Travel Stop, US 27, Lake Wales, ..."); an address leads with a number.
    const hasName = !!x.name && !/^\d/.test(parts[0]);
    const name = hasName ? parts[0] : null;
    const sub = (hasName ? parts.slice(1) : parts).filter((s) => s !== "United States" && !/ County$/.test(s)).join(", ") || null;
    out.push({ lat: Number(x.lat), lon: Number(x.lon), label: x.display_name, name, sub });
  }
  return out;
}

/** Adds each hit's distance from `near`; with `reorder`, the nearest comes first. A name like "Love's" or "Chevron terminal"
 *  matches places all over the country, and the one the person means is the one nearby. */
export function withDistance(hits: PlaceHit[], near: Near, reorder: boolean): PlaceHit[] {
  if (!near) return hits;
  const out = hits.map((h) => ({ ...h, mi: Math.round(milesBetween(near, h)) }));
  return reorder ? out.sort((a, b) => (a.mi ?? 0) - (b.mi ?? 0)) : out;
}

/** The same place from two sources (or twice) shows once. */
export function dedupeHits(hits: PlaceHit[]): PlaceHit[] {
  const seen = new Set<string>(), out: PlaceHit[] = [];
  for (const h of hits) {
    const k = `${h.lat.toFixed(4)},${h.lon.toFixed(4)}`;
    if (seen.has(k)) continue;
    seen.add(k); out.push(h);
  }
  return out;
}

async function get(url: string, ms: number): Promise<unknown> {
  const r = await fetch(url, { cache: "no-store", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

async function google(q: string, near: Near, key: string): Promise<PlaceHit[]> {
  const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(6000),
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.location" },
    body: JSON.stringify({ textQuery: q, maxResultCount: 6, regionCode: "US", ...(near ? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lon }, radius: 50000 } } } : {}) }),
  });
  if (!r.ok) throw new Error(String(r.status));
  return parseGoogle(await r.json());
}

async function photon(q: string, near: Near): Promise<PlaceHit[]> {
  // Photon ranks by how well the name matches and only nudges toward `near`, so ask for plenty and let the caller put the nearest first.
  const p = new URLSearchParams({ q, limit: near ? "40" : "10", lang: "en" });
  if (near) { p.set("lat", String(near.lat)); p.set("lon", String(near.lon)); p.set("location_bias_scale", "0.8"); }
  return parsePhoton(await get(`https://photon.komoot.io/api/?${p}`, 6000));
}

async function nominatim(q: string, near: Near): Promise<PlaceHit[]> {
  const p = new URLSearchParams({ q, format: "json", addressdetails: "0", namedetails: "0", limit: "6", countrycodes: "us" });
  // A box around where they are ranks nearby places first without hiding the rest (bounded stays off).
  if (near) p.set("viewbox", [near.lon - 1.5, near.lat + 1.5, near.lon + 1.5, near.lat - 1.5].join(","));
  return parseNominatim(await get(`https://nominatim.openstreetmap.org/search?${p}`, 8000));
}

export async function searchPlaces(q: string, near: Near, googleKey: string | undefined = process.env.GOOGLE_MAPS_API_KEY): Promise<{ hits: PlaceHit[]; source: string }> {
  const text = q.trim();
  if (!text) return { hits: [], source: "none" };
  // reorder: only Photon needs the nearest put first (Google and Nominatim already rank by the area given).
  const tries: [string, () => Promise<PlaceHit[]>, boolean][] = [];
  if (googleKey) tries.push(["google", () => google(text, near, googleKey), false]);
  tries.push(["photon", () => photon(text, near), true], ["nominatim", () => nominatim(text, near), false]);
  for (const [source, run, reorder] of tries) {
    try {
      const hits = withDistance(dedupeHits(await run()), near, reorder).slice(0, 6);
      if (hits.length) return { hits, source };
    } catch { /* hand over to the next source */ }
  }
  return { hits: [], source: "none" };
}
