import { test } from "node:test";
import assert from "node:assert/strict";
import { isFleetWideDoc, nextPageOrders, planFleetPermits } from "./fleetDoc.ts";

test("the UCR is a fleet document; a registration is not", () => {
  assert.equal(isFleetWideDoc("Unified Carrier Registration (UCR)"), true);
  assert.equal(isFleetWideDoc("UCR 2027"), true);
  assert.equal(isFleetWideDoc("Registration"), false);
  assert.equal(isFleetWideDoc("Fleet Insurance Cab Card"), false);
  assert.equal(isFleetWideDoc(null), false);
});

test("other trucks get the date, the first truck is skipped, and a truck with no record gets one", () => {
  const trucks = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  const r = planFleetPermits(trucks, "a", [{ permitId: "p-b", truckId: "b" }], "2027-06-30");
  assert.deepEqual(r.others.map((t) => t.id), ["b", "c"]);
  assert.deepEqual(r.toUpdate, [{ permitId: "p-b", truckId: "b" }]);
  assert.deepEqual(r.toInsert, ["c"]);
  const noDate = planFleetPermits(trucks, "a", [{ permitId: "p-b", truckId: "b" }], null);
  assert.deepEqual(noDate.toUpdate, [], "no date given: an existing date is left alone");
  assert.deepEqual(noDate.toInsert, ["c"]);
});

test("new pages go after the ones a truck already has", () => {
  const m = nextPageOrders(["a", "b"], [{ truckId: "a", order: 0 }, { truckId: "a", order: 1 }, { truckId: "z", order: 9 }]);
  assert.equal(m.get("a"), 2);
  assert.equal(m.get("b"), 0);
  assert.equal(m.has("z"), false);
});
