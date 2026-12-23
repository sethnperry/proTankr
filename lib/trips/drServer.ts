// lib/trips/drServer.ts
//
// Server-side loading for the Delivery Receipt: the trip's rows, names, and the carrier profile, ready for buildDrs.
// Service client: callers check who may see the trip first.

import type { SupabaseClient } from "@supabase/supabase-js";
import { locationTitle } from "./deliveryLocations.ts";
import type { Carrier, DrInput, DrNames } from "./dr.ts";
import { savedSignatures } from "./signaturesServer.ts";
import type { TripCompartmentLoadRow, TripDeliveryLineRow, TripDeliveryRow, TripEventRow, TripOrderRow, TripRow } from "./types.ts";

const rows = async <T>(p: PromiseLike<{ data: unknown }>): Promise<T[]> => ((await p).data ?? []) as T[];

export type DrBundle = { trip: TripRow; input: DrInput; names: DrNames; carrier: Carrier; packetRecipients: string[]; deliveries: TripDeliveryRow[] };

export async function loadDrBundle(admin: SupabaseClient, tripId: string): Promise<DrBundle | null> {
  const { data: tripRow } = await admin.from("trips").select("*").eq("trip_id", tripId).maybeSingle();
  if (!tripRow) return null;
  const trip = tripRow as TripRow;
  const [orders, deliveries, compLoads, lines, events, prof] = await Promise.all([
    rows<TripOrderRow>(admin.from("trip_orders").select("*").eq("trip_id", tripId)),
    rows<TripDeliveryRow>(admin.from("trip_deliveries").select("*").eq("trip_id", tripId)),
    rows<TripCompartmentLoadRow>(admin.from("trip_compartment_loads").select("*").eq("trip_id", tripId)),
    rows<TripDeliveryLineRow>(admin.from("trip_delivery_lines").select("*").eq("trip_id", tripId)),
    rows<TripEventRow>(admin.from("trip_events").select("*").eq("trip_id", tripId)),
    admin.from("company_carrier_profile").select("*").eq("company_id", trip.company_id).maybeSingle(),
  ]);
  const saved = await savedSignatures(admin, deliveries.filter((d) => d.driver_signed_at).map((d) => d.delivering_driver_id ?? ""));
  const productIds = [...new Set([...compLoads.map((c) => c.product_id), ...lines.map((l) => l.product_id)].filter(Boolean) as string[])];
  const driverIds = [...new Set(deliveries.map((d) => d.delivering_driver_id).filter(Boolean) as string[])];
  const locIds = [...new Set(deliveries.map((d) => d.location_id).filter(Boolean) as string[])];
  const [prods, profs, locs, co] = await Promise.all([
    productIds.length ? rows<{ product_id: string; product_name: string | null; display_name: string | null }>(admin.from("products").select("product_id, product_name, display_name").in("product_id", productIds)) : [],
    driverIds.length ? rows<{ user_id: string; display_name: string | null }>(admin.from("profiles").select("user_id, display_name").in("user_id", driverIds)) : [],
    locIds.length ? rows<{ location_id: string; name: string; location_number: string | null; address?: string | null }>(admin.from("delivery_locations").select("*").in("location_id", locIds)) : [],
    admin.from("companies").select("company_name").eq("company_id", trip.company_id).maybeSingle(),
  ]);
  const pn = new Map(prods.map((p) => [p.product_id, String(p.display_name || p.product_name || "Product")]));
  const dn = new Map(profs.map((p) => [p.user_id, p.display_name ?? ""]));
  const ln = new Map(locs.map((l) => [l.location_id, locationTitle(l as never)]));
  const p = (prof.data ?? null) as { legal_name: string | null; address: string | null; phone: string | null; email: string | null; dot_number: string | null; mc_number: string | null; packet_recipients: string[] | null } | null;
  const companyName = ((co.data ?? null) as { company_name?: string } | null)?.company_name ?? null;
  return {
    trip, deliveries,
    input: { trip, orders, deliveries, compLoads, lines, events },
    names: {
      product: (id) => (id && pn.get(id)) || "Product",
      delivery: (d) => (d.location_id && ln.get(d.location_id)) || d.one_off_name || "Delivery",
      driver: (id) => (id && dn.get(id)) || "Driver",
      signature: (id) => (id ? saved[id] ?? null : null),
    },
    carrier: { name: p?.legal_name || companyName, address: p?.address ?? null, phone: p?.phone ?? null, email: p?.email ?? null, dot: p?.dot_number ?? null, mc: p?.mc_number ?? null },
    packetRecipients: p?.packet_recipients ?? [],
  };
}

/** Whether an address may receive the Order Packet: the sender's own, one on the list, or any address at a listed @domain. */
export function packetRecipientAllowed(addr: string, allow: string[], ownEmail: string | null): boolean {
  const a = addr.trim().toLowerCase();
  if (!a) return false;
  if (ownEmail && a === ownEmail.trim().toLowerCase()) return true;
  return allow.some((x) => {
    const r = x.trim().toLowerCase();
    return r.startsWith("@") ? a.endsWith(r) : r === a;
  });
}
