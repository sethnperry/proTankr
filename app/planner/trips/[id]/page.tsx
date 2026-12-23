"use client";
// app/planner/trips/[id]/page.tsx
//
// One trip's Product Transfer Document (docs/trip-workflow-design.md §13).
// Reads from the offline trip store, so a PTD for a trip just finished with no
// signal still opens; pulls the trip from the server into the store first so
// another driver's or an older trip shows too. Print uses the browser's own
// print dialog (Save as PDF on every phone).

import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { useCalculatorShell } from "../../CalculatorShellContext";
import { useTripStore } from "@/lib/trips/useTripStore";
import { useDriverSignature, useTripSettings } from "@/lib/trips/useTripData";
import { driversNeedingSignature, withSignatures } from "@/lib/trips/ptdSignatures";
import { useProductsCatalog } from "@/lib/queries/useProductsCatalog";
import { locationTitle } from "@/lib/trips/deliveryLocations";
import { buildPtd } from "@/lib/trips/ptd";
import { readRunningDelay, type RunningDelay } from "@/lib/trips/delays";
import type {
  TripCompartmentLoadRow,
  TripDeliveryRow,
  TripDeliveryTankRow,
  TripEventRow,
  TripDriverStintRow,
  TripDeliveryLineRow,
  TripOrderRow,
  TripPickupRow,
  TripRow,
} from "@/lib/trips/types";
import { PrintPortal, PtdDocument } from "../PtdDocument";
import { DeadheadLayer } from "../DeadheadLayer";
import { tripSegments, type Flags } from "@/lib/trips/deadhead";
import { DispatchedPreview } from "./DispatchedPreview";
import { DrSheet } from "@/app/planner/components/trip/DrSheet";
import { PlannedVsActualCard } from "@/app/planner/components/trip/PlannedVsActualCard";
import { plannedVsActual } from "@/lib/trips/plannedVsActual";
import { TripPackageSheet } from "@/app/planner/components/trip/TripPackageSheet";
import { useEmailTripPackage } from "@/lib/trips/useTripPackagePrefs";

const btn: React.CSSProperties = {
  padding: "10px 16px", borderRadius: 2, border: "none", background: "#fff", color: "#000", fontWeight: 800, fontSize: 14, cursor: "pointer",
};
const back: React.CSSProperties = { border: "none", background: "transparent", color: "rgba(255,255,255,0.75)", fontSize: 14, fontWeight: 600, cursor: "pointer", padding: 0 };

