// lib/trips/tripLogic.ts
//
// Trip workflow rules on top of the offline store (docs/trip-workflow-design.md
// §9, phase 2): what the driver's open trip is, what the next step is, what
// Start Load writes, and how a Planner load attaches to the trip.
//
// Pure: takes a store-like object (put/list) and never touches React or
// Supabase, so it runs under node's test runner.

import type { TripStore } from "./tripStore.ts";
import type {
  DeliveryType,
  TripDeliveryRow,
  TripEventRow,
  TripOrderRow,
  TripPickupRow,
  TripRow,
} from "./types.ts";

export type TripStoreLike = Pick<TripStore, "put" | "list">;

// Statuses that count as "the driver's current trip".
export const OPEN_STATUSES = new Set<TripRow["status"]>(["draft", "loading", "in_transit", "delivering"]);

function tripTime(t: TripRow): string {
  return t.started_at ?? t.client_updated_at ?? "";
}

// The driver's current trip, or null. If a driver somehow has two open trips
// (two phones offline), the newest wins.
export function openTripForDriver(trips: TripRow[], userId: string): TripRow | null {
  const open = trips.filter((t) => t.driver_id === userId && OPEN_STATUSES.has(t.status));
  open.sort((a, b) => tripTime(b).localeCompare(tripTime(a)));
  return open[0] ?? null;
}

// The truck's last ending miles: beginning miles for its next trip (§6).
// Per truck, not per driver or combo.
export function truckBeginMiles(trips: TripRow[], truckId: string | null | undefined): number | null {
  if (!truckId) return null;
  const done = trips.filter((t) => t.truck_id === truckId && t.end_miles != null && t.completed_at);
  done.sort((a, b) => String(b.completed_at).localeCompare(String(a.completed_at)));
  const m = done[0]?.end_miles;
  return m == null ? null : Number(m);
}

// Shipper/customer prefill: the driver's most recent trip that has them.
export function lastShipperCustomer(trips: TripRow[], userId: string): { shipper: string | null; customer: string | null } {
  const mine = trips
    .filter((t) => t.driver_id === userId && t.status !== "cancelled" && (t.shipper || t.customer))
    .sort((a, b) => tripTime(b).localeCompare(tripTime(a)));
  return { shipper: mine[0]?.shipper ?? null, customer: mine[0]?.customer ?? null };
}

// The dashboard's next step lives in tripFlow.ts (nextStep).

// ── Start Load ───────────────────────────────────────────────────────────────

export type StartLoadPickup = {
  terminalId: string | null;
  rackId: string | null;
  name: string | null;
  city: string | null;
  state: string | null;
};

export type StartLoadDelivery = {
  locationId: string | null;
  oneOffName: string | null;
  deliveryType: DeliveryType;
};

/** A second (or third) terminal on the same trip: product aboard from the first rides along, and the compartments are chosen on arrival. */
export type StartLoadExtraPickup = {
  /** Set when this pickup is already saved on the trip (editing); absent for a new one. */
  pickupId?: string | null;
  terminalId: string | null;
  name: string | null;
  city: string | null;
  state: string | null;
  /** An order number that differs from the trip's, if this pickup loads under another order. */
  orderNumber?: string | null;
};

export type StartLoadInput = {
  companyId: string;
  userId: string;
  truckId: string | null;
  trailerId: string | null;
  orderNumber: string;
  extraOrderNumbers: string[];
  shipper: string;
  customer: string;
  pickup: StartLoadPickup;
  /** Split load: more pickups after the first, in order. */
  extraPickups?: StartLoadExtraPickup[];
  deliveries: StartLoadDelivery[];
  beginMiles: number | null;
  startCity?: string | null;
  startState?: string | null;
};

export type StartLoadRows = {
  trip: Partial<TripRow> & { trip_id: string };
  orders: (Partial<TripOrderRow> & { order_id: string })[];
  pickups: (Partial<TripPickupRow> & { pickup_id: string })[];
  deliveries: (Partial<TripDeliveryRow> & { delivery_id: string })[];
  events: TripEventRow[];
};

