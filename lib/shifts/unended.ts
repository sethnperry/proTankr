// lib/shifts/unended.ts
//
// Shifts the driver forgot to end: a shift_start with no shift_end before the next start, that is not the shift running
// right now. The driver can give those an end time afterwards. Pure.

const HOUR = 3600_000;
export const FIX_MAX_HOURS = 20;

export type UnendedShift = { startIso: string; limitIso: string };
type Ev = { event_type: string; occurred_at: string; event_id?: string };

/** Two start taps this close together are one shift (a double tap or a repeated save), not two. */
const SAME_START_MS = 60_000;

/** This phone's events plus the server's, each event once. The phone only keeps a few days of history and never
 *  sees ends recorded elsewhere (a manager's confirmation, another phone), so the server's copy decides what is open. */
export function mergeShiftEvents<T extends Ev>(local: T[], server: T[]): T[] {
  const seen = new Set<string>(), out: T[] = [];
  for (const e of [...server, ...local]) {
    const key = e.event_id ?? `${e.event_type}|${e.occurred_at}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push(e);
  }
  return out;
}

export function unendedShifts(events: Ev[], nowMs = Date.now()): UnendedShift[] {
  const sorted = events.filter((e) => e.event_type === "shift_start" || e.event_type === "shift_end").sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  // A repeated start (same moment) would otherwise read as a shift with no room to end in.
  const list = sorted.filter((e, i) => !(e.event_type === "shift_start" && i > 0 && sorted[i - 1].event_type === "shift_start" && Date.parse(e.occurred_at) - Date.parse(sorted[i - 1].occurred_at) < SAME_START_MS));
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
export function endProblem(startIso: string, limitIso: string, endIso: string, fmt: (ms: number) => string = (ms) => new Date(ms).toISOString()): string | null {
  const e = Date.parse(endIso);
  if (!Number.isFinite(e)) return "Pick an end time.";
  if (e <= Date.parse(startIso)) return "The end has to be after the start.";
  if (e > Date.parse(limitIso)) return `That is later than this shift can run. The latest it can end is ${fmt(Date.parse(limitIso))}: the next shift's start, or ${FIX_MAX_HOURS} hours after this one began.`;
  return null;
}
