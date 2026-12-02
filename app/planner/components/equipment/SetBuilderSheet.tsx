"use client";
// app/planner/components/equipment/SetBuilderSheet.tsx
//
// Build a set (a double, or a straight truck or tractor with a pup) from trailers parked preloaded. Each unit's tare comes
// from a scale reading (power unit alone, then power unit plus the unit) and is saved so the next set can skip it. The
// set's gross is checked against the limit; the heavier loaded trailer goes in the lead, and switching warns.

import React, { useEffect, useMemo, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { supabase } from "@/lib/supabase/client";
import { useProductsCatalog } from "@/lib/queries/useProductsCatalog";
import { productLbsOnBoard } from "@/lib/trips/truckChange";
import { checkSet, derivedTare, memberRows, orderLeadFirst, swapWarning, type SetTrailer } from "@/lib/equipment/setBuilder";
import type { TripCompartmentLoadRow } from "@/lib/trips/types";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.14)";
const btn = (primary: boolean, on = true): React.CSSProperties => ({ width: "100%", padding: "14px 0", fontSize: 14, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", cursor: on ? "pointer" : "default", opacity: on ? 1 : 0.4, marginTop: 10, border: primary ? "none" : `1px solid ${HAIR}`, background: primary ? "#fff" : "transparent", color: primary ? "#000" : "#fff" });
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#0a0a0b", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 16, padding: 10, borderRadius: 0 };
const lab: React.CSSProperties = { fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: MUTE, marginTop: 14, marginBottom: 4 };

type Parked = { trip_id: string; trailer_id: string; trailer_name: string; lbs: number; estimated: number; products: string };
type Unit = { id: string; name: string };

async function lastTare(type: "truck" | "trailer", id: string): Promise<number | null> {
  const { data } = await supabase.from("equipment_unit_tares").select("tare_lbs").eq("unit_type", type).eq("unit_id", id).order("weighed_at", { ascending: false }).limit(1).maybeSingle();
  return data ? Number((data as { tare_lbs: number }).tare_lbs) : null;
}

export function SetBuilderSheet({ open, onClose, companyId, userId, onDone }: { open: boolean; onClose: () => void; companyId: string | null; userId: string; onDone: (msg: string) => void }) {
  const { data: products } = useProductsCatalog();
  const [parked, setParked] = useState<Parked[] | null>(null);
  const [trucks, setTrucks] = useState<Unit[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [truckId, setTruckId] = useState("");
  const [powerTare, setPowerTare] = useState("");
  const [gross, setGross] = useState<Record<string, string>>({});       // trailer id -> power + trailer scale reading
  const [saved, setSaved] = useState<Record<string, number>>({});       // known tares by unit id
  const [dollyName, setDollyName] = useState("");
  const [dollyGross, setDollyGross] = useState("");
  const [swap, setSwap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !companyId) return;
    let live = true;
    setPicked([]); setErr(null); setSwap(false); setGross({}); setPowerTare(""); setDollyName(""); setDollyGross("");
    (async () => {
      const [t, tr] = await Promise.all([
        supabase.from("trips").select("trip_id, trailer_id").eq("company_id", companyId).eq("status", "parked").not("trailer_id", "is", null),
        supabase.from("trucks").select("truck_id, truck_name").eq("company_id", companyId).eq("active", true).order("truck_name"),
      ]);
      const trips = (t.data ?? []) as { trip_id: string; trailer_id: string }[];
      const ids = trips.map((x) => x.trip_id);
      const [cl, names] = await Promise.all([
        ids.length ? supabase.from("trip_compartment_loads").select("*").in("trip_id", ids).eq("disposition", "loaded") : Promise.resolve({ data: [] }),
        trips.length ? supabase.from("trailers").select("trailer_id, trailer_name").in("trailer_id", trips.map((x) => x.trailer_id)) : Promise.resolve({ data: [] }),
      ]);
      const nm = new Map(((names.data ?? []) as { trailer_id: string; trailer_name: string }[]).map((x) => [x.trailer_id, x.trailer_name]));
      const alpha = (id: string | null) => { const p = id ? products.find((x) => x.product_id === id) : null; return p?.alpha_per_f != null ? Number(p.alpha_per_f) : null; };
      const api60 = (id: string | null) => { const p = id ? products.find((x) => x.product_id === id) : null; return p?.api_60 != null ? Number(p.api_60) : null; };
      const rows: Parked[] = trips.map((x) => {
        const mine = ((cl.data ?? []) as TripCompartmentLoadRow[]).filter((c) => c.trip_id === x.trip_id);
        const w = productLbsOnBoard(mine, alpha, api60);
        const prod = [...new Set(mine.map((c) => products.find((p) => p.product_id === c.product_id)?.display_name || products.find((p) => p.product_id === c.product_id)?.product_name || "Product"))].join(", ");
        return { trip_id: x.trip_id, trailer_id: x.trailer_id, trailer_name: nm.get(x.trailer_id) ?? "Trailer", lbs: Math.round(w.lbs), estimated: w.estimated, products: prod };
      });
      if (!live) return;
      setParked(rows);
      setTrucks(((tr.data ?? []) as { truck_id: string; truck_name: string }[]).map((x) => ({ id: x.truck_id, name: x.truck_name })));
    })();
    return () => { live = false; };
  }, [open, companyId, products]);

  // Known tares for the chosen units, so a repeat set skips the scale steps.
  useEffect(() => {
    let live = true;
    (async () => {
      const next: Record<string, number> = {};
      if (truckId) { const v = await lastTare("truck", truckId); if (v != null) next[truckId] = v; }
      for (const id of picked) { const p = parked?.find((x) => x.trip_id === id); if (p) { const v = await lastTare("trailer", p.trailer_id); if (v != null) next[p.trailer_id] = v; } }
      if (live) setSaved(next);
    })();
    return () => { live = false; };
  }, [truckId, picked, parked]);

  const chosen = useMemo(() => picked.map((id) => parked?.find((p) => p.trip_id === id)).filter(Boolean) as Parked[], [picked, parked]);
  const pTare = truckId ? (saved[truckId] ?? (powerTare ? Number(powerTare) : null)) : null;
  const tareOf = (p: Parked): number | null => saved[p.trailer_id] ?? (pTare != null && gross[p.trailer_id] ? derivedTare(Number(gross[p.trailer_id]), pTare) : null);
  const dTare = dollyName.trim() && pTare != null && dollyGross ? derivedTare(Number(dollyGross), pTare) : null;
  const trailers: (SetTrailer & { tripId: string })[] = chosen.flatMap((p) => { const t = tareOf(p); return t == null ? [] : [{ trailerId: p.trailer_id, tripId: p.trip_id, name: p.trailer_name, tareLbs: t, productLbs: p.lbs }]; });
  const ready = pTare != null && chosen.length >= 2 && trailers.length === chosen.length && (!dollyName.trim() || dTare != null);
  const ordered = useMemo(() => { const o = orderLeadFirst(trailers); return swap ? [...o].reverse() : o; }, [trailers, swap]);
  const check = ready ? checkSet({ powerTare: pTare!, dollyTares: dTare != null ? [dTare] : [], trailers: ordered }) : null;
  const warn = ready ? swapWarning(ordered) : null;

  const build = async () => {
    if (!ready || !check || !companyId) return;
    if (check.level === "over") return setErr("The set is over the limit. It can't be built until weight comes off.");
    setBusy(true); setErr(null);
    try {
      const save = async (type: "truck" | "trailer", id: string, tare: number, method: "scale" | "derived") => {
        if (saved[id] === tare) return;
        const r = await supabase.from("equipment_unit_tares").insert({ company_id: companyId, unit_type: type, unit_id: id, tare_lbs: tare, weighed_by: userId, method });
        if (r.error) throw r.error;
      };
      await save("truck", truckId, pTare!, "scale");
      for (const t of ordered) await save("trailer", t.trailerId, t.tareLbs, "derived");
      let dollyId: string | null = null;
      if (dTare != null) {
        const d = await supabase.from("trailers").insert({ company_id: companyId, trailer_name: dollyName.trim(), unit_kind: "dolly", active: true }).select("trailer_id").single();
        if (d.error) throw d.error;
        dollyId = (d.data as { trailer_id: string }).trailer_id;
        await save("trailer", dollyId, dTare, "derived");
      }
      const total = Math.round(pTare! + (dTare ?? 0) + ordered.reduce((a, t) => a + t.tareLbs, 0));
      const c = await supabase.rpc("couple_combo", { p_truck_id: truckId, p_trailer_id: ordered[0].trailerId, p_tare_lbs: total, p_force: true });
      if (c.error) throw c.error;
      const comboId = String((c.data as { combo_id?: string } | null)?.combo_id ?? "");
      if (!comboId) throw new Error("No combo came back.");
      await supabase.from("equipment_combo_members").delete().eq("combo_id", comboId);
      const rows = memberRows(truckId, ordered.map((t) => t.trailerId), dollyId ? [dollyId] : []).map((m) => ({ ...m, combo_id: comboId }));
      const m = await supabase.from("equipment_combo_members").insert(rows);
      if (m.error) throw m.error;
      onDone(`Set built: ${trucks.find((t) => t.id === truckId)?.name ?? "truck"} + ${ordered.map((t) => t.name).join(" + ")}. ${check.message}`);
      onClose();
    } catch (e) {
      setErr((e as { message?: string })?.message ?? "Couldn't build the set.");
    } finally { setBusy(false); }
  };

  return (
    <FullscreenModal open={open} title="Set builder" onClose={onClose} footer={null}>
      {parked == null ? <div style={{ color: MUTE }}>Looking for parked loads…</div> : (<>
        <div style={lab}>1 · Parked preloads (pick two or three)</div>
        {!parked.length && <div style={{ color: MUTE, fontSize: 14 }}>No trailers are parked preloaded right now.</div>}
        {parked.map((p) => {
          const on = picked.includes(p.trip_id);
          return (
            <button key={p.trip_id} type="button" onClick={() => setPicked((s) => on ? s.filter((x) => x !== p.trip_id) : s.length < 3 ? [...s, p.trip_id] : s)}
              style={{ display: "block", width: "100%", textAlign: "left", padding: 12, marginBottom: 6, background: on ? "rgba(255,255,255,0.1)" : "#121213", border: `1px solid ${on ? "#fff" : HAIR}`, color: "#fff", cursor: "pointer" }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{p.trailer_name} · {p.lbs.toLocaleString("en-US")} lbs of product</div>
              <div style={{ fontSize: 13, color: MUTE }}>{p.products || "No product"}{p.estimated ? ` · ${p.estimated} estimated` : ""}</div>
            </button>
          );
        })}
        {chosen.length >= 2 && (<>
          <div style={lab}>2 · Power unit pulling the set</div>
          <select style={inp} value={truckId} onChange={(e) => setTruckId(e.target.value)}>
            <option value="">Pick a truck</option>
            {trucks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {truckId && (saved[truckId] != null
            ? <div style={{ fontSize: 13, color: MUTE, marginTop: 6 }}>Saved tare {saved[truckId].toLocaleString("en-US")} lbs.</div>
            : <input style={{ ...inp, marginTop: 6 }} inputMode="decimal" placeholder="Truck alone on the scale (lbs)" value={powerTare} onChange={(e) => setPowerTare(e.target.value)} />)}
          {truckId && pTare != null && (<>
            <div style={lab}>3 · Each trailer: truck + trailer, empty, on the scale</div>
            {chosen.map((p) => saved[p.trailer_id] != null
              ? <div key={p.trip_id} style={{ fontSize: 13, color: MUTE, marginBottom: 6 }}>{p.trailer_name}: saved tare {saved[p.trailer_id].toLocaleString("en-US")} lbs.</div>
              : <div key={p.trip_id} style={{ marginBottom: 8 }}>
                  <input style={inp} inputMode="decimal" placeholder={`${p.trailer_name}: truck + trailer (lbs)`} value={gross[p.trailer_id] ?? ""} onChange={(e) => setGross((g) => ({ ...g, [p.trailer_id]: e.target.value }))} />
                  {tareOf(p) != null && <div style={{ fontSize: 13, color: MUTE, marginTop: 4 }}>{p.trailer_name} tare {tareOf(p)!.toLocaleString("en-US")} lbs.</div>}
                </div>)}
            <div style={lab}>4 · Dolly (leave blank if none)</div>
            <input style={inp} placeholder="Dolly number" value={dollyName} onChange={(e) => setDollyName(e.target.value)} />
            {dollyName.trim() && <input style={{ ...inp, marginTop: 6 }} inputMode="decimal" placeholder="Truck + dolly (lbs)" value={dollyGross} onChange={(e) => setDollyGross(e.target.value)} />}
            {dTare != null && <div style={{ fontSize: 13, color: MUTE, marginTop: 4 }}>Dolly tare {dTare.toLocaleString("en-US")} lbs.</div>}
          </>)}
        </>)}
        {check && (<>
          <div style={lab}>5 · Check</div>
          <div style={{ padding: 12, border: `1px solid ${check.level === "over" ? "#f87171" : check.level === "near" ? "#fbbf24" : "rgba(74,222,128,0.5)"}`, background: "#121213" }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>Lead: {ordered[0].name}{ordered.length > 1 ? ` · Tail: ${ordered[ordered.length - 1].name}` : ""}</div>
            <div style={{ fontSize: 13, marginTop: 4, color: check.level === "over" ? "#f87171" : "#fff" }}>{check.message}</div>
            {warn && <div style={{ fontSize: 13, marginTop: 6, color: "#fbbf24" }}>{warn}</div>}
          </div>
          <button type="button" style={btn(false)} onClick={() => setSwap((s) => !s)}>Swap lead and tail</button>
        </>)}
        {err && <div style={{ color: "#f87171", fontSize: 14, marginTop: 10 }}>{err}</div>}
        <button type="button" style={btn(true, ready && !busy && check?.level !== "over")} disabled={!ready || busy || check?.level === "over"} aria-busy={busy} onClick={() => void build()}>{busy ? "Building…" : "Build set"}</button>
      </>)}
      <button type="button" style={btn(false)} onClick={onClose}>Close</button>
    </FullscreenModal>
  );
}
