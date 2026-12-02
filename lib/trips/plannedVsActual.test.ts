import { test } from "node:test";
import assert from "node:assert/strict";
import { plannedVsActual } from "./plannedVsActual.ts";

const name = (id: string | null) => id ?? "?";
test("planned versus actual: same, missing, changed, extra; unplanned pickups are skipped", () => {
  const pickups = [
    { pickup_id: "a", seq: 1, planned_comps: null, outcome: null },
    { pickup_id: "b", seq: 2, planned_comps: [{ comp_number: 2, product_id: "d2" }, { comp_number: 3, product_id: "87" }, { comp_number: 4, product_id: "93" }], outcome: null },
  ];
  const comps = [
    { pickup_id: "b", comp_number: 2, product_id: "d2", disposition: "loaded" as const },
    { pickup_id: "b", comp_number: 3, product_id: "89", disposition: "loaded" as const },
    { pickup_id: "b", comp_number: 5, product_id: "d2", disposition: "loaded" as const },
  ];
  const r = plannedVsActual(pickups as never, comps as never, name);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].lines.map((l) => `${l.comp}:${l.kind}`), ["2:same", "3:changed", "4:missing", "5:extra"]);
  assert.equal(r[0].differs, true);
});
