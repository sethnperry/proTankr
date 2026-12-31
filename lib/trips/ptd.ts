// lib/trips/ptd.ts
//
// The Product Transfer Document (docs/trip-workflow-design.md §13), built
// from a trip's rows. Pure: the page supplies names and renders.

import { partialsOf } from "./partialDrops.ts";
import { ptdCode } from "./code39.ts";
import { delayMinutes, parkRecords } from "./tripFlow.ts";
import { loggedDelays, ongoingAsLogged, ongoingDelays, type RunningDelay } from "./delays.ts";
import { editedNetFlag } from "./netGallons.ts";
import { billingTime } from "./billingTime.ts";
import { noLoadReasonLabel, terminalIssueLabel } from "./terminalIssues.ts";

// "Out of Allocation (note)", or just the note when the reason is Other.
function noLoadText(reason: string | null | undefined, note: string | null | undefined): string {
  const label = noLoadReasonLabel(reason);
  if (!label || reason === "other") return note || "Other";
  return note ? `${label} (${note})` : label;
}
import { cancelReasonLabel } from "./cancelReasons.ts";
import { tripMiles, truckChanges } from "./truckChange.ts";
import { transferRecords } from "./transfer.ts";
import { trailerRecords, type TrailerRecord } from "./trailerEvents.ts";
import { additiveLabel, deliveryDetailsFor, issueLabel } from "./deliveryDetails.ts";
import type {
  TripCompartmentLoadRow,
  TripDeliveryRow,
  TripDeliveryTankRow,
  TripDriverStintRow,
  TripEventRow,
  TripOrderRow,
  TripPickupRow,
  TripRow,
} from "./types.ts";

export type PtdNames = {
  product: (id: string | null) => string;
  delivery: (d: TripDeliveryRow) => string;
  driver: (id: string | null) => string;
  delayReason: (id: string | null) => string | null;
  validated?: ReadonlySet<string>;
};

export type PtdInput = {
  trip: TripRow;
  orders: TripOrderRow[];
  pickups: TripPickupRow[];
  deliveries: TripDeliveryRow[];
  compLoads: TripCompartmentLoadRow[];
  tanks: TripDeliveryTankRow[];
  events: TripEventRow[];
  /** Who held the trip and when (trip_driver_stints). Absent on trips from before stints existed. */
  stints?: TripDriverStintRow[];
  /** Shift answers "still working" while the ELD showed off duty, from the driver's shift events. */
  shiftEvents?: { event_type: string; occurred_at: string; payload: Record<string, unknown> }[];
  /** The driver's fuel stops during the trip (company-wide readable), for the timeline. */
  fuelStops?: FuelStopInput[];
  /** A delay still running on the driver's phone: it is on the document now, not only once it ends. */
  ongoingDelay?: RunningDelay | null;
  nowMs?: number;
};

export type FuelStopInput = { started_at: string; finished_at: string | null; completed_at: string | null; status: string; store_name: string | null; store_number: string | null; city: string | null; state: string | null; diesel_gallons: number | string | null; odometer: number | string | null; pay_kind: string | null;
  /** The payment method's own name (QuikQ, a company account), resolved by the caller. */ method_name?: string | null; pump_number?: string | null; products?: string | null; attempts?: unknown[] | null; def_gallons?: number | string | null };
export type FuelStopRecord = { at: string; endedAt: string | null; place: string; gallons: number | null; defGallons: number | null; odometer: number | null; open: boolean; method: string | null; pump: string | null; def: boolean; failedTries: number };
const PAY_LABEL: Record<string, string> = { rfid: "RFID", company_account: "Company account", fuel_card: "Company card", personal_card: "Personal card", cash: "Cash" };

export type PtdStop = {
  name: string;
  arrivedAt: string | null;
  beginAt: string | null;
  leftAt: string | null;
  delayMinutes: number | null;
  delayReason: string | null;
  delayNote: string | null;
};

