import { test } from "node:test";
import assert from "node:assert/strict";
import { anonymize, buildPilotReport, summarizeShifts, weeklyCompliance, type ShiftEv, type TripFact } from "./stats.ts";

const W = { start: "2027-01-01T00:00:00Z", end: "2027-02-01T00:00:00Z" };
const S = (t: string, type = "shift_start", u = "a"): ShiftEv => ({ user_id: u, event_type: type, occurred_at: t });

test("shift hours pair start to end; an unended or runaway shift is counted but not timed", () => {
  const r = summarizeShifts([S("2027-01-05T08:00:00Z"), S("2027-01-05T18:00:00Z", "shift_end"), S("2027-01-06T08:00:00Z"), S("2027-01-07T08:00:00Z"), S("2027-01-07T20:00:00Z", "shift_end")], W, Date.parse("2027-03-01"));
  assert.equal(r.shifts, 3);
  assert.equal(r.hours, 22); // 10 + 12 (the Jan 6 start was never ended, the next start came first)
  assert.equal(r.unended, 1);
  const long = summarizeShifts([S("2027-01-05T00:00:00Z"), S("2027-01-07T00:00:00Z", "shift_end")], W, Date.parse("2027-03-01"));
  assert.equal(long.hours, 0); assert.equal(long.unended, 1);
  const running = summarizeShifts([S("2027-01-05T08:00:00Z")], W, Date.parse("2027-01-05T10:00:00Z"));
  assert.equal(running.unended, 0);
});

const T = (u: string, at: string, g: number, comps = 2, bols = 2): TripFact => ({ user_id: u, trip_id: `${u}${at}`, at, gallons: g, comps, bols });

test("report: per driver, combined, baseline flag, anonymized", () => {
  const A = { start: "2027-02-01T00:00:00Z", end: "2027-03-01T00:00:00Z" };
  const shifts = [S("2027-01-05T08:00:00Z"), S("2027-01-05T18:00:00Z", "shift_end"), S("2027-02-05T08:00:00Z"), S("2027-02-05T16:00:00Z", "shift_end"), S("2027-02-05T08:00:00Z", "shift_start", "b"), S("2027-02-05T18:00:00Z", "shift_end", "b")];
  const trips = [T("a", "2027-01-05T10:00:00Z", 8000), T("a", "2027-02-05T10:00:00Z", 9000), T("b", "2027-02-05T11:00:00Z", 7000, 2, 1)];
  const r = buildPilotReport({ drivers: [{ userId: "a", name: "Ann" }, { userId: "b", name: "Bo" }], base: W, after: A, shifts, trips, utils: [], nowMs: Date.parse("2027-04-01") });
  const a = r.rows[0], b = r.rows[1];
  assert.equal(a.hasBaseline, true); assert.equal(b.hasBaseline, false);
  assert.equal(a.base.gallonsPerHour, 800); assert.equal(a.after.gallonsPerHour, 1125);
  assert.equal(b.after.bolRate, 50);
  assert.equal(r.combined.after.loads, 2); assert.equal(r.combined.withBaseline, 1);
  assert.equal(anonymize(r).rows[1].label, "Driver 2");
});

test("weekly compliance flags missing BOLs, unended shifts and quiet weeks", () => {
  const wk = "2027-02-01T00:00:00Z";
  const c = weeklyCompliance({ drivers: [{ userId: "a" }, { userId: "b" }], weekStarts: [wk], shifts: [S("2027-02-02T08:00:00Z")], trips: [T("a", "2027-02-03T10:00:00Z", 8000, 2, 1)], nowMs: Date.parse("2027-04-01") });
  assert.equal(c[0].loadsWithoutBol, 1); assert.equal(c[0].unendedShifts, 1); assert.equal(c[0].noActivity, false);
  assert.equal(c[1].noActivity, true);
});
