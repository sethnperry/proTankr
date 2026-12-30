import { test } from "node:test";
import assert from "node:assert/strict";
import { endProblem, mergeShiftEvents, unendedShifts } from "./unended.ts";

const E = (t: string, type = "shift_start") => ({ event_type: type, occurred_at: t });
test("finds forgotten ends, skips ended and running shifts", () => {
  const now = Date.parse("2027-02-10T12:00:00Z");
  const r = unendedShifts([E("2027-02-08T08:00:00Z"), E("2027-02-08T17:00:00Z", "shift_end"), E("2027-02-09T08:00:00Z"), E("2027-02-10T07:00:00Z")], now);
  assert.deepEqual(r.map((x) => x.startIso), ["2027-02-09T08:00:00Z"]);
  assert.equal(r[0].limitIso, "2027-02-10T04:00:00.000Z"); // 20 hours after the start, before the next start
  assert.equal(unendedShifts([E("2027-02-10T07:00:00Z")], now).length, 0, "still running");
  assert.equal(unendedShifts([E("2027-02-08T07:00:00Z")], now).length, 1, "days old with no end");
});
test("end time must sit inside the shift", () => {
  const s = "2027-02-09T08:00:00Z", l = "2027-02-10T04:00:00.000Z";
  assert.equal(endProblem(s, l, "2027-02-09T17:00:00Z"), null);
  assert.match(endProblem(s, l, "2027-02-09T07:00:00Z")!, /after the start/);
  assert.match(endProblem(s, l, "2027-02-10T05:00:00Z")!, /later/);
});

test("a repeated start at the same moment is one shift, and its real end is found", () => {
  const now = Date.parse("2027-02-20T12:00:00Z");
  const r = unendedShifts([E("2027-02-10T08:00:00.237Z"), E("2027-02-10T08:00:00.237Z"), E("2027-02-10T18:51:00Z", "shift_end")], now);
  assert.equal(r.length, 0, "ended, so nothing to fix (it used to show a shift that could never be ended)");
  assert.equal(unendedShifts([E("2027-02-10T08:00:00Z"), E("2027-02-10T08:00:20Z")], now).length, 1, "still one forgotten shift, not two");
  assert.equal(unendedShifts([E("2027-02-10T08:00:00Z"), E("2027-02-10T20:00:00Z")], now).length, 2, "a real second shift later stays separate");
});

test("an end the phone never received is found in the server's copy", () => {
  const now = Date.parse("2027-02-20T12:00:00Z");
  const local = [{ ...E("2027-02-10T08:00:00Z"), event_id: "a" }];
  assert.equal(unendedShifts(local, now).length, 1, "the phone alone sees an open shift");
  const server = [{ ...E("2027-02-10T08:00:00Z"), event_id: "a" }, { ...E("2027-02-10T18:00:00Z", "shift_end"), event_id: "b" }];
  const merged = mergeShiftEvents(local, server);
  assert.equal(merged.length, 2, "each event once");
  assert.equal(unendedShifts(merged, now).length, 0);
});

test("the too-late message names the latest end time", () => {
  const msg = endProblem("2027-02-09T08:00:00Z", "2027-02-10T04:00:00.000Z", "2027-02-10T05:00:00Z", () => "Wed 4:00 AM")!;
  assert.match(msg, /latest it can end is Wed 4:00 AM/);
});