const num = (x: unknown): number | null => {
  if (x == null || x === "") return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};
const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

export function buildPtd(input: PtdInput, names: PtdNames) {
  const { trip } = input;
  const orderById = new Map(input.orders.map((o) => [o.order_id, o]));
  const primary = input.orders.find((o) => o.is_primary) ?? null;
  const orderNumbers = [
    ...(primary?.order_number ? [primary.order_number] : []),
    ...input.orders.filter((o) => !o.is_primary && o.order_number).map((o) => o.order_number!),
  ];
  const loads = input.compLoads
    .filter((c) => c.disposition !== "cancelled")
    .sort((a, b) => a.comp_number - b.comp_number);
  const orderNo = (id: string | null) => (id ? orderById.get(id)?.order_number ?? null : primary?.order_number ?? null);
  const deliveryById = new Map(input.deliveries.map((d) => [d.delivery_id, d]));

  // Parts of a compartment dropped at earlier stops: added back, so the BOL gross and net stay as loaded.
  const partialDrops = partialsOf(input.events);
  const droppedGross = new Map<string, number>(), droppedNet = new Map<string, number>();
  for (const p of partialDrops) {
    droppedGross.set(p.compartment_load_id, (droppedGross.get(p.compartment_load_id) ?? 0) + p.gallons);
    if (p.net_equiv != null) droppedNet.set(p.compartment_load_id, (droppedNet.get(p.compartment_load_id) ?? 0) + p.net_equiv);
  }
  const compartments = loads.map((c) => ({
    comp: c.comp_number,
    product: names.product(c.product_id),
    order: orderNo(c.order_id),
    bol: c.bol_number,
    supplier: c.supplier,
    gross: num(c.gross_gallons) == null ? null : num(c.gross_gallons)! + (droppedGross.get(c.compartment_load_id) ?? 0),
    net: num(c.net_gallons) == null ? null : num(c.net_gallons)! + (droppedNet.get(c.compartment_load_id) ?? 0),
    temp: num(c.temp_f),
    api: num(c.api),
    tank: c.tank_number,
    delivery: c.delivery_id && deliveryById.get(c.delivery_id) ? names.delivery(deliveryById.get(c.delivery_id)!) : null,
    disposition: c.disposition,
    flag: editedNetFlag({
      productId: c.product_id, netGallons: num(c.net_gallons), calculatedGallons: num(c.net_calculated_gallons),
      validated: names.validated,
    }),
  }));

  // Per product line: product + BOL + supplier.
  const productLines = new Map<string, { product: string; bol: string | null; supplier: string | null; gross: number; net: number; flags: string[] }>();
  for (const c of compartments) {
    const key = `${c.product}|${c.bol ?? ""}|${c.supplier ?? ""}`;
    const line = productLines.get(key) ?? { product: c.product, bol: c.bol, supplier: c.supplier, gross: 0, net: 0, flags: [] };
    line.gross += c.gross ?? 0;
    line.net += c.net ?? 0;
    if (c.flag) line.flags.push(`C${c.comp}: ${c.flag}`);
    productLines.set(key, line);
  }

  // Billing rollup: net per product per order number (§2).
  const billing = new Map<string, { order: string | null; product: string; net: number }>();
  for (const c of compartments) {
    if (c.disposition === "retained") continue;
    const key = `${c.order ?? ""}|${c.product}`;
    const b = billing.get(key) ?? { order: c.order, product: c.product, net: 0 };
    b.net += c.net ?? 0;
    billing.set(key, b);
  }

  const stop = (s: TripPickupRow | TripDeliveryRow, name: string): PtdStop => ({
    name,
    arrivedAt: s.arrived_at,
    beginAt: s.begin_at,
    leftAt: s.left_at,
    delayMinutes: delayMinutes(s.arrived_at, s.begin_at),
    delayReason: ("delay_code" in s && terminalIssueLabel(s.delay_code)) || names.delayReason(s.delay_reason_id),
    delayNote: s.delay_note,
  });

  const pickups = [...input.pickups]
    .sort((a, b) => a.seq - b.seq)
    // A rack the driver has arrived at is on the document as it happens, not only once they have left or loaded.
    .filter((p) => p.arrived_at || p.left_at || loads.some((c) => c.pickup_id === p.pickup_id))
    .map((p) => ({
      pickupId: p.pickup_id,
      ...stop(p, [p.name, [p.city, p.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "Pickup"),
      odometer: num(p.odometer),
      noLoad: p.outcome === "no_load",
      noLoadReason: p.outcome === "no_load"
        ? noLoadText(p.no_load_reason, p.no_load_note)
        : null,
      supplierSwitches: supplierSwitches(input.events, p.pickup_id),
      // Who it was loaded from at this rack (one name, or several on a split load), shown beside the rack.
      suppliers: [...new Set(loads.filter((c) => c.pickup_id === p.pickup_id).map((c) => (c.supplier ?? "").trim()).filter(Boolean))],
    }));

  // What went where at one delivery: each compartment to its tank, with that
  // tank's Veeder-Root before/after. Tanks read but not matched to a
  // compartment are listed after.
  const deliveryDrops = (d: TripDeliveryRow) => {
    const tanks = input.tanks
      .filter((t) => t.delivery_id === d.delivery_id)
      .sort((a, b) => a.tank_number.localeCompare(b.tank_number, undefined, { numeric: true }))
      .map((t) => ({
        tank: t.tank_number,
        product: t.product_id ? names.product(t.product_id) : null,
        before: num(t.before_reading),
        after: num(t.after_reading),
        water: num(t.water_reading),
        unit: t.reading_unit ?? "gallons",
      }));
    const here = compartments.filter((c) => loads.find((l) => l.comp_number === c.comp)?.delivery_id === d.delivery_id);
    const used = new Set<string>();
    const splits = deliveryDetailsFor(input.events, d.delivery_id)?.splits ?? [];
    const bioOf = (comp: number) => {
      const b = Number(input.compLoads.find((l) => l.comp_number === comp && l.delivery_id === d.delivery_id)?.bio_gallons);
      return Number.isFinite(b) && b > 0 ? b : null;
    };
    const drops = here.flatMap((c) => {
      const sp = splits.filter((x) => x.comp === c.comp);
      if (sp.length > 1) {
        return sp.map((x, si) => {
          const t = tanks.find((y) => y.tank === x.tank) ?? null;
          if (t) used.add(t.tank);
          return { into: t?.product && t.product !== c.product ? t.product : null, bio: si === 0 ? bioOf(c.comp) : null, comp: c.comp, product: c.product, net: c.net, partial: null as string | null, tank: x.tank, gallons: x.gallons as number | null, before: t?.before ?? null, after: t?.after ?? null, water: t?.water ?? null, unit: t?.unit ?? "gallons" };
        });
      }
      const t = c.tank ? tanks.find((x) => x.tank === c.tank) ?? null : null;
      if (t) used.add(t.tank);
      return [{ into: t?.product && t.product !== c.product ? t.product : null, bio: bioOf(c.comp), comp: c.comp, product: c.product, net: c.net, partial: null as string | null, tank: c.tank, gallons: null as number | null, before: t?.before ?? null, after: t?.after ?? null, water: t?.water ?? null, unit: t?.unit ?? "gallons" }];
    });
    // Parts of a compartment dropped here while the rest stayed aboard.
    const partialsHere = partialDrops.filter((p) => p.delivery_id === d.delivery_id);
    const partialLines = partialsHere.map((p) => {
      const t = p.tank_number ? tanks.find((x) => x.tank === p.tank_number) ?? null : null;
      if (t) used.add(t.tank);
      const how = p.meter_start != null && p.meter_end != null ? `metered ${p.meter_start.toLocaleString("en-US")} to ${p.meter_end.toLocaleString("en-US")}` : "estimated";
      return { into: null as string | null, bio: null as number | null, comp: p.comp_number, product: names.product(p.product_id), net: p.net_equiv, partial: `Partial drop, ${how}. ${Math.round(p.remaining).toLocaleString("en-US")} gal left aboard.` as string | null, tank: p.tank_number, gallons: p.gallons as number | null, before: t?.before ?? null, after: t?.after ?? null, water: t?.water ?? null, unit: t?.unit ?? "gallons" };
    });
    return { compartments: [...here.map((c) => c.comp), ...partialsHere.map((p) => p.comp_number)], drops: [...drops, ...partialLines], tanks, otherTanks: tanks.filter((t) => !used.has(t.tank)) };
  };

  // Noted after the drop: odometer, bio blended, additives, issues.
  const deliveryNotes = (d: TripDeliveryRow) => {
    const det = deliveryDetailsFor(input.events, d.delivery_id);
    const bio = input.compLoads
      .filter((c) => c.delivery_id === d.delivery_id && (c.bio_blend || Number(c.bio_gallons) > 0))
      .sort((a, b) => a.comp_number - b.comp_number)
      .map((c) => Number(c.bio_gallons) > 0 ? `C${c.comp_number} ${Math.round(Number(c.bio_gallons)).toLocaleString("en-US")} gal` : `C${c.comp_number} ${c.bio_blend}`);
    return {
      odometer: det?.odometer ?? null,
      bioBlends: bio,
      additives: det ? [...det.additives.map(additiveLabel), ...(det.additiveNote ? [det.additiveNote] : [])] : [],
      issues: det ? [...det.issues.map(issueLabel), ...(det.issueNote ? [det.issueNote] : [])] : [],
    };
  };

  const deliveries = input.deliveries
    .filter((d) => d.status !== "cancelled")
    .sort((a, b) => a.seq - b.seq)
    .map((d) => ({
      ...stop(d, names.delivery(d)),
      deliveryType: d.delivery_type,
      timeLabel: d.delivery_type === "pump_off" ? "Pump Time" : "Delivery",
      status: d.status,
      driverId: d.delivering_driver_id,
      // The pickups this stop's product was loaded at, so the signatures can name that pickup's loading driver.
      loadingPickupIds: [...new Set(input.compLoads.filter((l) => l.delivery_id === d.delivery_id && l.pickup_id).map((l) => String(l.pickup_id)))],
      driver: d.delivering_driver_id ? names.driver(d.delivering_driver_id) : null,
      driverSignedAt: d.driver_signed_at,
      // The delivering driver's drawn signature as it was when they signed (newest signature_accepted for this stop).
      driverSignature: (input.events.filter((e) => e.event_type === "signature_accepted" && e.delivery_id === d.delivery_id && (e.payload as any)?.role === "delivering_driver" && (e.payload as any)?.signature)
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0]?.payload as any)?.signature as string | undefined ?? null,
      consigneeName: d.consignee_name,
      consigneeSignature: d.consignee_signature,
      ...deliveryDrops(d),
      ...deliveryNotes(d),
    }));

  // Loading drivers, with when they accepted (signature_accepted events).
  const loadingSigs = input.events
    .filter((e) => e.event_type === "signature_accepted" && (e.payload as any)?.role === "loading_driver")
    .map((e) => ({ driverId: e.actor_id, name: names.driver(e.actor_id), at: e.occurred_at, pickupId: e.pickup_id ?? null, signature: ((e.payload as any)?.signature as string | undefined) ?? null }));

  const time = billingTime(
    trip.started_at,
    pickups.map((p) => ({ kind: "rack" as const, name: p.name, arrivedAt: p.arrivedAt, beginAt: p.beginAt, leftAt: p.leftAt, noLoad: p.noLoad, noLoadReason: input.pickups.find((x) => x.pickup_id === p.pickupId)?.no_load_reason ?? null, noLoadNote: input.pickups.find((x) => x.pickup_id === p.pickupId)?.no_load_note ?? null, delayReason: p.delayReason ?? p.delayNote })),
    deliveries.map((d) => ({ kind: "delivery" as const, name: d.name, arrivedAt: d.arrivedAt, beginAt: d.beginAt, leftAt: d.leftAt, delayReason: d.delayReason ?? d.delayNote })),
  );

  const begin = num(trip.begin_miles), end = num(trip.end_miles);
  const changes = truckChanges(input.events);
  return {
    code: ptdCode(trip.trip_id),
    orderNumbers,
    shipper: trip.shipper,
    customer: trip.customer,
    date: trip.started_at ?? input.pickups[0]?.arrived_at ?? null,
    startedAt: trip.started_at,
    delays: (() => {
      const nowMs = input.nowMs ?? Date.now();
      const ongoing = ongoingDelays(input.events, trip.status, nowMs);
      // A delay started before it was saved as it began (older app) is still shown from the driver's phone.
      const phone = input.ongoingDelay && input.ongoingDelay.tripId === trip.trip_id && !input.ongoingDelay.startEventId
        && !ongoing.some((o) => o.startedAt === input.ongoingDelay!.startedAt) ? [ongoingAsLogged(input.ongoingDelay, nowMs)] : [];
      return [...loggedDelays(input.events), ...ongoing, ...phone].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    })(),
    offDuty: offDutyWork(input.shiftEvents ?? [], trip.started_at, trip.completed_at ?? null),
    fuelStops: fuelStopsFor(input.fuelStops ?? [], trip.started_at, trip.completed_at ?? null),
    completedAt: trip.completed_at,
    status: trip.status,
    enteredLate: trip.entered_late,
    beginMiles: begin,
    endMiles: end,
    totalMiles: tripMiles(begin, end, changes),
    truckChanges: changes,
    parks: parkRecords(input.events).map((p) => ({ ...p, parkedByName: p.parkedBy ? names.driver(p.parkedBy) : null, resumedByName: p.resumedBy ? names.driver(p.resumedBy) : null })),
    trailerEvents: trailerRecords(input.events),
    transfers: transferRecords(input.events),
    cancellation: trip.status === "cancelled"
      ? {
          at: trip.cancelled_at ?? null,
          by: trip.cancelled_by ? names.driver(trip.cancelled_by) : null,
          reasons: (trip.cancel_reasons ?? []).map(cancelReasonLabel),
          note: trip.cancel_note ?? null,
          returnedTo: trip.cancel_returned_to ?? null,
        }
      : null,
    pickups,
    deliveries,
    compartments,
    products: [...productLines.values()],
    billing: [...billing.values()],
    totals: { gross: sum(compartments.map((c) => c.gross)), net: sum(compartments.map((c) => c.net)) },
    loadingSigs,
    drivers: driverStints(input.stints ?? [], trip, names.driver),
    time,
  };
}

export type OffDutyWork = { at: string; answeredAt: string; status: string; reason: string; note: string | null };

/** Times the driver said "still working" with the ELD off duty during this trip, oldest first. */
export function offDutyWork(events: NonNullable<PtdInput["shiftEvents"]>, startedAt: string | null, completedAt: string | null): OffDutyWork[] {
  const from = startedAt ? Date.parse(startedAt) : -Infinity;
  const to = completedAt ? Date.parse(completedAt) : Infinity;
  return events
    .filter((e) => e.event_type === "shift_idle_response" && e.payload?.off_duty === true)
    .map((e) => {
      const p = e.payload as { eld_status?: string; eld_since?: string; reason?: string; note?: string | null };
      return { at: p.eld_since && Number.isFinite(Date.parse(p.eld_since)) ? p.eld_since : e.occurred_at, answeredAt: e.occurred_at, status: p.eld_status ?? "OFF", reason: p.reason ?? "", note: p.note ?? null };
    })
    .filter((x) => Date.parse(x.answeredAt) >= from && Date.parse(x.answeredAt) <= to)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export type Ptd = ReturnType<typeof buildPtd>;

// Supplier switches at one pickup (SupplierPanel's Switch Supplier), oldest
// first: "Atlas - MO → Sunoco · No allocation".
const SWITCH_REASON: Record<string, string> = { no_allocation: "No allocation", account: "Account didn't work", other: "Other" };
export function supplierSwitches(events: TripEventRow[], pickupId: string) {
  return events
    .filter((e) => e.event_type === "supplier_switch" && e.pickup_id === pickupId)
    .sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at))
    .map((e) => {
      const p = (e.payload ?? {}) as { from?: string; to?: string; reason?: string; note?: string | null };
      return {
        at: e.occurred_at,
        from: p.from ?? "?",
        to: p.to ?? "?",
        reason: SWITCH_REASON[p.reason ?? ""] ?? "Other",
        note: p.note ?? null,
      };
    });
}

