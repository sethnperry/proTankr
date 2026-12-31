// lib/trips/ptd.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPtd } from "./ptd.ts";
import type { TripCompartmentLoadRow, TripRow } from "./types.ts";

const trip: TripRow = {
  trip_id: "aaaaaaaa-0000-0000-0000-000000000000", company_id: "co", truck_id: null, trailer_id: null,
  driver_id: "u1", created_by: "u1", status: "complete", shipper: "Ship", customer: "Cust",
  begin_miles: 1000, end_miles: 1123.4, entered_late: false, notes: null,
  started_at: "2026-10-10T10:00:00Z", completed_at: "2026-10-10T15:00:00Z",
};
const cl = (o: Partial<TripCompartmentLoadRow>): TripCompartmentLoadRow => ({
  compartment_load_id: String(o.comp_number), trip_id: trip.trip_id, pickup_id: "p1", order_id: null,
  delivery_id: "d1", comp_number: 1, product_id: "diesel", supplier: "Sup", bol_number: "B1",
  gross_gallons: 1000, net_gallons: 990, net_calculated_gallons: 990, temp_f: 80, api: 35,
  tank_number: "1", disposition: "delivered", winterized: null, additive_amount: null, bio_blend: null,
  loading_driver_id: "u1", ...o,
});

test("billing rolls up net per product per order; retained excluded; flags only validated", () => {
  const ptd = buildPtd(
    {
      trip,
      orders: [
        { order_id: "o1", trip_id: trip.trip_id, order_number: "100", shipper: null, customer: null, is_primary: true },
        { order_id: "o2", trip_id: trip.trip_id, order_number: "200", shipper: null, customer: null, is_primary: false },
      ],
      pickups: [{ pickup_id: "p1", trip_id: trip.trip_id, seq: 1, pickup_type: "terminal", terminal_id: null, rack_id: null,
        name: "Rack", city: "Tampa", state: "FL", odometer: null, arrived_at: "2026-10-10T10:00:00Z",
        begin_at: "2026-10-10T10:45:00Z", left_at: "2026-10-10T11:00:00Z", delay_reason_id: "r1", delay_note: null, load_id: null }],
      deliveries: [{ delivery_id: "d1", trip_id: trip.trip_id, seq: 1, location_id: null, one_off_name: "Store",
        one_off_address: null, delivery_type: "pump_off", status: "complete", arrived_at: null, begin_at: null, left_at: null,
        delay_reason_id: null, delay_note: null, delivering_driver_id: "u1", driver_signed_at: null, consignee_name: null, consignee_signature: null }],
      compLoads: [
        cl({ comp_number: 1, order_id: null }),
        cl({ comp_number: 2, order_id: null, net_gallons: 1000 }),
        cl({ comp_number: 3, order_id: "o2", product_id: "gas" }),
        cl({ comp_number: 4, disposition: "retained" }),
        cl({ comp_number: 5, disposition: "cancelled" }),
      ],
      tanks: [], events: [],
    },
    {
      product: (id) => (id === "gas" ? "Gas" : "Diesel"),
      delivery: (d) => d.one_off_name ?? "",
      driver: () => "Seth",
      delayReason: (id) => (id ? "Line at rack" : null),
      validated: new Set(["diesel"]),
    },
  );
  assert.equal(ptd.code, "PT-AAAAAAAA");
  assert.deepEqual(ptd.orderNumbers, ["100", "200"]);
  assert.equal(ptd.totalMiles, 123.4);
  assert.deepEqual(ptd.billing, [
    { order: "100", product: "Diesel", net: 1990 },
    { order: "200", product: "Gas", net: 990 },
  ]);
  assert.equal(ptd.compartments.length, 4);
  assert.equal(ptd.compartments[1].flag, "net edited from calculated (990 → 1,000)");
  assert.equal(ptd.pickups[0].delayMinutes, 45);
  assert.equal(ptd.pickups[0].delayReason, "Line at rack");
  assert.equal(ptd.deliveries[0].timeLabel, "Pump Time");
});