export default function TripPtdPage() {
  const params = useParams<{ id: string }>();
  const tripId = String(params?.id ?? "");
  const router = useRouter();
  const shell = useCalculatorShell();
  const userId = shell.effectiveUserId || null;
  const { state, store } = useTripStore(userId);
  const { reasons } = useTripSettings(shell.companyId || null);
  const signature = useDriverSignature(userId);
  const { data: products } = useProductsCatalog();

  const [loading, setLoading] = useState(true);
  // A delay still running on this phone shows on the document as it happens, and its minutes keep counting.
  const [runningDelay, setRunningDelay] = useState<RunningDelay | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (!userId) return;
    const read = () => { setRunningDelay(readRunningDelay(userId)); setNowTick(Date.now()); };
    read();
    const id = window.setInterval(read, 20_000);
    return () => window.clearInterval(id);
  }, [userId]);
  const [pkgOpen, setPkgOpen] = useState(false);
  const [drOpen, setDrOpen] = useState(false);
  const emailPkg = useEmailTripPackage(userId);
  const [names, setNames] = useState<Record<string, string>>({});
  const [locNames, setLocNames] = useState<Record<string, string>>({});
  const [flags, setFlags] = useState<Flags>({});
  const [flagBusy, setFlagBusy] = useState<string | null>(null);
  const [locPlaces, setLocPlaces] = useState<Record<string, { city: string | null; state: string | null }>>({});
  const isAdmin = shell.role === "admin" || shell.isSuperAdmin;
  const [fuelStops, setFuelStops] = useState<import("@/lib/trips/ptd").FuelStopInput[]>([]);
  const [shiftEvents, setShiftEvents] = useState<{ event_type: string; occurred_at: string; payload: Record<string, unknown> }[]>([]);
  const [equip, setEquip] = useState<{ truck: string | null; trailer: string | null }>({ truck: null, trailer: null });

  // Pull the trip and everything under it into the store.
  useEffect(() => {
    if (!store || !tripId) return;
    let cancelled = false;
    (async () => {
      try {
        const [t, o, p, d, c, e, st, ln] = await Promise.all([
          supabase.from("trips").select("*").eq("trip_id", tripId),
          supabase.from("trip_orders").select("*").eq("trip_id", tripId),
          supabase.from("trip_pickups").select("*").eq("trip_id", tripId),
          supabase.from("trip_deliveries").select("*").eq("trip_id", tripId),
          supabase.from("trip_compartment_loads").select("*").eq("trip_id", tripId),
          supabase.from("trip_events").select("*").eq("trip_id", tripId),
          supabase.from("trip_driver_stints").select("*").eq("trip_id", tripId),
          supabase.from("trip_delivery_lines").select("*").eq("trip_id", tripId),
        ]);
        if (cancelled) return;
        store.hydrate("trips", (t.data ?? []) as TripRow[]);
        store.hydrate("trip_orders", (o.data ?? []) as TripOrderRow[]);
        store.hydrate("trip_pickups", (p.data ?? []) as TripPickupRow[]);
        const deliveries = (d.data ?? []) as TripDeliveryRow[];
        store.hydrate("trip_deliveries", deliveries);
        store.hydrate("trip_compartment_loads", (c.data ?? []) as TripCompartmentLoadRow[]);
        store.hydrate("trip_events", (e.data ?? []) as TripEventRow[]);
        if (!ln.error) store.hydrate("trip_delivery_lines", (ln.data ?? []) as TripDeliveryLineRow[]);
        if (!st.error) store.hydrate("trip_driver_stints", (st.data ?? []) as TripDriverStintRow[]);
        const ids = deliveries.map((x) => x.delivery_id);
        if (ids.length) {
          const tk = await supabase.from("trip_delivery_tanks").select("*").in("delivery_id", ids);
          if (!cancelled) store.hydrate("trip_delivery_tanks", (tk.data ?? []) as TripDeliveryTankRow[]);
        }
      } catch (err) {
        console.warn("[trips] PTD load failed:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store, tripId]);

  const data = useMemo(() => {
    if (!store) return null;
    const trip = store.list("trips", (t) => t.trip_id === tripId)[0];
    if (!trip) return null;
    const deliveries = store.list("trip_deliveries", (d) => d.trip_id === tripId);
    const deliveryIds = new Set(deliveries.map((d) => d.delivery_id));
    return {
      trip,
      orders: store.list("trip_orders", (o) => o.trip_id === tripId),
      pickups: store.list("trip_pickups", (p) => p.trip_id === tripId),
      deliveries,
      compLoads: store.list("trip_compartment_loads", (c) => c.trip_id === tripId),
      tanks: store.list("trip_delivery_tanks", (t) => deliveryIds.has(t.delivery_id)),
      events: store.list("trip_events", (e) => e.trip_id === tripId),
      stints: store.list("trip_driver_stints", (x) => x.trip_id === tripId),
      lines: store.list("trip_delivery_lines", (x) => x.trip_id === tripId),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, tripId, state]);

  // Driver names, delivery location names, truck/trailer.
  const driverIds = useMemo(() => {
    if (!data) return [] as string[];
    const s = new Set<string>([data.trip.driver_id]);
    data.deliveries.forEach((d) => d.delivering_driver_id && s.add(d.delivering_driver_id));
    data.events.forEach((e) => e.actor_id && s.add(e.actor_id));
    data.stints.forEach((x) => s.add(x.driver_id));
    return [...s].sort();
  }, [data]);
  const driverKey = driverIds.join(",");
  useEffect(() => {
    if (!driverIds.length) return;
    let cancelled = false;
    (async () => {
      const { data: rows } = await supabase.rpc("get_display_names_full", { p_user_ids: driverIds });
      if (cancelled || !Array.isArray(rows)) return;
      setNames(Object.fromEntries((rows as { user_id: string; display_name: string | null }[]).map((r) => [r.user_id, r.display_name ?? ""])));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverKey]);

  const locIds = useMemo(() => [...new Set((data?.deliveries ?? []).map((d) => d.location_id).filter(Boolean) as string[])].sort(), [data]);
  const locKey = locIds.join(",");
  useEffect(() => {
    if (!locIds.length) return;
    let cancelled = false;
    (async () => {
      const { data: rows } = await supabase.from("delivery_locations").select("location_id,name,location_number,city,state").in("location_id", locIds);
      if (cancelled) return;
      setLocPlaces(Object.fromEntries(((rows ?? []) as { location_id: string; city: string | null; state: string | null }[]).map((r) => [r.location_id, { city: r.city, state: r.state }])));
      setLocNames(Object.fromEntries(((rows ?? []) as { location_id: string; name: string; location_number: string | null }[])
        .map((r) => [r.location_id, locationTitle(r)])));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locKey]);

  const truckId = data?.trip.truck_id ?? null;
  const trailerId = data?.trip.trailer_id ?? null;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [t, r] = await Promise.all([
        truckId ? supabase.from("trucks").select("truck_name").eq("truck_id", truckId).maybeSingle() : Promise.resolve({ data: null }),
        trailerId ? supabase.from("trailers").select("trailer_name").eq("trailer_id", trailerId).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      if (cancelled) return;
      setEquip({
        truck: (t.data as { truck_name?: string } | null)?.truck_name ?? null,
        trailer: (r.data as { trailer_name?: string } | null)?.trailer_name ?? null,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [truckId, trailerId]);

  // The driver's "still working while the ELD is off duty" answers, told in the timeline.
  // Every driver who touched the trip, not just the one who holds it now: after a handoff the first driver's answers and fuel
  // stops belong on the document too. (Shift answers still follow row access: what the viewer can't read isn't shown.)
  const tripDriverKey = useMemo(() => {
    if (!data) return "";
    const ids = new Set<string>();
    if (data.trip.driver_id) ids.add(data.trip.driver_id);
    for (const d of data.deliveries) if (d.delivering_driver_id) ids.add(d.delivering_driver_id);
    for (const c of data.compLoads) if (c.loading_driver_id) ids.add(c.loading_driver_id);
    for (const x of data.stints) ids.add(x.driver_id);
    for (const e of data.events) if (e.actor_id && (e.event_type === "handoff" || e.event_type === "resumed" || e.event_type === "parked")) ids.add(e.actor_id);
    return [...ids].sort().join(",");
  }, [data]);
  const tripDriverIds = useMemo(() => (tripDriverKey ? tripDriverKey.split(",") : []), [tripDriverKey]);
  const tripDriverId = tripDriverIds.length ? tripDriverKey : null;
  const tripStart = data?.trip.started_at ?? null;
  useEffect(() => {
    if (!tripDriverId || !tripStart) return;
    let off = false;
    void supabase.from("shift_events").select("event_type,occurred_at,payload").in("user_id", tripDriverIds).eq("event_type", "shift_idle_response").gte("occurred_at", tripStart)
      .then(({ data: rows, error }) => { if (!off && !error) setShiftEvents((rows ?? []) as typeof shiftEvents); });
    return () => { off = true; };
  }, [tripDriverId, tripDriverIds, tripStart]);

  // Fuel stops the driver made during the trip, told in the timeline.
  const tripEnd = data?.trip.completed_at ?? null;
  useEffect(() => {
    if (!tripDriverId || !tripStart) return;
    let off = false;
    let q = supabase.from("fuel_purchases").select("started_at,finished_at,completed_at,status,store_name,store_number,city,state,diesel_gallons,odometer,pay_kind,method_id,pump_number,products,attempts,def_gallons").in("driver_id", tripDriverIds).gte("started_at", tripStart);
    if (tripEnd) q = q.lte("started_at", tripEnd);
    void q.then(async ({ data: rows, error }) => {
      if (off || error) return;
      // The payment method's own name (QuikQ, a company account), so the PTD says how it was paid.
      const ids = [...new Set((rows ?? []).map((r: any) => r.method_id).filter(Boolean))] as string[];
      const names: Record<string, string> = {};
      if (ids.length) {
        const { data: ms } = await supabase.from("fuel_payment_methods").select("id,name").in("id", ids);
        for (const m of (ms ?? []) as { id: string; name: string }[]) names[m.id] = m.name;
      }
      if (!off) setFuelStops((rows ?? []).map((r: any) => ({ ...r, method_name: r.method_id ? names[r.method_id] ?? null : null })) as typeof fuelStops);
    });
    return () => { off = true; };
  }, [tripDriverId, tripDriverIds, tripStart, tripEnd]);

  const ptd = useMemo(() => {
    if (!data) return null;
    const productName = (id: string | null) => {
      if (!id) return "Product";
      const p = products.find((x) => x.product_id === id);
      return p ? String(p.display_name || p.product_name || "Product") : "Product";
    };
    return buildPtd({ ...data, shiftEvents, fuelStops, ongoingDelay: runningDelay, nowMs: nowTick }, {
      product: productName,
      delivery: (d) => (d.location_id && locNames[d.location_id]) || d.one_off_name || "Delivery",
      driver: (id) => (id && names[id]) || "Driver",
      delayReason: (id) => (id ? reasons.find((r) => r.reason_id === id)?.label ?? null : null),
    });
  }, [data, products, locNames, names, reasons, shiftEvents, fuelStops, runningDelay, nowTick]);

  // Drawn signatures: kept on the trip when signed. A trip signed before that borrows each driver's current saved one.
  const [savedSigs, setSavedSigs] = useState<Record<string, string>>({});
  const needSigs = ptd ? driversNeedingSignature(ptd).join(",") : "";
  useEffect(() => {
    if (!needSigs || !tripId) return;
    let off = false;
    void (async () => {
      try {
        const token = (await supabase.auth.getSession()).data.session?.access_token;
        if (!token) return;
        const r = await fetch("/api/trips/signatures", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ tripId }) });
        const j = await r.json().catch(() => ({}));
        if (!off && r.ok && j.signatures) setSavedSigs(j.signatures);
      } catch { /* the lines print as signed electronically, as before */ }
    })();
    return () => { off = true; };
  }, [needSigs, tripId]);
  const ptdSigned = useMemo(() => (ptd ? withSignatures(ptd, { ...(userId && signature.svg ? { [userId]: signature.svg } : {}), ...savedSigs }) : null), [ptd, savedSigs, userId, signature.svg]);

  // The admin layer: empty segments and their billable flags (company admins only; never printed).
  const segments = useMemo(() => (data && isAdmin ? tripSegments(data.trip, data.pickups, data.deliveries, (d) => ({ name: (d.location_id && locNames[d.location_id]) || d.one_off_name || "Delivery", city: (d.location_id && locPlaces[d.location_id]?.city) || null, state: (d.location_id && locPlaces[d.location_id]?.state) || null })) : []), [data, isAdmin, locNames, locPlaces]);
  useEffect(() => {
    if (!isAdmin || !tripId) return;
    let off = false;
    void supabase.from("trip_billing_flags").select("segment_key, billable").eq("trip_id", tripId).then(({ data: rows }) => {
      if (!off) setFlags(Object.fromEntries(((rows ?? []) as { segment_key: string; billable: boolean }[]).map((r) => [r.segment_key, r.billable])));
    });
    return () => { off = true; };
  }, [isAdmin, tripId]);
  const setFlag = async (key: string, billable: boolean | null) => {
    if (!data) return;
    setFlagBusy(key);
    const { data: u } = await supabase.auth.getUser();
    const res = billable == null
      ? await supabase.from("trip_billing_flags").delete().eq("trip_id", tripId).eq("segment_key", key)
      : await supabase.from("trip_billing_flags").upsert({ trip_id: tripId, segment_key: key, company_id: data.trip.company_id, billable, set_by: u.user?.id ?? null, set_at: new Date().toISOString() }, { onConflict: "trip_id,segment_key" });
    setFlagBusy(null);
    if (!res.error) setFlags((f) => { const n = { ...f }; if (billable == null) delete n[key]; else n[key] = billable; return n; });
  };

  if (data && data.trip.status === "dispatched") {
    return (
      <DispatchedPreview trip={data.trip} pickups={data.pickups} deliveries={data.deliveries} locNames={locNames} products={products}
        onBack={() => (window.history.length > 1 ? router.back() : router.push("/planner/trips"))} />
    );
  }

  return (
    <div style={{ padding: 16, paddingBottom: 40 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 10 }}>
        <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push("/planner/trips"))} style={back}>‹ Back</button>
        {ptd && (
          <div style={{ display: "flex", gap: 8 }}>
            {data?.trip.status === "complete" && <button type="button" onClick={() => setPkgOpen(true)} style={{ ...btn, background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.3)" }}>Email Order Packet</button>}
            {data && data.deliveries.some((d) => d.status === "complete") && <button type="button" onClick={() => setDrOpen(true)} style={{ ...btn, background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.3)" }}>Delivery receipts</button>}
            <button type="button" onClick={() => window.print()} style={btn}>Print / Save PDF</button>
          </div>
        )}
        {data && <DrSheet open={drOpen} onClose={() => setDrOpen(false)} tripId={tripId} companyId={data.trip.company_id} input={{ trip: data.trip, orders: data.orders, deliveries: data.deliveries, compLoads: data.compLoads, lines: data.lines, events: data.events }}
          names={{ product: (id) => (id ? (products.find((x) => x.product_id === id)?.display_name || products.find((x) => x.product_id === id)?.product_name || "Product") : "Product") as string, delivery: (d) => (d.location_id && locNames[d.location_id]) || d.one_off_name || "Delivery", driver: (id) => (id && names[id]) || "Driver" }}
          staff={isAdmin} />}
        <TripPackageSheet open={pkgOpen} tripId={pkgOpen ? tripId : null} orderNumber={ptd?.orderNumbers[0] ?? null} myEmail={shell.authEmail || null} autoOn={emailPkg.on} onClose={() => setPkgOpen(false)} />
      </div>
      {!ptd && (
        <div style={{ color: "rgba(255,255,255,0.6)", fontSize: 15, textAlign: "center", marginTop: 40 }}>
          {loading ? "Loading…" : "Trip not found."}
        </div>
      )}
      {ptd && (
        <>
          {data && <PlannedVsActualCard diffs={plannedVsActual(data.pickups, data.compLoads, (id) => (id ? (products.find((x) => x.product_id === id)?.display_name || products.find((x) => x.product_id === id)?.product_name || "Product") : "Product") as string)} />}
          <div style={{ overflowX: "auto" }}>
            <PtdDocument ptd={ptdSigned ?? ptd} truckName={equip.truck} trailerName={equip.trailer} />
          </div>
          {isAdmin && <DeadheadLayer segments={segments} flags={flags} onSet={(k, b) => void setFlag(k, b)} busyKey={flagBusy} />}
          <PrintPortal>
            <PtdDocument print ptd={ptdSigned ?? ptd} truckName={equip.truck} trailerName={equip.trailer} />
          </PrintPortal>
        </>
      )}
    </div>
  );
}
