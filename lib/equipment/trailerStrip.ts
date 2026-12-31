// lib/equipment/trailerStrip.ts
//
// The vertical compartment strip on a trailer card: one segment per compartment, comp 1 on top, each
// as tall as the compartment is big. Loaded = filled in the product's color; empty but last held a
// product = outlined in that color (residue); new or cleaned = a gray outline. Pure.

export type StripSeg = { comp: number; size: number; kind: "loaded" | "residue" | "empty"; color: string | null; /** the loaded product's short code (D2, 87) */ code?: string | null };

export function stripSegments(
  comps: { comp: number; size: number | null }[],
  aboard: Record<number, string>,
  residue: Record<number, string>,
  codes: Record<number, string> = {},
): StripSeg[] {
  const sized = comps.map((c) => ({ comp: c.comp, size: c.size && c.size > 0 ? c.size : 1 }));
  const fallback = Math.max(1, ...sized.map((c) => c.size));
  return sized
    .sort((a, b) => a.comp - b.comp)
    .map((c) => {
      const size = comps.every((x) => !x.size) ? fallback : c.size;
      if (aboard[c.comp]) return { comp: c.comp, size, kind: "loaded" as const, color: aboard[c.comp], code: codes[c.comp] ?? null };
      if (residue[c.comp]) return { comp: c.comp, size, kind: "residue" as const, color: residue[c.comp] };
      return { comp: c.comp, size, kind: "empty" as const, color: null };
    });
}

/** Residue is cleared once the trailer has been washed after its last load. */
export function residueStands(lastLoadAt: string | null, lastWashAt: string | null): boolean {
  if (!lastLoadAt) return false;
  if (!lastWashAt) return true;
  return Date.parse(lastWashAt) <= Date.parse(lastLoadAt);
}

/** An interior (tank) wash: when, and which compartments it covered (null = all of them). */
export type InteriorWash = { at: string; comps: number[] | null };

/**
 * Whether what a compartment held in a load is still there. Only an interior wash newer than the load cleans it, and only
 * the compartments that wash covered. A truck or trailer wash on the outside leaves the tanks as they were.
 */
export function residueStandsFor(comp: number, loadAt: string, washes: InteriorWash[]): boolean {
  const t = Date.parse(loadAt);
  return !washes.some((w) => Date.parse(w.at) > t && (w.comps == null || w.comps.length === 0 || w.comps.includes(comp)));
}

/** Compartment segments from a trailer's sizes plus what is in each compartment right now. */
export function segsFor(
  sizes: { comp: number; size: number | null }[] | undefined,
  loaded: Record<number, string | null | undefined>,
  residue: Record<number, string> = {},
  codes: Record<number, string> = {},
): StripSeg[] {
  const comps = sizes && sizes.length ? sizes : Object.keys(loaded).map((n) => ({ comp: Number(n), size: null }));
  const now: Record<number, string> = {};
  for (const [n, c] of Object.entries(loaded)) if (c) now[Number(n)] = c;
  return stripSegments(comps, now, residue, codes);
}