test("rack hop: the no-load rack shows its reason and counts toward the loading time", () => {
  const base = { trip_id: trip.trip_id, pickup_type: "terminal" as const, terminal_id: null, rack_id: null, city: "Tampa", state: "FL",
    odometer: null, delay_reason_id: null, delay_note: null, load_id: null };
  const ptd = buildPtd(
    {
      trip: { ...trip, started_at: "2026-10-10T09:30:00Z" },
      orders: [],
      pickups: [
        { ...base, pickup_id: "p0", seq: 1, name: "Marathon", arrived_at: "2026-10-10T09:50:00Z", begin_at: null,
          left_at: "2026-10-10T10:20:00Z", outcome: "no_load", no_load_reason: "long_line", no_load_note: null },
        { ...base, pickup_id: "p1", seq: 2, name: "Citgo", arrived_at: "2026-10-10T10:35:00Z", begin_at: "2026-10-10T10:45:00Z",
          left_at: "2026-10-10T11:00:00Z", outcome: "loaded", delay_code: "terminal_issue" },
      ],
      deliveries: [], compLoads: [cl({ comp_number: 1 })], tanks: [], events: [],
    },
    { product: () => "Diesel", delivery: () => "", driver: () => "Seth", delayReason: () => null },
  );
  assert.equal(ptd.pickups.length, 2);
  assert.equal(ptd.pickups[0].noLoad, true);
  assert.equal(ptd.pickups[0].noLoadReason, "Long Line");
  assert.equal(ptd.pickups[1].delayReason, "Terminal Issue");
  assert.equal(ptd.time.travelToRack, 20);
  assert.equal(ptd.time.loadingSpan, 70);
  assert.equal(ptd.time.racksTried, 2);
});

test("a partial drop is printed at its stop and the BOL gross/net include what was dropped earlier", () => {
  const ptd = buildPtd(
    {
      trip,
      orders: [{ order_id: "o1", trip_id: trip.trip_id, order_number: "100", shipper: null, customer: null, is_primary: true }],
      pickups: [],
      deliveries: [
        { delivery_id: "d1", trip_id: trip.trip_id, seq: 1, location_id: null, one_off_name: "Store 1", one_off_address: null, delivery_type: "drop", status: "complete", arrived_at: null, begin_at: null, left_at: null, delay_reason_id: null, delay_note: null, delivering_driver_id: "u1", driver_signed_at: null, consignee_name: null, consignee_signature: null },
        { delivery_id: "d2", trip_id: trip.trip_id, seq: 2, location_id: null, one_off_name: "Store 2", one_off_address: null, delivery_type: "drop", status: "complete", arrived_at: null, begin_at: null, left_at: null, delay_reason_id: null, delay_note: null, delivering_driver_id: "u1", driver_signed_at: null, consignee_name: null, consignee_signature: null },
      ],
      // 4000 loaded, 2000 dropped at Store 1, so the row now holds the 2000 delivered at Store 2.
      compLoads: [cl({ comp_number: 1, compartment_load_id: "c1", delivery_id: "d2", gross_gallons: 2000, net_gallons: 1980, net_calculated_gallons: 1980, tank_number: "9" })],
      tanks: [],
      events: [{ event_id: "e1", trip_id: trip.trip_id, event_type: "partial_drop", occurred_at: "2026-10-10T12:00:00Z", actor_id: "u1", pickup_id: null, delivery_id: "d1",
        payload: { compartment_load_id: "c1", comp_number: 1, product_id: "diesel", tank_number: "3", gallons: 2000, estimated: false, meter_start: 100, meter_end: 2100, remaining: 2000, net_equiv: 1980 } }],
    } as any,
    { product: () => "Diesel", delivery: (d: any) => d.one_off_name ?? "", driver: () => "Seth", delayReason: () => null, validated: new Set() } as any,
  );
  assert.equal(ptd.compartments[0].gross, 4000);
  assert.equal(ptd.compartments[0].net, 3960);
  const first = ptd.deliveries[0];
  assert.deepEqual(first.compartments, [1]);
  assert.equal(first.drops[0].gallons, 2000);
  assert.match(String(first.drops[0].partial), /metered 100 to 2,100/);
  assert.match(String(first.drops[0].partial), /2,000 gal left aboard/);
});

