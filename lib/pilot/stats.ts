// lib/pilot/stats.ts
//
// Pilot numbers, per driver and combined, for a baseline period and a pilot period. Pure, so the rules are tested.
// Hours come from the app's shift taps (an estimate: the tracker is payroll truth). A shift with no end tap, or one
// that runs absurdly long, is "unended": it is counted but its hours are left out rather than guessed.

export type ShiftEv = { user_id: string; event_type: string; occurred_at: string };
export type TripFact = { user_id: string; trip_id: string; at: string; gallons: number; comps: number; bols: number };
export type UtilFact = { user_id: string; at: string; actual: number; available: number };
export type Window = { start: string; end: string }; // ISO instants, end exclusive

const HOUR = 3600_000;
export const MAX_SHIFT_HOURS = 20;

const inWin = (iso: string, w: Window) => iso >= w.start && iso < w.end;

export type ShiftSummary = { hours: number; shifts: number; unended: number };

export function summarizeShifts(events: ShiftEv[], w: Window, nowMs = Date.now()): ShiftSummary {
  const list = events.filter((e) => e.event_type === "shift_start" || e.event_type === "shift_end").sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  let hours = 0, shifts = 0, unended = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i].event_type !== "shift_start" || !inWin(list[i].occurred_at, w)) continue;
    shifts++;
    const start = Date.parse(list[i].occurred_at);
    let end: number | null = null;
    for (let j = i + 1; j < list.length; j++) {
      if (list[j].event_type === "shift_end") { end = Date.parse(list[j].occurred_at); break; }
      if (list[j].event_type === "shift_start") break; // the next start came first: this one was never ended
    }
    const open = end == null && nowMs - start < MAX_SHIFT_HOURS * HOUR; // still running right now
    if (end == null || (end - start) / HOUR > MAX_SHIFT_HOURS) { if (!open) unended++; continue; }
    hours += (end - start) / HOUR;
  }
  return { hours: Math.round(hours * 10) / 10, shifts, unended };
}

export type PeriodStats = {
  hours: number; shifts: number; unendedShifts: number; loads: number; bols: number; bolRate: number | null;
  gallons: number; gallonsPerLoad: number | null; gallonsPerHour: number | null; utilPct: number | null;
};

export function periodStats(userId: string | null, w: Window, shifts: ShiftEv[], trips: TripFact[], utils: UtilFact[], nowMs = Date.now()): PeriodStats {
  const mine = <T extends { user_id: string }>(x: T[]) => (userId ? x.filter((r) => r.user_id === userId) : x);
  let hours = 0, sh = 0, un = 0;
  const byUser = new Map<string, ShiftEv[]>();
  for (const e of mine(shifts)) byUser.set(e.user_id, [...(byUser.get(e.user_id) ?? []), e]);
  for (const evs of byUser.values()) { const s = summarizeShifts(evs, w, nowMs); hours += s.hours; sh += s.shifts; un += s.unended; }
  const t = mine(trips).filter((x) => inWin(x.at, w) && x.comps > 0);
  const loads = t.length, bols = t.reduce((a, x) => a + x.bols, 0), comps = t.reduce((a, x) => a + x.comps, 0);
  const gallons = Math.round(t.reduce((a, x) => a + x.gallons, 0));
  const u = mine(utils).filter((x) => inWin(x.at, w));
  const av = u.reduce((a, x) => a + x.available, 0);
  return {
    hours: Math.round(hours * 10) / 10, shifts: sh, unendedShifts: un, loads, bols,
    bolRate: comps ? Math.round((bols / comps) * 1000) / 10 : null,
    gallons, gallonsPerLoad: loads ? Math.round(gallons / loads) : null,
    gallonsPerHour: hours >= 1 ? Math.round(gallons / hours) : null,
    utilPct: av > 0 ? Math.round((u.reduce((a, x) => a + x.actual, 0) / av) * 1000) / 10 : null,
  };
}

export type DriverRow = { userId: string; label: string; base: PeriodStats; after: PeriodStats; hasBaseline: boolean };
export type PilotReport = { rows: DriverRow[]; combined: { base: PeriodStats; after: PeriodStats; drivers: number; withBaseline: number } };

/** A driver has a baseline only with at least one shift AND one load in the baseline period; otherwise no comparison is shown. */
export function buildPilotReport(args: { drivers: { userId: string; name: string }[]; base: Window; after: Window; shifts: ShiftEv[]; trips: TripFact[]; utils: UtilFact[]; nowMs?: number }): PilotReport {
  const rows = args.drivers.map((d) => {
    const base = periodStats(d.userId, args.base, args.shifts, args.trips, args.utils, args.nowMs);
    const after = periodStats(d.userId, args.after, args.shifts, args.trips, args.utils, args.nowMs);
    return { userId: d.userId, label: d.name, base, after, hasBaseline: base.shifts > 0 && base.loads > 0 };
  });
  const ids = new Set(args.drivers.map((d) => d.userId));
  const scoped = (x: { user_id: string }[]) => x.filter((r) => ids.has(r.user_id));
  const sh = scoped(args.shifts) as ShiftEv[], tr = scoped(args.trips) as TripFact[], ut = scoped(args.utils) as UtilFact[];
  return { rows, combined: { base: periodStats(null, args.base, sh, tr, ut, args.nowMs), after: periodStats(null, args.after, sh, tr, ut, args.nowMs), drivers: rows.length, withBaseline: rows.filter((r) => r.hasBaseline).length } };
}

/** The same report with names replaced by "Driver 1..N", for sharing with the company. */
export function anonymize(r: PilotReport): PilotReport {
  return { ...r, rows: r.rows.map((x, i) => ({ ...x, userId: `d${i + 1}`, label: `Driver ${i + 1}` })) };
}

export type WeekCompliance = { userId: string; weekStart: string; loadsWithoutBol: number; unendedShifts: number; noActivity: boolean };

/** One row per driver per week: loads missing BOLs, shifts never ended, and weeks with nothing at all. */
export function weeklyCompliance(args: { drivers: { userId: string }[]; weekStarts: string[]; shifts: ShiftEv[]; trips: TripFact[]; nowMs?: number }): WeekCompliance[] {
  const out: WeekCompliance[] = [];
  for (const wk of args.weekStarts) {
    const w: Window = { start: wk, end: new Date(Date.parse(wk) + 7 * 24 * HOUR).toISOString() };
    for (const d of args.drivers) {
      const evs = args.shifts.filter((e) => e.user_id === d.userId);
      const s = summarizeShifts(evs, w, args.nowMs);
      const t = args.trips.filter((x) => x.user_id === d.userId && inWin(x.at, w) && x.comps > 0);
      out.push({ userId: d.userId, weekStart: wk, loadsWithoutBol: t.filter((x) => x.bols < x.comps).length, unendedShifts: s.unended, noActivity: s.shifts === 0 && t.length === 0 });
    }
  }
  return out;
}
