// lib/shifts/unended.ts
//
// Shifts the driver forgot to end: a shift_start with no shift_end before the next start, that is not the shift running
// right now. The driver can give those an end time afterwards. Pure.

const HOUR = 3600_000;
export const FIX_MAX_HOURS = 20;

export type UnendedShift = { startIso: string; limitIso: string };
type Ev = { event_type: string; occurred_at: string };

export function unendedShifts(events: Ev[], nowMs = Date.now()): UnendedShift[] {
  const list = events.filter((e) => e.event_type === "shift_start" || e.event_type === "shift_end").sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  const out: UnendedShift[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].event_type !== "shift_start") continue;
    const start = Date.parse(list[i].occurred_at);
    let next: number | null = null, ended = false;
    for (let j = i + 1; j < list.length; j++) {
      if (list[j].event_type === "shift_end") { ended = true; break; }
      next = Date.parse(list[j].occurred_at); break; // the next start
    }
    if (ended) continue;
    if (next == null && nowMs - start < FIX_MAX_HOURS * HOUR) continue; // running now
    const limit = Math.min(next ?? Infinity, start + FIX_MAX_HOURS * HOUR, nowMs);
    out.push({ startIso: list[i].occurred_at, limitIso: new Date(limit).toISOString() });
  }
  return out.reverse();
}

/** An end time is acceptable when it is after the start and no later than the limit. */
export function endProblem(startIso: string, limitIso: string, endIso: string): string | null {
  const e = Date.parse(endIso);
  if (!Number.isFinite(e)) return "Pick an end time.";
  if (e <= Date.parse(startIso)) return "The end has to be after the start.";
  if (e > Date.parse(limitIso)) return "That is later than this shift can run (the next shift or 20 hours).";
  return null;
}
