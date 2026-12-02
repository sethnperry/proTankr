// lib/trips/transfer.ts
//
// Pumped transfers between trailers. The sending driver delivers into a receptacle of kind 'trailer' (an ordinary
// delivery line). The receiving driver then takes that line in: a pickup of type 'transfer' on their own trip, the product
// as a normal compartment contribution (gallons, API and temp as the receiving driver enters them), under the original
// order number. The two trips share a transfer_group_id so the same order may be live on both. Both drivers' signatures
// are optional and kept as trip events. Pure store operations, so they run offline.

import type { TripStoreLike } from "./tripLogic.ts";
import { calculateNetGallons } from "./netGallons.ts";
import { addTripOrder } from "./tripFlow.ts";

type Clock = { now: Date; newId: () => string };

/** Join two trips with one group id (reusing whichever already has one). Returns the group id. */
export function linkTransferGroup(store: TripStoreLike, a: string, b: string, newId: () => string): string {
  const ta = store.list("trips", (t) => t.trip_id === a)[0];
  const tb = store.list("trips", (t) => t.trip_id === b)[0];
  const group = ta?.transfer_group_id ?? tb?.transfer_group_id ?? newId();
  store.put("trips", { trip_id: a, transfer_group_id: group });
  store.put("trips", { trip_id: b, transfer_group_id: group });
  return group;
}

export type TransferReading = { comp: number; productId: string | null; gallons: number; api: number | null; tempF: number | null };

/** Take a transfer in on the receiving trip. `sendingLine` is the sender's delivery line (kind 'trailer'). Returns the transfer id. */
export function receiveTransfer(
  store: TripStoreLike,
  args: {
    userId: string;
    receivingTripId: string;
    sendingTripId: string;
    sendingLineIds: string[];
    /** The order number the product moved under. */
    orderNumber: string | null;
    readings: TransferReading[];
    place?: { name: string | null; city: string | null; state: string | null };
  } & Clock,
): string | null {
  const readings = args.readings.filter((r) => r.gallons > 0);
  if (!readings.length) return null;
  const at = args.now.toISOString();
  const transferId = args.newId();
  const orderId = args.orderNumber ? addTripOrder(store, { tripId: args.receivingTripId, orderNumber: args.orderNumber, newId: args.newId }) : null;
  const seq = store.list("trip_pickups", (p) => p.trip_id === args.receivingTripId).reduce((m, p) => Math.max(m, p.seq), 0) + 1;
  const pickupId = args.newId();
  store.put("trip_pickups", {
    pickup_id: pickupId, trip_id: args.receivingTripId, seq, pickup_type: "transfer", transfer_id: transferId,
    terminal_id: null, rack_id: null, name: args.place?.name ?? "Pumped transfer", city: args.place?.city ?? null, state: args.place?.state ?? null,
    odometer: null, arrived_at: at, begin_at: at, left_at: at, delay_reason_id: null, delay_note: null, load_id: null, outcome: "loaded",
    ...(orderId ? { order_id: orderId } : {}),
  });
  for (const r of readings) {
    const calc = calculateNetGallons(r.gallons, r.api, r.tempF, "table6b");
    store.put("trip_compartment_loads", {
      compartment_load_id: args.newId(), trip_id: args.receivingTripId, pickup_id: pickupId, order_id: orderId,
      comp_number: r.comp, product_id: r.productId, gross_gallons: r.gallons, temp_f: r.tempF, api: r.api,
      net_calculated_gallons: calc, net_gallons: calc, disposition: "loaded", loading_driver_id: args.userId,
      supplier: null, bol_number: null, delivery_id: null, tank_number: null,
    });
  }
  for (const id of args.sendingLineIds) store.put("trip_delivery_lines", { line_id: id, transfer_id: transferId });
  const group = linkTransferGroup(store, args.sendingTripId, args.receivingTripId, args.newId);
  const base = { event_id: "", pickup_id: pickupId, delivery_id: null, occurred_at: at, actor_id: args.userId };
  store.put("trip_events", { ...base, event_id: args.newId(), trip_id: args.receivingTripId, event_type: "transfer_received", payload: { transfer_id: transferId, from_trip_id: args.sendingTripId, group, comps: readings.map((r) => r.comp) } });
  store.put("trip_events", { ...base, event_id: args.newId(), pickup_id: null, trip_id: args.sendingTripId, event_type: "transfer_sent", payload: { transfer_id: transferId, to_trip_id: args.receivingTripId, group } });
  return transferId;
}

/** Either driver's optional signature on a transfer. `svg` may be null (the name alone still records they agreed). */
export function signTransfer(store: TripStoreLike, args: { userId: string; tripId: string; transferId: string; role: "sender" | "receiver"; name: string | null; svg: string | null } & Clock) {
  store.put("trip_events", {
    event_id: args.newId(), trip_id: args.tripId, pickup_id: null, delivery_id: null, event_type: "transfer_signed",
    occurred_at: args.now.toISOString(), actor_id: args.userId,
    payload: { transfer_id: args.transferId, role: args.role, name: args.name, ...(args.svg ? { signature: args.svg } : {}) },
  });
}

/** Sender lines into a trailer that nobody has taken in yet. */
export function openTransferLines<T extends { kind: string | null; transfer_id?: string | null; status: string }>(lines: T[]): T[] {
  return lines.filter((l) => l.kind === "trailer" && !l.transfer_id && l.status === "fueled");
}

export type TransferRecord = { transferId: string; direction: "in" | "out"; at: string; signatures: { role: "sender" | "receiver"; name: string | null; signed: boolean }[] };

/** Transfers on a trip for the PTD: product pumped in or out, with whoever signed. */
export function transferRecords(events: { event_type: string; occurred_at: string; payload: Record<string, unknown> | null }[]): TransferRecord[] {
  const out: TransferRecord[] = [];
  for (const e of events) {
    const id = String(e.payload?.transfer_id ?? "");
    if (!id) continue;
    if (e.event_type === "transfer_received" || e.event_type === "transfer_sent") out.push({ transferId: id, direction: e.event_type === "transfer_received" ? "in" : "out", at: e.occurred_at, signatures: [] });
  }
  for (const e of events) {
    if (e.event_type !== "transfer_signed") continue;
    const r = out.find((x) => x.transferId === String(e.payload?.transfer_id ?? ""));
    if (r) r.signatures.push({ role: e.payload?.role === "sender" ? "sender" : "receiver", name: (e.payload?.name as string | null) ?? null, signed: !!e.payload?.signature });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
