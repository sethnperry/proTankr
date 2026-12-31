import test from "node:test";
import assert from "node:assert/strict";
import { buildTimeAverages } from "./timeAverages.ts";
import type { TimeException } from "./timeLimits.ts";

const T0 = Date.parse("2026-12-01T12:00:00Z");
const at = (m: number) => new Date(T0 + m * 60_000).toISOString();
const del = (id: string, mins: number, o: Partial<{ location_id: string; delivery_type: string }> = {}) =>
  ({ delivery_id: id, location_id: o.location_id ?? "L1", delivery_type: o.delivery_type ?? "drop", arrived_at: at(0), left_at: at(mins) });

test("company average needs three stops; fewer says nothing", () => {
  const a = buildTimeAverages({ pickups: [], deliveries: [del("a", 20), del("b", 30)], comps: [], tanks: [] });
  assert.equal(a.delivery(null), null);
  const b = buildTimeAverages({ pickups: [], deliveries: [del("a", 20), del("b", 30), del("c", 40)], comps: [], tanks: [] });
  assert.equal(b.delivery(null), 30);
});

test("pump off and above-ground averages use only matching stops", () => {
  const exPump: TimeException = { exception_id: "1", applies_to: "delivery", kind: "pump_drop", delivery_type: "pump_off", limit_minutes: 60 };
  const exAgt: TimeException = { exception_id: "2", applies_to: "delivery", kind: "ground", ground_type: "agt", limit_minutes: 45 };
  const deliveries = [del("a", 20), del("b", 50, { delivery_type: "pump_off" }), del("c", 60, { delivery_type: "pump_off" }), del("d", 70, { delivery_type: "pump_off" }), del("e", 40), del("f", 50)];
  const comps = [
    { pickup_id: null, delivery_id: "a", product_id: "p", tank_number: "1" },
    { pickup_id: null, delivery_id: "e", product_id: "p", tank_number: "2" },
    { pickup_id: null, delivery_id: "f", product_id: "p", tank_number: "2" },
    { pickup_id: null, delivery_id: "b", product_id: "p", tank_number: "2" },
  ];
  const a = buildTimeAverages({ pickups: [], deliveries, comps, tanks: [{ location_id: "L1", tank_number: "2", ground_type: "agt" }, { location_id: "L1", tank_number: "1", ground_type: "bgt" }] });
  assert.equal(a.delivery(exPump), 60);
  assert.equal(a.delivery(exAgt), 47); // deliveries b, e, f: (50 + 40 + 50) / 3 = 46.7
});

test("a rack that loaded nothing, and a forgotten tap, don't count as loading time", () => {
  const p = (id: string, mins: number, outcome = "loaded") => ({ pickup_id: id, terminal_id: "T", arrived_at: at(0), left_at: at(mins), outcome });
  const a = buildTimeAverages({ pickups: [p("a", 20), p("b", 30), p("c", 40), p("d", 200, "no_load"), p("e", 900)], deliveries: [], comps: [], tanks: [] });
  assert.equal(a.loading(null), 30);
});