test("each stop names the pickups its product was loaded at, so the right loading driver signs", () => {
  const ptd = buildPtd(
    {
      trip,
      orders: [],
      pickups: [
        { pickup_id: "p1", trip_id: trip.trip_id, seq: 1, pickup_type: "terminal", terminal_id: null, rack_id: null, name: "A", city: null, state: null, odometer: null, arrived_at: "2026-10-10T10:00:00Z", begin_at: null, left_at: "2026-10-10T11:00:00Z", delay_reason_id: null, delay_note: null, load_id: null },
        { pickup_id: "p2", trip_id: trip.trip_id, seq: 2, pickup_type: "terminal", terminal_id: null, rack_id: null, name: "B", city: null, state: null, odometer: null, arrived_at: "2026-10-10T12:00:00Z", begin_at: null, left_at: "2026-10-10T13:00:00Z", delay_reason_id: null, delay_note: null, load_id: null },
      ],
      deliveries: [
        { delivery_id: "d1", trip_id: trip.trip_id, seq: 1, location_id: null, one_off_name: "S1", one_off_address: null, delivery_type: "drop", status: "complete", arrived_at: null, begin_at: null, left_at: null, delay_reason_id: null, delay_note: null, delivering_driver_id: "u1", driver_signed_at: null, consignee_name: null, consignee_signature: null },
        { delivery_id: "d2", trip_id: trip.trip_id, seq: 2, location_id: null, one_off_name: "S2", one_off_address: null, delivery_type: "drop", status: "complete", arrived_at: null, begin_at: null, left_at: null, delay_reason_id: null, delay_note: null, delivering_driver_id: "u2", driver_signed_at: null, consignee_name: null, consignee_signature: null },
      ],
      compLoads: [cl({ comp_number: 1, pickup_id: "p1", delivery_id: "d1" }), cl({ comp_number: 2, pickup_id: "p2", delivery_id: "d2" })],
      tanks: [], events: [],
    },
    { product: () => "Diesel", delivery: (d) => d.one_off_name ?? "", driver: (id) => id ?? "", delayReason: () => null, validated: new Set() },
  );
  assert.deepEqual(ptd.deliveries.map((d) => d.loadingPickupIds), [["p1"], ["p2"]]);
});

import { driverStints } from "./ptd.ts";
test("driver stints: oldest first, miles only where both ends are known", () => {
  const st = (id: string, d: string, at: string, end: string | null, o: object = {}) => ({ stint_id: id, trip_id: "t", driver_id: d, truck_id: null, trailer_id: null, started_at: at, ended_at: end, start_reason: null, end_reason: null, start_odometer: null, end_odometer: null, ...o });
  const lines = driverStints([st("2", "u2", "2026-10-11T08:00:00Z", "2026-10-11T12:00:00Z"), st("1", "u1", "2026-10-10T08:00:00Z", "2026-10-10T18:00:00Z", { end_odometer: 1200 })],
    { begin_miles: 1000, end_miles: 1500, status: "complete" }, (id) => id ?? "");
  assert.deepEqual(lines.map((l) => l.name), ["u1", "u2"]);
  assert.equal(lines[0].miles, 200, "first stint starts at the trip's begin miles");
  assert.equal(lines[1].miles, null, "second stint has no starting odometer recorded");
  assert.equal(lines[1].endOdometer, 1500, "the last stint ends at the trip's end miles");
  assert.deepEqual(driverStints([], { begin_miles: 1, end_miles: 2, status: "complete" }, () => ""), []);
});

test("a rack the driver has arrived at is on the document before they load or leave, and a running delay shows as still running", async () => {
  const { buildTimeline } = await import("./ptdTimeline.ts");
  const ptd = buildPtd(
    {
      trip: { ...trip, status: "loading", completed_at: null },
      orders: [],
      pickups: [{ pickup_id: "p1", trip_id: trip.trip_id, seq: 1, pickup_type: "terminal", terminal_id: null, rack_id: null,
        name: "Buckeye South", city: "Tampa", state: "FL", odometer: null, arrived_at: "2026-10-10T11:00:00Z",
        begin_at: null, left_at: null, load_id: null } as any],
      deliveries: [], compLoads: [], tanks: [], events: [],
      ongoingDelay: { tripId: trip.trip_id, leg: "at_rack", code: "long_line", note: null, startedAt: "2026-10-10T11:02:00Z", pickupId: "p1", deliveryId: null },
      nowMs: Date.parse("2026-10-10T11:26:00Z"),
    },
    { product: () => "P", delivery: () => "D", driver: () => "Driver", delayReason: () => null },
  );
  const t = buildTimeline(ptd);
  assert.ok(t.some((e) => e.text === "Arrived at Buckeye South · Tampa, FL"));
  const d = t.find((e) => e.kind === "delay")!;
  assert.match(d.detail ?? "", /24 min so far .* still running/);
});

test("a running delay on another trip is not shown", () => {
  const ptd = buildPtd(
    { trip, orders: [], pickups: [], deliveries: [], compLoads: [], tanks: [], events: [],
      ongoingDelay: { tripId: "someone-else", leg: "at_rack", code: "long_line", note: null, startedAt: "2026-10-10T11:02:00Z", pickupId: null, deliveryId: null }, nowMs: Date.parse("2026-10-10T11:26:00Z") },
    { product: () => "P", delivery: () => "D", driver: () => "Driver", delayReason: () => null },
  );
  assert.equal(ptd.delays.length, 0);
});