export type ExistingTrip = {
  trip: TripRow;
  orders: TripOrderRow[];
  pickups: TripPickupRow[];
  deliveries: TripDeliveryRow[];
};

const blank = (s: string | null | undefined) => {
  const t = (s ?? "").trim();
  return t.length ? t : null;
};

const deliveryIsEmpty = (d: StartLoadDelivery) => !d.locationId && !blank(d.oneOffName);

// Rows Start Load writes. With `existing`, edits that trip in place: same ids,
// and anything the driver removed is cancelled or blanked rather than
// deleted (the offline store syncs upserts only).
export function buildStartLoad(
  input: StartLoadInput,
  opts: { now: Date; newId: () => string; existing?: ExistingTrip | null },
): StartLoadRows {
  const nowIso = opts.now.toISOString();
  const ex = opts.existing ?? null;
  const tripId = ex?.trip.trip_id ?? opts.newId();

  const trip: StartLoadRows["trip"] = {
    trip_id: tripId,
    company_id: input.companyId,
    truck_id: input.truckId,
    trailer_id: input.trailerId,
    shipper: blank(input.shipper),
    customer: blank(input.customer),
    begin_miles: input.beginMiles,
    start_city: blank(input.startCity),
    start_state: blank(input.startState),
  };
  if (!ex) {
    Object.assign(trip, {
      driver_id: input.userId,
      created_by: input.userId,
      status: "draft",
      entered_late: false,
      started_at: nowIso,
    });
  }

  // Orders: the primary order keeps its id; extras reuse ids in order, and
  // leftover old extras are blanked.
  const oldPrimary = ex?.orders.find((o) => o.is_primary) ?? null;
  const oldExtras = (ex?.orders ?? []).filter((o) => !o.is_primary);
  // An order number a split pickup loads under joins the trip's other orders (once).
  const extras = [...new Set([...input.extraOrderNumbers, ...(input.extraPickups ?? []).map((x) => x.orderNumber ?? "")].map(blank).filter((s): s is string => !!s))].filter((n) => n !== blank(input.orderNumber));
  const orders: StartLoadRows["orders"] = [
    { order_id: oldPrimary?.order_id ?? opts.newId(), trip_id: tripId, order_number: blank(input.orderNumber), is_primary: true },
    ...extras.map((n, i) => ({
      order_id: oldExtras[i]?.order_id ?? opts.newId(),
      trip_id: tripId,
      order_number: n,
      is_primary: false,
    })),
    ...oldExtras.slice(extras.length).map((o) => ({ order_id: o.order_id, trip_id: tripId, order_number: null, is_primary: false })),
  ];

  // Pickup: the first one. A pickup already used (arrived, tied to a load,
  // or left) keeps its own terminal: it's a record of where the driver was.
  const oldPickup = [...(ex?.pickups ?? [])].sort((a, b) => a.seq - b.seq)[0] ?? null;
  const pickups: StartLoadRows["pickups"] = [
    oldPickup && (oldPickup.load_id || oldPickup.arrived_at || oldPickup.left_at || oldPickup.outcome)
      ? { pickup_id: oldPickup.pickup_id, trip_id: tripId }
      : {
          pickup_id: oldPickup?.pickup_id ?? opts.newId(),
          trip_id: tripId,
          seq: oldPickup?.seq ?? 1,
          pickup_type: "terminal",
          terminal_id: input.pickup.terminalId,
          rack_id: input.pickup.rackId,
          name: blank(input.pickup.name),
          city: blank(input.pickup.city),
          state: blank(input.pickup.state),
        },
  ];

  // Split load: the pickups after the first. Saved ones keep their id (and, once used, their terminal); new ones follow in order.
  const oldRest = [...(ex?.pickups ?? [])].sort((a, b) => a.seq - b.seq).slice(1);
  const orderIdFor = (n: string | null | undefined) => (blank(n) ? orders.find((o) => o.order_number === blank(n))?.order_id ?? null : null);
  let nextSeq = Math.max(1, ...(ex?.pickups ?? []).map((p) => p.seq)) + 1;
  for (const x of input.extraPickups ?? []) {
    const old = x.pickupId ? oldRest.find((p) => p.pickup_id === x.pickupId) : null;
    if (old) {
      if (old.load_id || old.arrived_at || old.left_at || old.outcome) { pickups.push({ pickup_id: old.pickup_id, trip_id: tripId }); continue; }
      pickups.push({ pickup_id: old.pickup_id, trip_id: tripId, terminal_id: x.terminalId, name: blank(x.name), city: blank(x.city), state: blank(x.state), ...(orderIdFor(x.orderNumber) ? { order_id: orderIdFor(x.orderNumber) } : {}) });
      continue;
    }
    pickups.push({
      pickup_id: opts.newId(), trip_id: tripId, seq: nextSeq++, pickup_type: "terminal", terminal_id: x.terminalId, rack_id: null,
      name: blank(x.name), city: blank(x.city), state: blank(x.state), load_id: null, arrived_at: null, begin_at: null, left_at: null,
      ...(orderIdFor(x.orderNumber) ? { order_id: orderIdFor(x.orderNumber) } : {}),
    });
  }

  // Deliveries: only planned ones are editable. Completed (or cancelled)
  // deliveries stay as they are; planned ones are matched by position,
  // reusing old ids, and numbered after the completed ones. A planned
  // delivery whose destination changed logs a reroute; removed ones are
  // cancelled.
  const kept = (ex?.deliveries ?? []).filter((d) => d.status !== "planned");
  const oldDeliveries = (ex?.deliveries ?? []).filter((d) => d.status === "planned").sort((a, b) => a.seq - b.seq);
  const seqBase = kept.reduce((m, d) => Math.max(m, d.seq), 0);
  const wanted = input.deliveries.filter((d) => !deliveryIsEmpty(d));
  const reroutes: TripEventRow[] = [];
  const deliveries: StartLoadRows["deliveries"] = [
    ...wanted.map((d, i) => {
      const old = oldDeliveries[i];
      const row = {
        delivery_id: old?.delivery_id ?? opts.newId(),
        trip_id: tripId,
        seq: seqBase + i + 1,
        location_id: d.locationId,
        one_off_name: d.locationId ? null : blank(d.oneOffName),
        delivery_type: d.deliveryType,
        status: "planned" as const,
      };
      if (old && ((old.location_id ?? null) !== row.location_id
        || (!row.location_id && (old.one_off_name ?? null) !== row.one_off_name)
        || old.delivery_type !== row.delivery_type)) {
        reroutes.push({
          event_id: opts.newId(), trip_id: tripId, event_type: "delivery_rerouted", occurred_at: nowIso,
          actor_id: input.userId, pickup_id: null, delivery_id: old.delivery_id,
          payload: {
            from: { location_id: old.location_id, one_off_name: old.one_off_name, delivery_type: old.delivery_type },
            to: { location_id: row.location_id, one_off_name: row.one_off_name, delivery_type: row.delivery_type },
          },
        });
      }
      return row;
    }),
    ...oldDeliveries.slice(wanted.length).map((d) => ({
      delivery_id: d.delivery_id,
      trip_id: tripId,
      status: "cancelled" as const,
    })),
  ];

  const events: TripEventRow[] = ex
    ? reroutes
    : [{
        event_id: opts.newId(),
        trip_id: tripId,
        event_type: "trip_started",
        occurred_at: nowIso,
        actor_id: input.userId,
        pickup_id: pickups[0].pickup_id,
        delivery_id: null,
        payload: {},
      }];

  return { trip, orders, pickups, deliveries, events };
}

