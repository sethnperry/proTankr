import test from "node:test";
import assert from "node:assert/strict";
import { locationSetupGaps, setupGapText } from "./locationSetup.ts";

const yes = () => false;
test("a complete store has no gaps", () => {
  const g = locationSetupGaps({ address: "1 Main", city: "Tampa" }, [{ product_id: "a" }], ["a"], yes);
  assert.equal(g.any, false);
});
test("no tanks and no address", () => {
  const g = locationSetupGaps({ address: "", city: "Tampa" }, [], ["a"], yes);
  assert.deepEqual([g.noTanks, g.noAddress, g.any], [true, true, true]);
  assert.equal(setupGapText(g, (x) => x), "no tanks saved, no street address");
});
test("a product with no tank that takes it", () => {
  const g = locationSetupGaps({ address: "1 Main", city: "Tampa" }, [{ product_id: "a" }], ["a", "b"], yes);
  assert.deepEqual(g.productsWithoutTank, ["b"]);
  assert.equal(setupGapText(g, (x) => `P-${x}`), "no tank for P-b");
});
test("a compatible tank covers the product", () => {
  const g = locationSetupGaps({ address: "1 Main", city: "Tampa" }, [{ product_id: "reg" }], ["e15"], (p, t) => p === "e15" && t === "reg");
  assert.equal(g.any, false);
});
test("retired tanks do not count", () => {
  assert.equal(locationSetupGaps({ address: "1", city: "T" }, [{ product_id: "a", is_active: false }], ["a"], yes).noTanks, true);
});
