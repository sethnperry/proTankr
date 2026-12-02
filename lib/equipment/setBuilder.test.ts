import { test } from "node:test";
import assert from "node:assert/strict";
import { derivedTare, orderLeadFirst, swapWarning, checkSet, unitLabel, memberRows } from "./setBuilder.ts";

const A = { trailerId: "a", name: "A", tareLbs: 12000, productLbs: 20000 };
const B = { trailerId: "b", name: "B", tareLbs: 11000, productLbs: 12000 };

test("tare from a scale reading; nonsense gives null", () => {
  assert.equal(derivedTare(37000, 25000), 12000);
  assert.equal(derivedTare(24000, 25000), null);
});
test("heavier loaded trailer leads; a swap warns", () => {
  assert.deepEqual(orderLeadFirst([B, A]).map((t) => t.trailerId), ["a", "b"]);
  assert.equal(swapWarning([A, B]), null);
  assert.match(swapWarning([B, A])!, /heavier/);
});
test("set gross against the limit", () => {
  const ok = checkSet({ powerTare: 18000, dollyTares: [2000], trailers: [A, B], limit: 80000 });
  assert.equal(ok.gross, 18000 + 2000 + 32000 + 23000);
  assert.equal(ok.level, "ok");
  assert.equal(checkSet({ powerTare: 18000, dollyTares: [2000], trailers: [A, { ...B, productLbs: 30000 }], limit: 80000 }).level, "over");
});
test("labels and member rows", () => {
  assert.equal(unitLabel(0, 2, 3), "Lead 3");
  assert.equal(unitLabel(1, 2, 1), "Tail 1");
  assert.equal(unitLabel(0, 1, 2), "C2");
  assert.deepEqual(memberRows("t", ["a", "b"], ["d"]).map((m) => `${m.position}:${m.unit_id}`), ["0:t", "1:a", "2:d", "3:b"]);
});