// Write Start Load's rows, parents first.
export function applyStartLoad(store: TripStoreLike, rows: StartLoadRows) {
  store.put("trips", rows.trip);
  for (const o of rows.orders) store.put("trip_orders", o);
  for (const p of rows.pickups) store.put("trip_pickups", p);
  for (const d of rows.deliveries) store.put("trip_deliveries", d);
  for (const e of rows.events) store.put("trip_events", e);
}

export function tripChildren(store: TripStoreLike, tripId: string) {
  const orders = store.list("trip_orders", (o) => o.trip_id === tripId);
  const pickups = store.list("trip_pickups", (p) => p.trip_id === tripId).sort((a, b) => a.seq - b.seq);
  const deliveries = store
    .list("trip_deliveries", (d) => d.trip_id === tripId && d.status !== "cancelled")
    .sort((a, b) => a.seq - b.seq);
  return {
    primaryOrder: orders.find((o) => o.is_primary) ?? null,
    extraOrders: orders.filter((o) => !o.is_primary && !!o.order_number),
    orders,
    pickups,
    pickup: pickups[0] ?? null,
    deliveries,
  };
}

function event(
  store: TripStoreLike,
  newId: () => string,
  e: Omit<TripEventRow, "event_id" | "delivery_id" | "payload"> & { payload?: Record<string, unknown> },
) {
  store.put("trip_events", { event_id: newId(), delivery_id: null, payload: {}, ...e });
}

