import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDrs, drHtml, type DrInput } from "./dr.ts";

const trip = { trip_id: "t", company_id: "co", customer: "Cust", driver_id: "u1" } as never;
const carrier = { name: "Acme Fuel", address: "1 Main", phone: null, email: null, dot: "123", mc: null };
const names = { product: (id: string | null) => (id === "gas" ? "Regular" : "Diesel"), delivery: (d: { one_off_name: string | null }) => d.one_off_name ?? "Site", driver: () => "Pat Driver" };
const ev = (code: string, leg: string, minutes: number, note: string | null = null) => ({ event_id: code + leg, trip_id: "t", event_type: "delay_logged", occurred_at: "2026-10-10T12:00:00Z", actor_id: "u1", pickup_id: null, delivery_id: "d1", payload: { leg, code, minutes, note, started_at: "2026-10-10T11:00:00Z", ended_at: "2026-10-10T12:00:00Z" } });
const input = (): DrInput => ({
  trip,
  orders: [{ order_id: "o1", trip_id: "t", order_number: "100", shipper: null, customer: "Cust", is_primary: true }, { order_id: "o2", trip_id: "t", order_number: "200", shipper: null, customer: "Cust", is_primary: false }] as never,
  deliveries: [{ delivery_id: "d1", trip_id: "t", seq: 1, location_id: null, one_off_name: "Marina", one_off_address: "5 Dock Rd", delivery_type: "drop", status: "complete", arrived_at: "2026-10-10T12:00:00Z", begin_at: "2026-10-10T12:10:00Z", left_at: "2026-10-10T12:40:00Z", delivering_driver_id: "u1", consignee_name: "Sam", consignee_signature: null, unaccounted_delay_min: 12 }] as never,
  compLoads: [
    { compartment_load_id: "c1", trip_id: "t", pickup_id: "p1", order_id: "o1", delivery_id: "d1", comp_number: 1, product_id: "d2", supplier: "SecretSupplier", bol_number: "BOL-9", gross_gallons: 1000, net_gallons: 990, temp_f: 70, api: 36, tank_number: "1", disposition: "delivered" },
    { compartment_load_id: "c2", trip_id: "t", pickup_id: "p1", order_id: "o2", delivery_id: "d1", comp_number: 2, product_id: "gas", supplier: "OtherSupplier", bol_number: "BOL-10", gross_gallons: 500, net_gallons: 495, temp_f: null, api: 58, tank_number: "Boat Lucky", disposition: "delivered" },
  ] as never,
  lines: [
    { line_id: "l1", delivery_id: "d1", trip_id: "t", order_id: "o1", compartment_load_id: "c1", product_id: "d2", gallons: 1000, tank_id: null, tank_number: "1", kind: "tank", label: null, unlisted: false, status: "fueled", note: null },
    { line_id: "l2", delivery_id: "d1", trip_id: "t", order_id: "o2", compartment_load_id: "c2", product_id: "gas", gallons: 500, tank_id: null, tank_number: "Boat Lucky", kind: "boat", label: "Lucky", unlisted: true, status: "fueled", note: null },
  ] as never,
  events: [ev("traffic", "to_drop", 15), ev("dispatch_wait", "to_drop", 30), ev("store_staff", "at_drop", 10, "internal chat"), ev("breakdown", "at_drop", 0)] as never,
});

test("one DR per delivery per order, with gallons per unit", () => {
  const drs = buildDrs(input(), names as never, carrier, "customer");
  assert.equal(drs.length, 2);
  assert.deepEqual(drs.map((d) => d.orderNumber), ["100", "200"]);
  assert.equal(drs[1].products[0].lines[0].label, "Lucky (boat)");
  assert.equal(drs[1].products[0].total, 500);
});
test("the customer copy hides the load side, internal delays and delay notes", () => {
  const html = buildDrs(input(), names as never, carrier, "customer").map((d) => drHtml(d)).join("");
  for (const secret of ["BOL-9", "BOL-10", "SecretSupplier", "OtherSupplier", "internal chat", "Waiting on dispatch", "Truck Down", "Unaccounted"]) assert.ok(!html.includes(secret), `leaked: ${secret}`);
  assert.ok(html.includes("Traffic"), "a road delay is shown");
  assert.ok(html.includes("Waiting on the store"), "a delay at their own site is shown");
  assert.ok(html.includes("not temperature corrected"));
});
test("the admin copy adds the BOL and supplier each line came from, and the unaccounted time", () => {
  const html = drHtml(buildDrs(input(), names as never, carrier, "admin")[0]);
  for (const x of ["BOL-9", "SecretSupplier", "Waiting on dispatch", "Unaccounted time: 12"]) assert.ok(html.includes(x), `missing: ${x}`);
});
test("temperature appears only when the driver entered one", () => {
  const [a, b] = buildDrs(input(), names as never, carrier, "customer");
  assert.equal(a.products[0].temp, 70);
  assert.equal(b.products[0].temp, null);
});
test("a trip from before delivery lines existed still gets a DR from its compartments", () => {
  const old = input(); old.lines = [];
  const drs = buildDrs(old, names as never, carrier, "customer");
  assert.equal(drs.length, 2);
  assert.equal(drs[0].products[0].total, 1000);
});
test("a blend of two loads is labelled as an estimate", () => {
  const i = input();
  (i.compLoads as unknown as { compartment_load_id: string }[]).push({ compartment_load_id: "c3", trip_id: "t", pickup_id: "p2", order_id: "o1", delivery_id: "d1", comp_number: 3, product_id: "d2", supplier: null, bol_number: null, gross_gallons: 1000, net_gallons: 990, temp_f: 80, api: 34, tank_number: "1", disposition: "delivered" } as never);
  const [a] = buildDrs({ ...i, lines: [] }, names as never, carrier, "customer");
  assert.equal(a.products[0].apiNote, "blended estimate");
  assert.equal(a.products[0].api, 35);
});

test("a receipt shows the consignee's and the driver's drawn signatures", async () => {
  const { drHtml } = await import("./dr.ts");
  const dr: any = { audience: "customer", carrier: {}, customer: null, site: "S", address: null, orderNumber: null, driver: "Ben", delaysEnRoute: [], delaysAtSite: [], products: [], bio: [], additives: [], issues: [], consigneeName: "Sam", consigneeSigned: true, consigneeSignature: "M 1 1 L 5 5", driverSignature: "M 2 2 L 9 9", unaccountedMin: null };
  const html = drHtml(dr);
  assert.equal((html.match(/<img /g) ?? []).length, 2);
  assert.match(html, /Consignee signature/);
  assert.match(html, /Driver signature: Ben/);
  assert.equal((drHtml({ ...dr, consigneeSignature: null, driverSignature: null }).match(/<img /g) ?? []).length, 0);
  assert.match(drHtml(dr, undefined, { consignee: "cid:sig-consignee" }), /src="cid:sig-consignee"/);
});