test("a delay saved as it started shows as running for everyone, and its end closes it", async () => {
  const { ongoingDelays, DELAY_START_EVENT, DELAY_EVENT } = await import("./delays.ts");
  const startedAt = "2026-10-10T11:02:00Z";
  const ev = (o: any) => ({ trip_id: trip.trip_id, occurred_at: startedAt, actor_id: "u1", pickup_id: "p1", delivery_id: null, ...o });
  const start = ev({ event_id: "s1", event_type: DELAY_START_EVENT, payload: { leg: "at_rack", code: "long_line", label: "Long Line", note: null, started_at: startedAt } });
  const now = Date.parse("2026-10-10T11:26:00Z");
  assert.equal(ongoingDelays([start] as any, "loading", now)[0]?.minutes, 24);
  // Closed by its end event, whether it names the start event or (an older end) matches by start time and reason.
  const endA = ev({ event_id: "e1", event_type: DELAY_EVENT, payload: { code: "long_line", started_at: startedAt, ended_at: "2026-10-10T11:30:00Z", minutes: 28, start_event_id: "s1" } });
  const endB = ev({ event_id: "e2", event_type: DELAY_EVENT, payload: { code: "long_line", started_at: startedAt, ended_at: "2026-10-10T11:30:00Z", minutes: 28 } });
  assert.equal(ongoingDelays([start, endA] as any, "loading", now).length, 0);
  assert.equal(ongoingDelays([start, endB] as any, "loading", now).length, 0);
  // Not on a finished trip, and not forever.
  assert.equal(ongoingDelays([start] as any, "complete", now).length, 0);
  assert.equal(ongoingDelays([start] as any, "loading", now + 13 * 3600_000).length, 0);
});

test("the document shows the saved running delay once, even when the phone also has it", () => {
  const startedAt = "2026-10-10T11:02:00Z";
  const ptd = buildPtd(
    { trip: { ...trip, status: "loading", completed_at: null }, orders: [], pickups: [], deliveries: [], compLoads: [], tanks: [],
      events: [{ event_id: "s1", trip_id: trip.trip_id, event_type: "delay_started", occurred_at: startedAt, actor_id: "u1", pickup_id: null, delivery_id: null, payload: { leg: "at_rack", code: "long_line", label: "Long Line", started_at: startedAt } } as any],
      ongoingDelay: { tripId: trip.trip_id, leg: "at_rack", code: "long_line", note: null, startedAt, pickupId: null, deliveryId: null, startEventId: "s1" },
      nowMs: Date.parse("2026-10-10T11:26:00Z") },
    { product: () => "P", delivery: () => "D", driver: () => "Driver", delayReason: () => null },
  );
  assert.equal(ptd.delays.length, 1);
});

test("each pickup lists the supplier it loaded from; a rack with no load lists none", () => {
  const base = { trip_id: trip.trip_id, pickup_type: "terminal" as const, terminal_id: null, rack_id: null, city: "Tampa", state: "FL",
    odometer: null, delay_reason_id: null, delay_note: null, load_id: null };
  const ptd = buildPtd(
    {
      trip,
      orders: [],
      pickups: [
        { ...base, pickup_id: "p0", seq: 1, name: "Marathon", arrived_at: "2026-10-10T09:50:00Z", begin_at: null, left_at: "2026-10-10T10:20:00Z", outcome: "no_load", no_load_reason: "long_line", no_load_note: null },
        { ...base, pickup_id: "p1", seq: 2, name: "Citgo", arrived_at: "2026-10-10T10:35:00Z", begin_at: "2026-10-10T10:45:00Z", left_at: "2026-10-10T11:00:00Z", outcome: "loaded" },
      ],
      deliveries: [],
      compLoads: [cl({ comp_number: 1, supplier: "Atlas - MO" }), cl({ comp_number: 2, supplier: "Atlas - MO" }), cl({ comp_number: 3, supplier: "Motiva", compartment_load_id: "3" }), cl({ comp_number: 4, supplier: null, compartment_load_id: "4" })],
      tanks: [], events: [],
    },
    { product: () => "Diesel", delivery: () => "", driver: () => "Seth", delayReason: () => null },
  );
  assert.deepEqual(ptd.pickups[0].suppliers, []);
  assert.deepEqual(ptd.pickups[1].suppliers, ["Atlas - MO", "Motiva"]);
});