export function cancelTrip(store: TripStoreLike, trip: TripRow, userId: string, opts: { now: Date; newId: () => string }) {
  store.put("trips", { trip_id: trip.trip_id, status: "cancelled" });
  event(store, opts.newId, {
    trip_id: trip.trip_id, event_type: "trip_cancelled", occurred_at: opts.now.toISOString(),
    actor_id: userId, pickup_id: null,
  });
}

// ── Planner wiring ───────────────────────────────────────────────────────────

export type LoadPickupInfo = {
  terminalId: string | null;
  rackId: string | null;
  name?: string | null;
  city?: string | null;
  state?: string | null;
};

// A load begun in the Planner attaches to the driver's open trip: the first
// pickup without a load takes it, and the trip moves to "loading". No open
// trip → nothing happens (the Planner works exactly as before).
export function linkLoadToOpenTrip(
  store: TripStoreLike,
  args: { userId: string; loadId: string; pickup: LoadPickupInfo; now: Date; newId: () => string },
): boolean {
  const trip = openTripForDriver(store.list("trips"), args.userId);
  if (!trip || (trip.status !== "draft" && trip.status !== "loading" && trip.status !== "in_transit")) return false;
  const pickups = store.list("trip_pickups", (p) => p.trip_id === trip.trip_id).sort((a, b) => a.seq - b.seq);
  if (pickups.some((p) => p.load_id === args.loadId)) return true;
  // A pickup already left is done; a rack hop adds a new one.
  const target = pickups.find((p) => !p.load_id && !p.left_at);
  if (!target) return false;
  // Opening Plan Review attaches the load but does not start the clock: the driver taps Begin Loading in Plan Review
  // when loading actually begins, and that tap is the pickup's begin time.
  store.put("trip_pickups", {
    pickup_id: target.pickup_id, load_id: args.loadId, ...pickupFields(args.pickup),
  });
  store.put("trips", { trip_id: trip.trip_id, status: "loading" });
  event(store, args.newId, {
    trip_id: trip.trip_id, event_type: "load_begun", occurred_at: args.now.toISOString(),
    actor_id: args.userId, pickup_id: target.pickup_id, payload: { load_id: args.loadId },
  });
  return true;
}

