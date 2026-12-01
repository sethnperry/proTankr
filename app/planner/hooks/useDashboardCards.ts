"use client";
// app/planner/hooks/useDashboardCards.ts
//
// Data for the Driver Dashboard's two permanent cards:
//   - Terminal status: the pickup terminal's products at one rack, with the
//     last API/temp reading and whether it's marked out.
//   - Recent deliveries: the selected store's last completed drops, every
//     carrier.
// Both read straight from the server and fail open (an error leaves the card
// empty, never breaks the dashboard).

import { startPoll } from "@/lib/ui/startPoll";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { unitAlerts, type UnitAlertSummary, type OdometerPoint, type ServiceTypeInput, type ServiceRecordInput } from "@/lib/equipment/unitAlerts";

export type TerminalProductStatus = {
  productId: string;
  name: string;
  code: string | null;
  hex: string | null;
  isOut: boolean;
  lastApi: number | null;
  lastTempF: number | null;
  updatedAt: string | null;
};

const STATUS_POLL_MS = 5 * 60_000;

export function useTerminalStatus(terminalId: string | null, preferredRackId: string | null) {
  const [rackId, setRackId] = useState<string | null>(null);
  const [rackName, setRackName] = useState<string | null>(null);
  const [rackCount, setRackCount] = useState(0);
  const [products, setProducts] = useState<TerminalProductStatus[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!terminalId) { setProducts([]); setRackId(null); setRackName(null); setRackCount(0); return; }
    setLoading(true);
    try {
      const racks = await supabase.from("terminal_racks").select("rack_id, rack_name").eq("terminal_id", terminalId).order("rack_name");
      const list = (racks.data ?? []) as { rack_id: string; rack_name: string }[];
      setRackCount(list.length);
      const rack = list.find((r) => r.rack_id === preferredRackId) ?? list[0] ?? null;
      setRackName(rack?.rack_name ?? null);
      setRackId(rack?.rack_id ?? null);
      if (!rack) { setProducts([]); return; }
      const res = await supabase
        .from("rack_product_status")
        .select("active, is_out, last_api, last_temp_f, updated_at, products (product_id, product_name, display_name, button_code, hex_code)")
        .eq("rack_id", rack.rack_id);
      const rows = ((res.data ?? []) as any[])
        .filter((r) => r.active !== false && r.products)
        .map((r): TerminalProductStatus => ({
          productId: r.products.product_id,
          name: String(r.products.display_name || r.products.product_name || "Product"),
          code: r.products.button_code ?? null,
          hex: r.products.hex_code ?? null,
          isOut: !!r.is_out,
          lastApi: r.last_api != null ? Number(r.last_api) : null,
          lastTempF: r.last_temp_f != null ? Number(r.last_temp_f) : null,
          updatedAt: r.last_api != null ? r.updated_at ?? null : null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      setProducts(rows);
    } catch (e) {
      console.warn("[dashboard] terminal status failed:", e);
    } finally {
      setLoading(false);
    }
  }, [terminalId, preferredRackId]);

  useEffect(() => {
    void load();
    return startPoll(() => void load(), STATUS_POLL_MS);
  }, [load]);

  return { rackId, rackName, rackCount, products, loading, reload: load };
}

export type StoreDelivery = {
  deliveryId: string;
  // Only on the viewer's own deliveries (no PTD for anyone else).
  tripId: string | null;
  isMine: boolean;
  ownCompany: boolean;
  // Our driver's name, or another carrier's short company name (with that driver's initials).
  initials?: string | null;
  who: string;
  leftAt: string | null;
  products: { productId: string | null; gallons: number }[];
  tanks: { tankNumber: string; productId: string | null; after: number; unit: "gallons" | "inches" }[];
  // Our own company's truck number (other carriers show only their company name).
  truck: string | null;
  // What was delivered (or loaded) in each compartment, for the trailer view.
  comps: { compNumber: number; productId: string | null; gallons: number }[];
  // The trailer's compartments, to draw the empty ones too.
  sizes: { comp: number; size: number | null }[];
};

const mapSizes = (r: any) => ((r.sizes ?? []) as any[]).map((z) => ({ comp: Number(z.comp_number), size: z.size != null ? Number(z.size) : null }));
const mapComps = (r: any) => ((r.comps ?? []) as any[]).map((c) => ({ compNumber: Number(c.comp_number), productId: c.product_id ?? null, gallons: Number(c.gallons ?? 0) }));

// Recent deliveries at one store, every carrier. The server matches the same
// store saved by other companies (recent_deliveries_at_location).
// refreshKey: bump to refetch (e.g. after finishing a delivery).
export function useStoreDeliveries(locationId: string | null, refreshKey: unknown, limit = 10) {
  const [items, setItems] = useState<StoreDelivery[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false); // the lookup finished without an error

  useEffect(() => {
    setLoaded(false);
    if (!locationId) { setItems([]); return; }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase.rpc("recent_deliveries_at_location", { p_location_id: locationId, p_limit: limit });
        if (error) throw error;
        const rows = (Array.isArray(data) ? data : []) as any[];
        const out = rows.map((r): StoreDelivery => ({
          deliveryId: String(r.delivery_id),
          tripId: r.trip_id ? String(r.trip_id) : null,
          isMine: !!r.is_mine,
          ownCompany: !!r.own_company,
          who: String(r.who ?? "Driver"),
          initials: r.initials ? String(r.initials) : null,
          leftAt: r.left_at ?? null,
          products: ((r.products ?? []) as any[]).map((p) => ({ productId: p.product_id ?? null, gallons: Number(p.gallons ?? 0) })),
          tanks: ((r.tanks ?? []) as any[]).map((t) => ({
            tankNumber: String(t.tank_number ?? ""),
            productId: t.product_id ?? null,
            after: Number(t.after ?? 0),
            unit: t.unit === "inches" ? "inches" : "gallons",
          })),
          truck: r.truck ?? null,
          comps: mapComps(r),
          sizes: mapSizes(r),
        }));
        if (!cancelled) { setItems(out); setLoaded(true); }
      } catch (e) {
        console.warn("[dashboard] store deliveries failed:", e);
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [locationId, refreshKey, limit]);

  return { items, loading, loaded };
}

// The last few loads at one terminal, every carrier (recent_loads_at_terminal), in the same shape as the deliveries.
export function useTerminalLoads(terminalId: string | null, refreshKey?: unknown, limit = 5) {
  const [items, setItems] = useState<StoreDelivery[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!terminalId) { setItems([]); return; }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase.rpc("recent_loads_at_terminal", { p_terminal_id: terminalId, p_limit: limit });
        if (error) throw error;
        const rows = (Array.isArray(data) ? data : []) as any[];
        const out = rows.map((r): StoreDelivery => {
          const comps = mapComps(r);
          const by = new Map<string | null, number>();
          for (const c of comps) by.set(c.productId, (by.get(c.productId) ?? 0) + c.gallons);
          return {
            deliveryId: String(r.pickup_id), tripId: r.trip_id ? String(r.trip_id) : null, isMine: !!r.is_mine, ownCompany: !!r.own_company,
            who: String(r.who ?? "Driver"), leftAt: r.left_at ?? null, truck: r.truck ?? null, comps, sizes: mapSizes(r), tanks: [],
            products: [...by].map(([productId, gallons]) => ({ productId, gallons })),
          };
        });
        if (!cancelled) setItems(out);
      } catch (e) {
        console.warn("[dashboard] terminal loads failed:", e);
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [terminalId, refreshKey, limit]);
  return { items, loading };
}

export type OtherCarrierTruck = {
  tripId: string; who: string; initials: string | null; arrived: boolean; arrivedAt: string | null;
  comps: { compNumber: number; productId: string | null; gallons: number }[];
  // The trailer's compartments and what each last held (residue); empty when not known.
  sizes: { comp: number; size: number | null }[];
  residue: Record<number, string>;
};

// Other carriers' live trucks headed to a terminal or a store (nothing secret: company name, status, what is
// aboard). Our own company's trucks come from the normal trips read. Refreshes every minute.
export function useOtherCarriers(kind: "terminal" | "location", id: string | null) {
  const [items, setItems] = useState<OtherCarrierTruck[]>([]);
  useEffect(() => {
    if (!id) { setItems([]); return; }
    let cancelled = false;
    const run = async () => {
      try {
        const { data, error } = await supabase.rpc(kind === "terminal" ? "other_carriers_to_terminal" : "other_carriers_to_location",
          kind === "terminal" ? { p_terminal_id: id } : { p_location_id: id });
        if (error) throw error;
        const rows = (Array.isArray(data) ? data : []) as any[];
        if (!cancelled) setItems(rows.map((r) => ({ tripId: String(r.trip_id), who: String(r.who ?? "Carrier"), initials: r.initials ? String(r.initials) : null, arrived: !!r.arrived, arrivedAt: r.arrived_at ?? null, comps: mapComps(r),
          sizes: mapSizes(r),
          residue: Object.fromEntries(((r.residue ?? []) as any[]).filter((z) => z.product_id).map((z) => [Number(z.comp_number), String(z.product_id)])) })));
      } catch (e) {
        console.warn("[dashboard] other carriers failed:", e);
        if (!cancelled) setItems([]);
      }
    };
    void run();
    const stop = startPoll(() => void run(), 60_000);
    return () => { cancelled = true; stop(); };
  }, [kind, id]);
  return items;
}

// Everything coming due on one truck or trailer: permits + service
// (lib/equipment/unitAlerts.ts). Truck miles come from trip odometer readings.
export function useUnitAlerts(unit: "truck" | "trailer", unitId: string | null, companyId: string | null, refreshKey?: unknown, engineHours?: number | null) {
  const [summary, setSummary] = useState<UnitAlertSummary>({ alerts: [], count: 0, worst: null });
  useEffect(() => {
    setSummary({ alerts: [], count: 0, worst: null });
    if (!unitId) return;
    let alive = true;
    const col = unit === "truck" ? "truck_id" : "trailer_id";
    void (async () => {
      try {
        const [permits, records, types, trips, others] = await Promise.all([
          supabase.from("equipment_permits").select("expiration_date, permit_types(name)").eq(col, unitId),
          supabase.from("service_records").select("service_type_id, date, reading_value, created_at").eq(col, unitId),
          companyId
            ? supabase.from("service_types").select("service_type_id, name, interval_kind, interval_value, applies_to, is_active").eq("company_id", companyId)
            : Promise.resolve({ data: [] as unknown[] }),
          unit === "truck"
            ? supabase.from("trips").select("begin_miles, end_miles, created_at, completed_at").eq("truck_id", unitId)
                .order("created_at", { ascending: false }).limit(60)
            : Promise.resolve({ data: [] as unknown[] }),
          // "Other permits" typed in on the truck's details screen (a label and a date): only that screen writes them.
          unit === "truck" ? supabase.from("truck_other_permits").select("label, expiration_date").eq("truck_id", unitId) : Promise.resolve({ data: [] as unknown[] }),
        ]);
        const odometer: OdometerPoint[] = [];
        for (const t of (trips.data ?? []) as { begin_miles: number | null; end_miles: number | null; created_at: string; completed_at: string | null }[]) {
          if (t.begin_miles != null) odometer.push({ miles: Number(t.begin_miles), at: t.created_at });
          if (t.end_miles != null) odometer.push({ miles: Number(t.end_miles), at: t.completed_at ?? t.created_at });
        }
        const s = unitAlerts({
          unit,
          permits: ((permits.data ?? []) as unknown as { expiration_date: string | null; permit_types: { name: string } | null }[])
            .map((p) => ({ name: p.permit_types?.name ?? "Permit", expiration_date: p.expiration_date }))
            .concat(((others.data ?? []) as unknown as { label: string | null; expiration_date: string | null }[]).map((o) => ({ name: o.label?.trim() || "Other permit", expiration_date: o.expiration_date }))),
          types: ((types.data ?? []) as ServiceTypeInput[]).map((t) => ({ ...t, interval_value: t.interval_value == null ? null : Number(t.interval_value) })),
          records: ((records.data ?? []) as ServiceRecordInput[]).map((r) => ({ ...r, reading_value: r.reading_value == null ? null : Number(r.reading_value) })),
          odometer,
          engineHours,
        });
        if (alive) setSummary(s);
      } catch { /* fail open: no alerts */ }
    })();
    return () => { alive = false; };
  }, [unit, unitId, companyId, refreshKey, engineHours]);
  return summary;
}
