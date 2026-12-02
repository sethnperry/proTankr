import { test } from "node:test";
import assert from "node:assert/strict";
import { endProblem, unendedShifts } from "./unended.ts";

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