/** The fuel stops that fall inside the trip (start to completion, or to now while it is open), oldest first. */
export function fuelStopsFor(rows: FuelStopInput[], startedAt: string | null, completedAt: string | null): FuelStopRecord[] {
  const from = startedAt ? Date.parse(startedAt) : -Infinity;
  const to = completedAt ? Date.parse(completedAt) : Infinity;
  const n = (v: number | string | null | undefined) => { const x = v == null ? NaN : Number(v); return Number.isFinite(x) ? x : null; };
  return rows
    .filter((r) => { const t = Date.parse(r.started_at); return Number.isFinite(t) && t >= from && t <= to && r.status !== "cancelled"; })
    .map((r) => {
      const store = [r.store_name, r.store_number ? `#${r.store_number}` : null].filter(Boolean).join(" ");
      const city = [r.city, r.state].filter(Boolean).join(" ");
      return {
        at: r.started_at,
        endedAt: r.finished_at ?? r.completed_at ?? null,
        place: [store, city].filter(Boolean).join(", ") || "Fuel stop",
        gallons: n(r.diesel_gallons),
        defGallons: n(r.def_gallons),
        odometer: n(r.odometer),
        open: r.status !== "complete",
        method: (r.method_name ?? "").trim() || (r.pay_kind ? PAY_LABEL[r.pay_kind] ?? null : null),
        pump: (r.pump_number ?? "").trim() || null,
        def: r.products === "diesel_def",
        failedTries: Array.isArray(r.attempts) ? r.attempts.length : 0,
      };
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export type DriverStintLine = { driverId: string; name: string; startedAt: string; endedAt: string | null; startReason: string | null; endReason: string | null; startOdometer: number | null; endOdometer: number | null; miles: number | null };
/**
 * Who held the trip, oldest first. The first stint starts at the trip's beginning miles and the last one ends at its ending
 * miles when the trip finished; the stops in between have an odometer only where one was recorded. Miles show only when both
 * ends are known. A trip with no stints (from before they existed) gives an empty list.
 */
export function driverStints(stints: TripDriverStintRow[], trip: Pick<TripRow, "begin_miles" | "end_miles" | "status">, nameOf: (id: string | null) => string): DriverStintLine[] {
  const sorted = [...stints].sort((a, b) => a.started_at.localeCompare(b.started_at));
  return sorted.map((x, i) => {
    const start = num(x.start_odometer) ?? (i === 0 ? num(trip.begin_miles) : null);
    const end = num(x.end_odometer) ?? (i === sorted.length - 1 && trip.status === "complete" ? num(trip.end_miles) : null);
    return {
      driverId: x.driver_id, name: nameOf(x.driver_id), startedAt: x.started_at, endedAt: x.ended_at, startReason: x.start_reason, endReason: x.end_reason,
      startOdometer: start, endOdometer: end, miles: start != null && end != null && end >= start ? Math.round((end - start) * 10) / 10 : null,
    };
  });
}