// The Planner load was cancelled: detach it, and the trip goes back to not
// started (design §9: "Didn't Load" returns the trip, never deletes it).
export function unlinkCancelledLoad(
  store: TripStoreLike,
  args: { userId: string; loadId: string; now: Date; newId: () => string },
): boolean {
  const pickup = store.list("trip_pickups", (p) => p.load_id === args.loadId)[0];
  if (!pickup) return false;
  store.put("trip_pickups", { pickup_id: pickup.pickup_id, load_id: null, ...(pickup.left_at ? {} : { begin_at: null }) });
  const trip = store.list("trips", (t) => t.trip_id === pickup.trip_id)[0];
  const stillLoading = store.list("trip_pickups", (p) => p.trip_id === pickup.trip_id && !!p.load_id && p.pickup_id !== pickup.pickup_id).length > 0;
  if (trip && trip.status === "loading" && !stillLoading) {
    store.put("trips", { trip_id: trip.trip_id, status: "draft" });
  }
  event(store, args.newId, {
    trip_id: pickup.trip_id, event_type: "load_cancelled", occurred_at: args.now.toISOString(),
    actor_id: args.userId, pickup_id: pickup.pickup_id, payload: { load_id: args.loadId },
  });
  return true;
}

// The driver picked a different terminal before arriving at the next
// pickup: that's just where they're headed now, so the pickup follows.
// Never touches a pickup that's been arrived at, loaded or left.
export function retargetWaitingPickup(store: TripStoreLike, pickupId: string, pickup: LoadPickupInfo): boolean {
  const p = store.list("trip_pickups", (r) => r.pickup_id === pickupId)[0];
  if (!p || p.arrived_at || p.load_id || p.left_at) return false;
  store.put("trip_pickups", { pickup_id: p.pickup_id, ...pickupFields(pickup) });
  return true;
}

// Mid-load terminal switch: the pickup follows the load (design §2).
export function retagLoadPickup(store: TripStoreLike, loadId: string, pickup: LoadPickupInfo): boolean {
  const p = store.list("trip_pickups", (r) => r.load_id === loadId)[0];
  if (!p) return false;
  store.put("trip_pickups", { pickup_id: p.pickup_id, ...pickupFields(pickup) });
  return true;
}

function pickupFields(p: LoadPickupInfo): Partial<TripPickupRow> {
  const out: Partial<TripPickupRow> = { terminal_id: p.terminalId, rack_id: p.rackId };
  if (p.name !== undefined) out.name = blank(p.name);
  if (p.city !== undefined) out.city = blank(p.city);
  if (p.state !== undefined) out.state = blank(p.state);
  return out;
}

// ── Dispatched loads ─────────────────────────────────────────────────────────
// A dispatcher plans a load for a driver (status 'dispatched'). It isn't the
// driver's open trip until they begin it.

export function dispatchedForDriver(trips: TripRow[], userId: string): TripRow[] {
  return trips
    .filter((t) => t.driver_id === userId && t.status === "dispatched")
    .sort((a, b) => (a.planned_start_at ?? "").localeCompare(b.planned_start_at ?? "") || (a.dispatch_seq ?? 0) - (b.dispatch_seq ?? 0));
}

/** The driver begins a dispatched load: it becomes an ordinary trip on the
 *  equipment they're holding, starting now. */
export function beginDispatched(
  store: TripStoreLike,
  i: { trip: TripRow; userId: string; truckId: string | null; trailerId: string | null; beginMiles: number | null; now: Date; newId: () => string },
) {
  const nowIso = i.now.toISOString();
  const first = store.list("trip_pickups", (p) => p.trip_id === i.trip.trip_id).sort((a, b) => a.seq - b.seq)[0];
  store.put("trips", {
    trip_id: i.trip.trip_id, status: "draft", started_at: nowIso,
    truck_id: i.truckId, trailer_id: i.trailerId, begin_miles: i.beginMiles,
  });
  store.put("trip_events", {
    event_id: i.newId(), trip_id: i.trip.trip_id, event_type: "trip_started", occurred_at: nowIso, actor_id: i.userId,
    pickup_id: first?.pickup_id ?? null, delivery_id: null,
    payload: { dispatched: true, planned_start_at: i.trip.planned_start_at ?? null, planned_truck_id: i.trip.planned_truck_id ?? null, planned_trailer_id: i.trip.planned_trailer_id ?? null },
  });
}
