import test from "node:test";
import assert from "node:assert/strict";
import { resolveLimit, type TimeException } from "./timeLimits.ts";

const ex = (o: Partial<TimeException> & Pick<TimeException, "applies_to" | "kind" | "limit_minutes">): TimeException => ({ exception_id: Math.random().toString(36).slice(2), ...o });

test("no exception means the company number", () => {
  assert.deepEqual(resolveLimit(30, "delivery", [], {}), { minutes: 30, because: null });
  assert.deepEqual(resolveLimit(30, "delivery", undefined, {}), { minutes: 30, because: null });
});

test("an above-ground tank gets the longer delivery limit; below ground keeps the company number", () => {
  const list = [ex({ applies_to: "delivery", kind: "ground", ground_type: "agt", limit_minutes: 45 })];
  assert.equal(resolveLimit(30, "delivery", list, { grounds: ["agt"] }).minutes, 45);
  assert.equal(resolveLimit(30, "delivery", list, { grounds: ["bgt"] }).minutes, 30);
});

test("a split into below and above ground takes the longer limit", () => {
  const list = [ex({ applies_to: "delivery", kind: "ground", ground_type: "agt", limit_minutes: 45 })];
  assert.equal(resolveLimit(30, "delivery", list, { grounds: ["bgt", "agt"] }).minutes, 45);
});

test("the longest of several matches wins, and an exception never lowers the limit", () => {
  const list = [
    ex({ applies_to: "delivery", kind: "pump_drop", delivery_type: "pump_off", limit_minutes: 60 }),
    ex({ applies_to: "delivery", kind: "product", product_id: "def", limit_minutes: 50 }),
    ex({ applies_to: "delivery", kind: "product", product_id: "gas", limit_minutes: 10 }),
  ];
  const r = resolveLimit(30, "delivery", list, { deliveryType: "pump_off", productIds: ["def", "gas"] });
  assert.equal(r.minutes, 60);
  assert.equal(r.because?.kind, "pump_drop");
  assert.equal(resolveLimit(30, "delivery", list, { productIds: ["gas"] }).minutes, 30);
});

test("loading and delivery exceptions stay separate; a site matches its own terminal or store", () => {
  const list = [
    ex({ applies_to: "loading", kind: "site", terminal_id: "T1", limit_minutes: 75 }),
    ex({ applies_to: "delivery", kind: "site", location_id: "L1", limit_minutes: 55 }),
  ];
  assert.equal(resolveLimit(30, "loading", list, { terminalId: "T1", locationId: "L1" }).minutes, 75);
  assert.equal(resolveLimit(30, "loading", list, { terminalId: "T2" }).minutes, 30);
  assert.equal(resolveLimit(30, "delivery", list, { terminalId: "T1", locationId: "L1" }).minutes, 55);
});
