"use client";
// app/planner/components/trip/ReceiveTransferSheet.tsx
//
// The receiving driver of a pumped transfer. Lists what other trucks have pumped into a trailer and nobody has taken in
// yet; the driver picks one, chooses the empty compartment it went into and enters the API and temp they read, and the
// trip gets a transfer pickup under the same order. Either driver may also sign (optional).

import React, { useEffect, useMemo, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { supabase } from "@/lib/supabase/client";
import { receiveTransfer, signTransfer } from "@/lib/trips/transfer";
import { newId } from "@/lib/trips/tripStore";
import type { TripStoreLike } from "@/lib/trips/tripLogic";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.14)";
type Line = { line_id: string; trip_id: string; order_id: string | null; product_id: string | null; gallons: number | null; label: string | null; order_number: string | null };
const btn = (primary: boolean): React.CSSProperties => ({ width: "100%", padding: "14px 0", fontSize: 14, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", cursor: "pointer", marginTop: 10, border: primary ? "none" : `1px solid ${HAIR}`, background: primary ? "#fff" : "transparent", color: primary ? "#000" : "#fff" });
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#0a0a0b", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 16, padding: 10, borderRadius: 0 };

export function ReceiveTransferSheet({ open, onClose, store, tripId, userId, companyId, emptyComps, productName, myName, onDone }: {
  open: boolean; onClose: () => void; store: TripStoreLike | null; tripId: string | null; userId: string; companyId: string | null;
  emptyComps: number[]; productName: (id: string | null) => string; myName: string | null; onDone: (msg: string) => void;
}) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [comp, setComp] = useState<number | null>(null);
  const [gallons, setGallons] = useState("");
  const [api, setApi] = useState("");
  const [temp, setTemp] = useState("");
  const [sign, setSign] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !companyId) return;
    let live = true;
    setPick(null); setComp(emptyComps.length === 1 ? emptyComps[0] : null); setErr(null); setLines(null);
    (async () => {
      const since = new Date(Date.now() - 3 * 86400000).toISOString();
      const r = await supabase.from("trip_delivery_lines").select("line_id, trip_id, order_id, product_id, gallons, label, trips!inner(company_id, status)")
        .eq("kind", "trailer").eq("status", "fueled").is("transfer_id", null).eq("trips.company_id", companyId).neq("trips.status", "cancelled").gte("created_at", since).limit(30);
      const rows = ((r.data ?? []) as unknown as Omit<Line, "order_number">[]).filter((l) => l.trip_id !== tripId);
      const ids = [...new Set(rows.map((l) => l.order_id).filter(Boolean))] as string[];
      const o = ids.length ? await supabase.from("trip_orders").select("order_id, order_number").in("order_id", ids) : { data: [] };
      const num = new Map(((o.data ?? []) as { order_id: string; order_number: string | null }[]).map((x) => [x.order_id, x.order_number]));
      if (live) setLines(rows.map((l) => ({ ...l, order_number: (l.order_id && num.get(l.order_id)) || null })));
    })();
    return () => { live = false; };
  }, [open, companyId, tripId, emptyComps]);

  const chosen = useMemo(() => lines?.find((l) => l.line_id === pick) ?? null, [lines, pick]);
  useEffect(() => { if (chosen?.gallons != null) setGallons(String(chosen.gallons)); }, [chosen]);

  const receive = () => {
    if (!store || !tripId || !chosen) return;
    const gal = Number(gallons);
    if (!(gal > 0)) return setErr("Enter the gallons you received.");
    if (comp == null) return setErr("Pick the compartment it went into.");
    const clock = { now: new Date(), newId };
    const id = receiveTransfer(store, {
      userId, receivingTripId: tripId, sendingTripId: chosen.trip_id, sendingLineIds: [chosen.line_id], orderNumber: chosen.order_number,
      readings: [{ comp, productId: chosen.product_id, gallons: gal, api: api.trim() ? Number(api) : null, tempF: temp.trim() ? Number(temp) : null }], ...clock,
    });
    if (!id) return setErr("Nothing to receive.");
    if (sign) signTransfer(store, { userId, tripId, transferId: id, role: "receiver", name: myName, svg: null, ...clock });
    onDone(`Transfer received: ${productName(chosen.product_id)}, ${Math.round(gal).toLocaleString("en-US")} gal in C${comp}.`);
    onClose();
  };

  return (
    <FullscreenModal open={open} title="Receive transfer" onClose={onClose} footer={null}>
      {!tripId ? <div style={{ color: MUTE, fontSize: 14 }}>Begin a trip first, then take the transfer in on it.</div>
        : lines == null ? <div style={{ color: MUTE, fontSize: 14 }}>Looking for transfers…</div>
        : !lines.length ? <div style={{ color: MUTE, fontSize: 14 }}>Nobody has pumped into a trailer lately. The other driver delivers to a "Trailer" unit at the stop; it shows up here after they finish.</div>
        : (<>
          <div style={{ fontSize: 13, color: MUTE, marginBottom: 8 }}>Pumped into a trailer in the last 3 days, not taken in yet:</div>
          {lines.map((l) => (
            <button key={l.line_id} type="button" onClick={() => setPick(l.line_id)} style={{ display: "block", width: "100%", textAlign: "left", padding: 12, marginBottom: 6, background: pick === l.line_id ? "rgba(255,255,255,0.1)" : "#121213", border: `1px solid ${pick === l.line_id ? "#fff" : HAIR}`, color: "#fff", cursor: "pointer" }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{productName(l.product_id)} · {Math.round(l.gallons ?? 0).toLocaleString("en-US")} gal</div>
              <div style={{ fontSize: 13, color: MUTE }}>{l.order_number ? `Order ${l.order_number}` : "No order number"}{l.label ? ` · into ${l.label}` : ""}</div>
            </button>
          ))}
          {chosen && (<>
            <div style={{ marginTop: 12, fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: MUTE }}>Compartment it went into</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
              {emptyComps.length ? emptyComps.map((n) => <button key={n} type="button" onClick={() => setComp(n)} style={{ padding: "10px 14px", fontWeight: 800, border: `1px solid ${comp === n ? "#fff" : HAIR}`, background: comp === n ? "#fff" : "transparent", color: comp === n ? "#000" : "#fff", cursor: "pointer" }}>C{n}</button>) : <span style={{ color: "#f87171", fontSize: 13 }}>No empty compartment on this trailer.</span>}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <label style={{ flex: 1, fontSize: 12, color: MUTE }}>Gallons<input style={inp} inputMode="decimal" value={gallons} onChange={(e) => setGallons(e.target.value)} /></label>
              <label style={{ flex: 1, fontSize: 12, color: MUTE }}>API<input style={inp} inputMode="decimal" value={api} onChange={(e) => setApi(e.target.value)} /></label>
              <label style={{ flex: 1, fontSize: 12, color: MUTE }}>Temp °F<input style={inp} inputMode="decimal" value={temp} onChange={(e) => setTemp(e.target.value)} /></label>
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12, fontSize: 14 }}><input type="checkbox" checked={sign} onChange={(e) => setSign(e.target.checked)} /> I accept this transfer (optional)</label>
          </>)}
          {err && <div style={{ color: "#f87171", fontSize: 14, marginTop: 10 }}>{err}</div>}
          <button type="button" style={{ ...btn(true), opacity: chosen ? 1 : 0.4 }} disabled={!chosen} onClick={receive}>Receive</button>
        </>)}
      <button type="button" style={btn(false)} onClick={onClose}>Close</button>
    </FullscreenModal>
  );
}
