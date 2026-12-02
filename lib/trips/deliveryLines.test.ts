import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDeliveryLines, matchLineIds } from "./deliveryLines.ts";

const comp = (o: object) => ({ compartment_load_id: "c1", comp_number: 1, order_id: "o1", product_id: "d2", gross_gallons: 1000, net_gallons: 990, tank_number: "3", ...o });

test("one compartment into one tank is one line with all the gallons", () => {
  const l = buildDeliveryLines([{ compartment: comp({}) }]);
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].tank_number, l[0].gallons, l[0].order_id, l[0].kind], ["3", 1000, "o1", "tank"]);
});
test("a split compartment is one line per receptacle", () => {
  const l = buildDeliveryLines([{ compartment: comp({}), splits: [{ tank: "3", gallons: 400 }, { tank: "Boat Lucky", gallons: 600 }], kindOf: (t) => (t === "Boat Lucky" ? { kind: "boat", label: "Lucky", tankId: "t9", unlisted: true } : null) }]);
  assert.deepEqual(l.map((x) => [x.tank_number, x.gallons, x.kind, x.unlisted]), [["3", 400, "tank", false], ["Boat Lucky", 600, "boat", true]]);
});
test("a partial drop records only what came off", () => {
  assert.equal(buildDeliveryLines([{ compartment: comp({}), partialGallons: 250 }])[0].gallons, 250);
});
test("a compartment with no tank and no gallons makes no line", () => {
  assert.equal(buildDeliveryLines([{ compartment: comp({ tank_number: null, gross_gallons: 0, net_gallons: 0 }) }]).length, 0);
});
test("saving again reuses the id of the same compartment and tank", () => {
  const built = buildDeliveryLines([{ compartment: comp({}) }, { compartment: comp({ compartment_load_id: "c2", tank_number: "4" }) }]);
  let n = 0;
  const r = matchLineIds([{ line_id: "L1", compartment_load_id: "c1", tank_number: "3" }], built, () => `new${++n}`);
  assert.deepEqual(r.map((x) => x.id), ["L1", "new1"]);
});
