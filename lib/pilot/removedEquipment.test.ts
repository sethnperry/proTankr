import test from "node:test";
import assert from "node:assert/strict";
import { removedEquipmentEmail } from "./removedEquipment.ts";

test("lists each truck and trailer with its compartments", () => {
  const m = removedEquipmentEmail("Ben Dawson", [{
    companyName: "Ben's Equipment",
    trucks: [{ name: "23057", vin: "3AKJ", plate: null, year: 2023, make: "Freightliner", model: "Cascadia" }],
    trailers: [{ name: "210207", vin: null, plate: "PC68503", year: 2021, make: "Mac", model: "MAC", compartments: [{ comp: 1, max: 5100, cap: 5050 }, { comp: 2, max: 4400, cap: 4400 }] }],
  }])!;
  assert.match(m.subject, /1 truck, 1 trailer/);
  const t = m.lines.join("\n");
  assert.match(t, /23057 · 2023 Freightliner Cascadia · VIN 3AKJ/);
  assert.match(t, /210207 · 2021 Mac MAC · Plate PC68503/);
  assert.match(t, /C1 5,100 \(cap 5,050\) · C2 4,400/);
});

test("nothing is sent when there was no equipment", () => {
  assert.equal(removedEquipmentEmail("X", [{ companyName: "", trucks: [], trailers: [] }]), null);
  assert.equal(removedEquipmentEmail("X", []), null);
});
