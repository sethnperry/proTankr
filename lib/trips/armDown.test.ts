import { test } from "node:test";
import assert from "node:assert/strict";
import { armDownKey, armDownMatters, armDownText, armNote, laneProblem, normLane, parseArmNote } from "./armDown.ts";

test("the lane is just the number", () => {
  assert.equal(normLane("4"), "4");
  assert.equal(normLane(" 04 "), "4");
  assert.equal(normLane("Lane 12"), "12");
  assert.equal(normLane(""), null);
  assert.equal(normLane("abc"), null);
  assert.equal(normLane("1234"), null, "no terminal has that many lanes");
  assert.equal(laneProblem(""), "Enter the lane number (digits only).");
  assert.equal(laneProblem("7"), null);
});

test("lane and products ride in the delay note and come back out", () => {
  const n = armNote("4", ["p1", "p2", "p1"]);
  assert.equal(n, "arm:4:p1,p2");
  assert.deepEqual(parseArmNote(n), { lane: "4", productIds: ["p1", "p2"] });
  assert.deepEqual(parseArmNote("Lane 4"), { lane: "4", productIds: [] }, "a saved note still reads");
  assert.equal(parseArmNote("arm::p1"), null, "a note with no lane isn't one");
  assert.equal(parseArmNote("Waiting on the gate"), null);
});

test("the alert reads as one line", () => {
  assert.equal(armDownText({ lane: "4", productName: "ULSD" }), "Arm down · Lane 4 · ULSD");
  assert.equal(armDownText({ lane: "4", productName: "ULSD", rackName: "North Rack" }), "Arm down · Lane 4 · ULSD · North Rack");
});

test("another rack or another product doesn't matter to you", () => {
  const r = { rack_id: "north", product_id: "diesel" };
  assert.equal(armDownMatters(r, { rackId: "north", products: new Set(["diesel", "reg"]) }), true);
  assert.equal(armDownMatters(r, { rackId: "south", products: null }), false, "other rack");
  assert.equal(armDownMatters(r, { rackId: "north", products: new Set(["reg"]) }), false, "loading regular, the arm is diesel");
  assert.equal(armDownMatters(r, { rackId: null, products: new Set() }), true, "no rack and no plan yet: show it");
  assert.equal(armDownMatters(r, { rackId: "north", products: "all" }), true);
  assert.equal(armDownMatters({ rack_id: null, product_id: "diesel" }, { rackId: "south", products: null }), true, "a report with no rack applies to the whole terminal");
});

test("two lanes down at once are two alerts; the same lane twice is one", () => {
  const a = { rack_id: "n", product_id: "d", lane: "3" }, b = { rack_id: "n", product_id: "d", lane: "5" };
  assert.notEqual(armDownKey(a), armDownKey(b));
  assert.equal(armDownKey(a), armDownKey({ ...a }));
});
