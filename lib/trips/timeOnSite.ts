// lib/trips/timeOnSite.ts
//
// Total time on site, Arrive to Finish, against the company's limit for that
// kind of stop. Over the limit means the driver is asked why. A delay already
// logged at the stop (the Delay button) explains that much of it first, so a
// reason is only asked for what is left. One rule for loading and delivery.

const MIN = 60_000;

export type SiteOutcome =
  | { kind: "within"; minutes: number } // minutes to spare (0 = right at the limit)
  | { kind: "over"; minutes: number }; // minutes over the limit, after logged delay: needs an answer

export function siteOutcome(args: { arrivedAt: string; finishAt: string; recordedDelayMin?: number; limitMin: number }): SiteOutcome {
  const total = Math.round((Date.parse(args.finishAt) - Date.parse(args.arrivedAt)) / MIN);
  const counted = Math.max(0, total - Math.max(0, args.recordedDelayMin ?? 0));
  const over = counted - Math.max(0, args.limitMin);
  return over > 0 ? { kind: "over", minutes: over } : { kind: "within", minutes: Math.abs(over) };
}

/** Where the Begin time is prefilled when the driver forgot to tap it: this many minutes before Finish, never before Arrive. */
export function defaultBeginAt(arrivedAt: string, finishAt: string, setbackMin: number): string {
  const a = Date.parse(arrivedAt), f = Date.parse(finishAt);
  const b = f - Math.max(0, setbackMin) * MIN;
  return new Date(Math.min(f, Math.max(a, b))).toISOString();
}
