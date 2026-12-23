import test from "node:test";
import assert from "node:assert/strict";
import { driversNeedingSignature, withSignatures } from "./ptdSignatures.ts";

const ptd: any = {
  loadingSigs: [{ driverId: "a", name: "A", at: "t", pickupId: "p", signature: "M 1 1" }, { driverId: "b", name: "B", at: "t", pickupId: "q", signature: null }],
  deliveries: [{ driverId: "c", driverSignedAt: "t", driverSignature: null }, { driverId: "d", driverSignedAt: null, driverSignature: null }],
};

test("only signed drivers with nothing kept on the trip need a lookup", () => {
  assert.deepEqual(driversNeedingSignature(ptd).sort(), ["b", "c"]);
});

test("a signature kept on the trip wins; the saved one fills the gaps; an unsigned stop stays blank", () => {
  const out = withSignatures(ptd, { a: "M 9 9", b: "M 2 2", c: "M 3 3", d: "M 4 4" });
  assert.equal(out.loadingSigs[0].signature, "M 1 1");
  assert.equal(out.loadingSigs[1].signature, "M 2 2");
  assert.equal(out.deliveries[0].driverSignature, "M 3 3");
  assert.equal(out.deliveries[1].driverSignature, null);
});
